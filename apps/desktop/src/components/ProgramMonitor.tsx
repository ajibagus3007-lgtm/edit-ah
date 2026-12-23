import { useEffect, useRef, useState } from "react";
import {
  buildActiveCaptionBeats,
  buildPreviewCssFilter,
  computeTimelineDurationTicks,
  evaluateMotionTransformAtProgress,
  evaluateTransformAtOffset,
  formatTimecode,
  getActiveCaptionBeatAtTick,
  getActiveClipsAtTick,
  getActiveOverlaysAtTick,
  secondsToTicks,
  ticksPerFrame,
  ticksToSeconds,
} from "@editah/core";
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Grid,
  Pause,
  Play,
  SkipBack,
} from "lucide-react";
import { getCustomFontFileUrl, getMediaStreamUrl } from "../api/engineClient";
import { webAudioEngine } from "../audio/webAudioEngine";
import { useEditorStore } from "../store/useEditorStore";
import { BrandWatermark } from "./BrandWatermark";

export function ProgramMonitor() {
  const project = useEditorStore((s) => s.history.present);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const playbackRate = useEditorStore((s) => s.playbackRate);
  const safeZoneVisible = useEditorStore((s) => s.safeZoneVisible);

  const setPlayheadTicks = useEditorStore((s) => s.setPlayheadTicks);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const togglePlayPause = useEditorStore((s) => s.togglePlayPause);
  const toggleSafeZone = useEditorStore((s) => s.toggleSafeZone);

  const videoRef = useRef<HTMLVideoElement>(null);
  const [meterPeakDb, setMeterPeakDb] = useState(-60);
  const [duckActive, setDuckActive] = useState(false);

  const selectedAudioTrackId = useEditorStore((s) => s.selectedAudioTrackId);

  const totalTicks = computeTimelineDurationTicks(project);
  const activeFrames = getActiveClipsAtTick(project, playheadTicks);
  const activeVideo =
    activeFrames.find((f) => f.track.role === "overlay" && f.clip.kind !== "audio") ??
    activeFrames.find((f) => f.track.role === "main" && f.clip.kind !== "audio") ??
    null;

  const videoAsset = activeVideo ? project.assets[activeVideo.clip.assetId] : null;
  const videoSrc =
    activeVideo && videoAsset && videoAsset.kind === "video"
      ? getMediaStreamUrl(videoAsset.id)
      : null;
  const imageSrc =
    activeVideo && videoAsset && videoAsset.kind === "image"
      ? getMediaStreamUrl(videoAsset.id, true)
      : null;

  // High-precision rAF transport loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const store = useEditorStore.getState();
      const maxTicks = computeTimelineDurationTicks(store.history.present);
      const next = store.playheadTicks + Math.round(dtSec * store.playbackRate * 240_000);

      if (maxTicks > 0 && next >= maxTicks) {
        setPlayheadTicks(maxTicks);
        setPlaying(false);
        return;
      }
      if (next <= 0 && store.playbackRate < 0) {
        setPlayheadTicks(0);
        setPlaying(false);
        return;
      }
      setPlayheadTicks(next);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, setPlayheadTicks, setPlaying]);

  // Synchronize HTML5 <video> strictly to canonical timeline
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !activeVideo || !videoSrc) return;

    const targetTime = activeVideo.sourceTimeSec;
    if (Math.abs(vid.currentTime - targetTime) > (isPlaying ? 0.18 : 0.04)) {
      try {
        vid.currentTime = targetTime;
      } catch {
        // Ignore seek before metadata ready
      }
    }
    const desiredRate = Math.min(4, Math.max(0.25, Math.abs(playbackRate) * activeVideo.clip.speed));
    vid.playbackRate = desiredRate;
    vid.muted = true; // Audio comes strictly from activeAudio element to preserve J/L-cut parity!

    if (isPlaying && playbackRate > 0) {
      if (vid.paused) vid.play().catch(() => undefined);
    } else if (!vid.paused) {
      vid.pause();
    }
  }, [activeVideo, videoSrc, isPlaying, playbackRate, playheadTicks]);

  // Synchronize multi-track Web Audio DSP Engine (EQ, De-Esser, Comp, Auto-Ducking, Keyframes)
  useEffect(() => {
    webAudioEngine.sync(project, playheadTicks, isPlaying, playbackRate);
  }, [project, playheadTicks, isPlaying, playbackRate]);

  // Compact live meter badge update while playing
  useEffect(() => {
    if (!isPlaying) {
      setMeterPeakDb(-60);
      setDuckActive(false);
      return;
    }
    const timer = setInterval(() => {
      const t = webAudioEngine.getTelemetry(selectedAudioTrackId);
      setMeterPeakDb(t.peakDb);
      setDuckActive(t.duckingActive);
    }, 90);
    return () => clearInterval(timer);
  }, [isPlaying, selectedAudioTrackId]);

  // Preload user-imported local fonts into document.fonts for live preview parity
  useEffect(() => {
    if (typeof FontFace === "undefined" || !project.customFonts?.length) return;
    for (const font of project.customFonts) {
      const exists = Array.from(document.fonts).some((f) => f.family.replace(/["']/g, "") === font.familyName);
      if (exists) continue;
      const ff = new FontFace(font.familyName, `url(${getCustomFontFileUrl(font.fileName)})`);
      void ff
        .load()
        .then((loaded) => document.fonts.add(loaded))
        .catch(() => undefined);
    }
  }, [project.customFonts]);

  const captionBeats = project.captions?.enabled ? buildActiveCaptionBeats(project) : [];
  const activeCaption = project.captions?.enabled
    ? getActiveCaptionBeatAtTick(captionBeats, playheadTicks)
    : null;
  const fallbackPreviewCaption =
    project.captions?.enabled && !activeCaption && captionBeats.length > 0
      ? { beat: captionBeats[0], activeWordIndex: 0 }
      : null;
  const shownCaption = activeCaption ?? fallbackPreviewCaption;

  // Compute live keyframed transform, Color + FX CSS filter, Motion transform, and boundary transition preview
  const clipOffsetTicks = activeVideo
    ? Math.max(0, playheadTicks - activeVideo.clip.timelineStartTicks)
    : 0;
  const kfTransform = activeVideo
    ? evaluateTransformAtOffset(activeVideo.clip.transform, clipOffsetTicks)
    : { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
  const clipProgress01 = activeVideo
    ? Math.min(1, Math.max(0, clipOffsetTicks / Math.max(1, activeVideo.clip.durationTicks)))
    : 0;
  const motionTf = activeVideo
    ? evaluateMotionTransformAtProgress(kfTransform.scale, activeVideo.clip.motion, clipProgress01)
    : { scale: 1, translateXPct: 0, translateYPct: 0, opacity: 1 };
  const liveCssFilter = activeVideo
    ? buildPreviewCssFilter(activeVideo.clip.colorGrade, activeVideo.clip.videoFx)
    : "none";
  const activeOverlays = getActiveOverlaysAtTick(project, playheadTicks);
  const finalTranslateX = kfTransform.x * 50 + motionTf.translateXPct;
  const finalTranslateY = kfTransform.y * 50 + motionTf.translateYPct;

  let transOpacity = 1;
  let transSlideX = 0;
  if (activeVideo?.clip.transitionIn && activeVideo.clip.transitionIn.type !== "none") {
    const elapsedSec = ticksToSeconds(playheadTicks - activeVideo.clip.timelineStartTicks);
    const dur = activeVideo.clip.transitionIn.durationSec;
    if (elapsedSec >= 0 && elapsedSec < dur) {
      const p = elapsedSec / Math.max(0.05, dur);
      const tType = activeVideo.clip.transitionIn.type;
      if (tType.includes("left")) transSlideX = (1 - p) * 18;
      else if (tType.includes("right")) transSlideX = -(1 - p) * 18;
      transOpacity = 0.25 + 0.75 * p;
    }
  }
  const hasVignetteOverlay =
    activeVideo?.clip.videoFx?.presetId === "vignette" ||
    activeVideo?.clip.videoFx?.presetId === "bw-noir";

  const aspectStyle = (() => {
    const r = project.settings.aspectRatio;
    if (r === "9:16") return "9 / 16";
    if (r === "4:5") return "4 / 5";
    if (r === "1:1") return "1 / 1";
    return "16 / 9";
  })();

  const stepOneFrame = (dir: -1 | 1) => {
    setPlaying(false);
    setPlayheadTicks(playheadTicks + dir * ticksPerFrame(project.settings.fps));
  };

  return (
    <section
      aria-label="Monitor preview video"
      className="flex flex-1 flex-col min-w-0 min-h-0"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Viewport */}
      <div className="relative flex flex-1 items-center justify-center p-3 sm:p-5 min-h-[200px] overflow-hidden">
        <BrandWatermark />
        <div
          className="relative flex items-center justify-center overflow-hidden rounded-md border bg-black"
          style={{
            aspectRatio: aspectStyle,
            maxHeight: "100%",
            maxWidth: "100%",
            height: project.settings.aspectRatio === "16:9" ? "auto" : "100%",
            width: project.settings.aspectRatio === "16:9" ? "100%" : "auto",
            borderColor: "var(--border)",
          }}
        >
          {videoSrc && activeVideo ? (
            <video
              ref={videoRef}
              src={videoSrc}
              playsInline
              muted
              width={project.settings.width}
              height={project.settings.height}
              className="h-full w-full object-contain"
              style={{
                filter: liveCssFilter,
                transform: `translate(${(finalTranslateX + transSlideX).toFixed(2)}%, ${finalTranslateY.toFixed(2)}%) rotate(${kfTransform.rotation.toFixed(1)}deg) scale(${motionTf.scale.toFixed(3)})`,
                opacity: kfTransform.opacity * motionTf.opacity * transOpacity,
              }}
            />
          ) : imageSrc && activeVideo ? (
            <img
              src={imageSrc}
              alt={activeVideo.clip.label}
              width={project.settings.width}
              height={project.settings.height}
              className="h-full w-full object-contain"
              style={{
                filter: liveCssFilter,
                transform: `translate(${(finalTranslateX + transSlideX).toFixed(2)}%, ${finalTranslateY.toFixed(2)}%) rotate(${kfTransform.rotation.toFixed(1)}deg) scale(${motionTf.scale.toFixed(3)})`,
                opacity: kfTransform.opacity * motionTf.opacity * transOpacity,
              }}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 p-6 text-center text-zinc-400">
              <Film className="h-8 w-8 text-zinc-500" aria-hidden="true" />
              <p className="text-xs font-semibold text-zinc-200">
                Preview siap digunakan
              </p>
              <p className="max-w-[210px] text-[11px] leading-relaxed text-zinc-400">
                Tambahkan media atau tekan Buat Sample Video (6d) di panel Media.
              </p>
            </div>
          )}

          {/* Live Vignette overlay matching FFmpeg vignette */}
          {hasVignetteOverlay && (
            <div
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
              style={{
                background:
                  "radial-gradient(circle, rgba(0,0,0,0) 48%, rgba(0,0,0,0.62) 100%)",
              }}
            />
          )}

          {/* Live Text & Shape Overlays (above video, below captions) */}
          {activeOverlays.map((ov) => (
            <div
              key={ov.id}
              data-testid={`live-overlay-${ov.id}`}
              className="pointer-events-none absolute flex items-center justify-center text-center font-bold"
              style={{
                left: `${50 + ov.x * 50}%`,
                top: `${50 + ov.y * 50}%`,
                width: `${ov.widthPct}%`,
                transform: "translate(-50%, -50%)",
                backgroundColor: ov.bgColor,
                color: ov.color,
                opacity: ov.opacity,
                fontSize: `${Math.max(10, Math.round(ov.fontSizePx * 0.36))}px`,
                borderRadius: ov.shapeType === "rect" ? "4px" : "999px",
                padding: "6px 12px",
              }}
            >
              {ov.text}
            </div>
          ))}

          {/* Live Per-Word Caption Preview (matches ASS burn-in safe zones) */}
          {project.captions?.enabled && shownCaption && (
            <div
              data-testid="live-caption-overlay"
              className="pointer-events-none absolute inset-x-[8%] flex justify-center text-center"
              style={{
                ...(project.captions.position === "top-safe"
                  ? { top: "13%" }
                  : project.captions.position === "center"
                    ? { top: "50%", transform: "translateY(-50%)" }
                    : { bottom: "18%" }),
              }}
            >
              <div
                className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-md px-2.5 py-1 leading-tight"
                style={{
                  fontFamily: `"${project.captions.fontFamily}", Arial, sans-serif`,
                  fontWeight: 800,
                  fontSize: `${Math.max(12, Math.round(project.captions.fontSizePx * 0.4))}px`,
                  backgroundColor:
                    project.captions.styleId === "karaoke-box" ||
                    project.captions.styleId === "glow-creator"
                      ? project.captions.bgColor
                      : "transparent",
                  textTransform: project.captions.uppercase ? "uppercase" : "none",
                }}
              >
                {shownCaption.beat.words.map((w, idx) => {
                  const isActive = idx === shownCaption.activeWordIndex;
                  return (
                    <span
                      key={w.id}
                      style={{
                        color: isActive
                          ? project.captions.activeColor
                          : project.captions.primaryColor,
                        transform: isActive ? "scale(1.08)" : "scale(1)",
                        display: "inline-block",
                        textShadow: `0 2px 4px ${project.captions.outlineColor}, -1px -1px 0 ${project.captions.outlineColor}, 1px -1px 0 ${project.captions.outlineColor}, -1px 1px 0 ${project.captions.outlineColor}, 1px 1px 0 ${project.captions.outlineColor}`,
                      }}
                    >
                      {w.text}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Social Safe Zone Guide (9:16 Reels / TikTok) */}
          {safeZoneVisible && (
            <div
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
            >
              <div
                className="absolute inset-x-[12%] top-[12%] bottom-[20%] border border-dashed"
                style={{ borderColor: "var(--accent)" }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Transport Bar */}
      <div
        className="flex h-11 shrink-0 items-center justify-between gap-2 border-t px-3"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: "var(--border)",
        }}
      >
        <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums">
          <span
            data-testid="transport-timecode"
            style={{ color: "var(--accent)" }}
            className="font-semibold"
          >
            {formatTimecode(playheadTicks, project.settings.fps)}
          </span>
          <span style={{ color: "var(--text-muted)" }}>/</span>
          <span style={{ color: "var(--text-secondary)" }}>
            {formatTimecode(totalTicks, project.settings.fps)}
          </span>
          {playbackRate !== 1 && isPlaying && (
            <span
              className="ml-1 rounded px-1.5 py-0.5 text-[10px] font-bold"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {playbackRate}x
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setPlayheadTicks(0);
            }}
            title="Ke awal"
            aria-label="Ke awal timeline"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: "var(--text-primary)" }}
          >
            <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => stepOneFrame(-1)}
            title="Mundur 1 frame"
            aria-label="Mundur 1 frame"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: "var(--text-primary)" }}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="play-pause-btn"
            onClick={togglePlayPause}
            title="Play / Pause (Space)"
            aria-label={isPlaying ? "Pause" : "Play"}
            className="inline-flex h-8 w-9 items-center justify-center rounded-md transition-opacity hover:opacity-90"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 ml-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => stepOneFrame(1)}
            title="Maju 1 frame"
            aria-label="Maju 1 frame"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: "var(--text-primary)" }}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {isPlaying && (
            <div
              className="hidden sm:flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg-elevated)",
                color: meterPeakDb > -1 ? "var(--danger)" : "var(--text-secondary)",
              }}
            >
              <span>{meterPeakDb <= -59 ? "-inf" : `${meterPeakDb.toFixed(0)}dB`}</span>
              {duckActive && (
                <span style={{ color: "var(--warning)" }}>DUCK</span>
              )}
            </div>
          )}

          <span
            className="hidden lg:inline-block whitespace-nowrap shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
            style={{
              borderColor: "var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            {project.settings.aspectRatio} | {project.settings.fps}fps
          </span>

          <button
            type="button"
            onClick={toggleSafeZone}
            title="Tampilkan batas aman sosmed"
            aria-label="Toggle batas aman sosmed"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              borderColor: safeZoneVisible ? "var(--accent)" : "var(--border)",
              backgroundColor: safeZoneVisible ? "var(--accent-soft)" : "transparent",
              color: safeZoneVisible ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <Grid className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Tiny seek helper for screen-reader / keyboard */}
      <input
        type="range"
        aria-label="Posisi playhead"
        min={0}
        max={Math.max(1, Math.round(ticksToSeconds(totalTicks) * 100))}
        value={Math.round(ticksToSeconds(playheadTicks) * 100)}
        onChange={(e) => setPlayheadTicks(secondsToTicks(Number(e.target.value) / 100))}
        className="sr-only"
      />
    </section>
  );
}
