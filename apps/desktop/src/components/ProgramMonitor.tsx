import { useEffect, useRef, useState } from "react";
import {
  buildActiveCaptionBeats,
  buildPreviewCssFilter,
  CAPTION_STYLE_PRESETS,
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
  TimelineClip,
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
import { ramFrameCache } from "../preview/ramFrameCache";
import { videoDeckPool } from "../preview/videoDeckPool";
import { useEditorStore } from "../store/useEditorStore";
import { BrandWatermark } from "./BrandWatermark";

function drawSourceContained(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  dw: number,
  dh: number
): void {
  if (sw <= 0 || sh <= 0) return;
  const srcRatio = sw / sh;
  const dstRatio = dw / dh;
  let rw = dw;
  let rh = dh;
  if (srcRatio > dstRatio) {
    rh = dw / srcRatio;
  } else {
    rw = dh * srcRatio;
  }
  ctx.drawImage(source, -rw / 2, -rh / 2, rw, rh);
}

/**
 * Multi-layer anti-black-frame Canvas compositor backed by a persistent <video> deck pool
 * and bounded LRU RAM frame cache. Never unmounts decoders on cuts and holds last-valid frames.
 */
export function ProgramMonitor() {
  const project = useEditorStore((s) => s.history.present);
  const proxyRevs = useEditorStore((s) => s.proxyRevs);
  const refreshProxyStatuses = useEditorStore((s) => s.refreshProxyStatuses);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const playbackRate = useEditorStore((s) => s.playbackRate);
  const safeZoneVisible = useEditorStore((s) => s.safeZoneVisible);
  const selectedAudioTrackId = useEditorStore((s) => s.selectedAudioTrackId);

  const setPlayheadTicks = useEditorStore((s) => s.setPlayheadTicks);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const togglePlayPause = useEditorStore((s) => s.togglePlayPause);
  const toggleSafeZone = useEditorStore((s) => s.toggleSafeZone);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastGoodCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [meterPeakDb, setMeterPeakDb] = useState(-60);
  const [duckActive, setDuckActive] = useState(false);
  const [bufferingHint, setBufferingHint] = useState<string | null>(null);

  const totalTicks = computeTimelineDurationTicks(project);

  // Poll background GOP-8 proxy readiness gently until every video asset has a ready proxy
  useEffect(() => {
    const videoAssets = Object.values(project.assets).filter((a) => a.kind === "video");
    const pendingCount = videoAssets.filter((a) => !proxyRevs[a.id]).length;
    if (pendingCount === 0) return;

    void refreshProxyStatuses();
    const timer = setInterval(() => {
      void refreshProxyStatuses();
    }, 2500);
    return () => clearInterval(timer);
  }, [project.assets, proxyRevs, refreshProxyStatuses]);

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

  // Synchronize multi-track Web Audio DSP Engine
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
      const exists = Array.from(document.fonts).some(
        (f) => f.family.replace(/["']/g, "") === font.familyName
      );
      if (exists) continue;
      const ff = new FontFace(font.familyName, `url(${getCustomFontFileUrl(font.fileName)})`);
      void ff
        .load()
        .then((loaded) => document.fonts.add(loaded))
        .catch(() => undefined);
    }
  }, [project.customFonts]);

  // Persistent multi-layer Canvas compositor (draws V1 -> V2 bottom-to-top + holds last valid frame)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const cw = Math.max(320, Math.min(1280, project.settings.width || 1280));
    const ch = Math.max(180, Math.min(1280, project.settings.height || 720));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    let rafId = 0;
    let disposed = false;

    const drawFrame = () => {
      if (disposed) return;

      const store = useEditorStore.getState();
      const proj = store.history.present;
      const revs = store.proxyRevs;
      const tick = store.playheadTicks;
      const playing = store.isPlaying;
      const pRate = store.playbackRate;
      const maxTicks = computeTimelineDurationTicks(proj);

      // Hold the final frame when playhead lands cleanly on the end tick
      const sampleTick =
        maxTicks > 0 && tick >= maxTicks ? Math.max(0, maxTicks - 1000) : tick;

      const activeFrames = getActiveClipsAtTick(proj, sampleTick).filter(
        (f) => f.track.kind === "video" && f.clip.kind !== "audio" && !f.track.muted
      );
      // Bottom-to-top deterministic order (main track first, overlay above)
      activeFrames.sort((a, b) => b.track.order - a.track.order);

      const activeAssetIds = new Set<string>();
      const upcomingPreload: Array<{
        assetId: string;
        src: string;
        isProxy: boolean;
        startSec: number;
      }> = [];

      // Preload next clips within 4s ahead so cuts never stutter or turn black
      const lookaheadEnd = sampleTick + secondsToTicks(4);
      for (const track of proj.tracks) {
        if (track.kind !== "video" || track.muted) continue;
        for (const clip of track.clips) {
          if (clip.kind === "audio") continue;
          const asset = proj.assets[clip.assetId];
          if (!asset || asset.kind !== "video") continue;
          const isUpcoming =
            clip.timelineStartTicks > sampleTick && clip.timelineStartTicks <= lookaheadEnd;
          if (isUpcoming) {
            const rev = revs[asset.id];
            upcomingPreload.push({
              assetId: asset.id,
              src: getMediaStreamUrl(asset.id, false, rev),
              isProxy: Boolean(rev),
              startSec: ticksToSeconds(clip.sourceInTicks),
            });
            activeAssetIds.add(asset.id);
          }
        }
      }

      if (activeFrames.length === 0) {
        videoDeckPool.pauseInactive(activeAssetIds);
        if (lastGoodCanvasRef.current && maxTicks > 0) {
          // If inside a tiny timeline boundary / paused end, keep last good frame softly
          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, cw, ch);
        } else {
          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, cw, ch);
        }
        setBufferingHint(null);
        return;
      }

      ctx.save();
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, cw, ch);

      let drewAnyRealFrame = false;
      let nextHint: string | null = null;

      for (const frame of activeFrames) {
        const { clip, track, sourceTimeSec } = frame;
        const asset = proj.assets[clip.assetId];
        if (!asset) continue;
        activeAssetIds.add(asset.id);

        const clipOffsetTicks = Math.max(0, sampleTick - clip.timelineStartTicks);
        const kfTransform = evaluateTransformAtOffset(clip.transform, clipOffsetTicks);
        const progress01 = Math.min(
          1,
          Math.max(0, clipOffsetTicks / Math.max(1, clip.durationTicks))
        );
        const motionTf = evaluateMotionTransformAtProgress(
          kfTransform.scale,
          clip.motion,
          progress01
        );
        const cssFilter = buildPreviewCssFilter(clip.colorGrade, clip.videoFx);

        let transOpacity = 1;
        let transSlideXPct = 0;
        let transSlideYPct = 0;
        let transZoomMult = 1;
        let transWipeMode: string | null = null;
        let transWipeP = 1;
        let transFlashWhite = 0;

        if (clip.transitionIn && clip.transitionIn.type !== "none") {
          const elapsedSec = ticksToSeconds(clipOffsetTicks);
          const dur = Math.max(0.05, clip.transitionIn.durationSec);
          if (elapsedSec >= 0 && elapsedSec < dur) {
            const p = Math.min(1, Math.max(0, elapsedSec / dur));
            const ease = 0.5 - 0.5 * Math.cos(Math.PI * p);
            const tType = clip.transitionIn.type;
            // Draw previous contiguous clip's cached frame behind incoming transition
            const prevClip: TimelineClip | undefined = [...track.clips]
              .filter((c) => c.id !== clip.id && c.timelineStartTicks < clip.timelineStartTicks)
              .sort((a, b) => b.timelineStartTicks - a.timelineStartTicks)[0];
            if (prevClip) {
              const prevCached = ramFrameCache.getLastValidFrame(prevClip.assetId);
              if (prevCached) {
                ctx.save();
                ctx.translate(cw / 2, ch / 2);
                drawSourceContained(ctx, prevCached, prevCached.width, prevCached.height, cw, ch);
                ctx.restore();
                drewAnyRealFrame = true;
              }
            }

            if (
              tType.startsWith("slide") ||
              tType.startsWith("smooth") ||
              tType.startsWith("cover") ||
              tType.startsWith("reveal")
            ) {
              if (tType.endsWith("left")) transSlideXPct = (1 - ease) * 32;
              else if (tType.endsWith("right")) transSlideXPct = -(1 - ease) * 32;
              else if (tType.endsWith("up")) transSlideYPct = (1 - ease) * 32;
              else if (tType.endsWith("down")) transSlideYPct = -(1 - ease) * 32;
              transOpacity = 0.35 + 0.65 * ease;
            } else if (
              tType.startsWith("wipe") ||
              tType.startsWith("diag") ||
              tType.includes("slice") ||
              tType.includes("wind")
            ) {
              transWipeMode = tType;
              transWipeP = ease;
            } else if (
              tType.startsWith("circle") ||
              tType === "radial" ||
              tType === "rectcrop" ||
              tType.includes("open") ||
              tType.includes("close")
            ) {
              transWipeMode = tType;
              transWipeP = ease;
            } else if (tType === "zoomin" || tType === "distance" || tType.startsWith("squeeze")) {
              transZoomMult = 1 + (1 - ease) * 0.25;
              transOpacity = ease;
            } else if (tType === "fadeblack") {
              transOpacity = Math.max(0, p * 2 - 1);
            } else if (tType === "fadewhite") {
              transFlashWhite = 1 - Math.abs(p * 2 - 1);
              transOpacity = p >= 0.5 ? 1 : 0;
            } else if (tType === "hblur" || tType === "pixelize") {
              transOpacity = ease;
              transZoomMult = 1 + (1 - ease) * 0.08;
            } else {
              transOpacity = ease;
            }
          }
        }

        const finalTxPx = ((kfTransform.x * 50 + motionTf.translateXPct + transSlideXPct) / 100) * cw;
        const finalTyPx = ((kfTransform.y * 50 + motionTf.translateYPct + transSlideYPct) / 100) * ch;
        const rotRad = (kfTransform.rotation * Math.PI) / 180;
        const finalAlpha = Math.max(
          0,
          Math.min(1, kfTransform.opacity * motionTf.opacity * transOpacity)
        );

        let sourceEl: CanvasImageSource | null = null;
        let sw = 0;
        let sh = 0;

        if (asset.kind === "image") {
          const img = videoDeckPool.getImage(asset.id, getMediaStreamUrl(asset.id, true));
          if (img.complete && img.naturalWidth > 0) {
            sourceEl = img;
            sw = img.naturalWidth;
            sh = img.naturalHeight;
          } else {
            nextHint = "Memuat gambar...";
          }
        } else {
          const rev = revs[asset.id];
          const src = getMediaStreamUrl(asset.id, false, rev);
          const deck = videoDeckPool.getDeck(asset.id, src, Boolean(rev));
          videoDeckPool.syncDeck(deck, sourceTimeSec, playing, pRate * clip.speed);

          if (deck.video.readyState >= 2 && deck.video.videoWidth > 0) {
            sourceEl = deck.video;
            sw = deck.video.videoWidth;
            sh = deck.video.videoHeight;
            ramFrameCache.captureFromVideo(asset.id, sourceTimeSec, deck.video);
          } else {
            // Instant RAM cache fallback so seek/cut NEVER flashes black
            const cached =
              ramFrameCache.getFrame(asset.id, sourceTimeSec) ??
              ramFrameCache.getLastValidFrame(asset.id);
            if (cached) {
              sourceEl = cached;
              sw = cached.width;
              sh = cached.height;
            } else if (deck.lastError) {
              nextHint = deck.lastError;
            } else {
              nextHint = "Memuat frame...";
            }
          }
        }

        if (sourceEl && sw > 0 && sh > 0) {
          ctx.save();
          if (transWipeMode) {
            ctx.beginPath();
            if (transWipeMode.startsWith("circle") || transWipeMode === "radial") {
              const r = Math.hypot(cw, ch) * 0.55 * transWipeP;
              ctx.arc(cw / 2, ch / 2, Math.max(1, r), 0, Math.PI * 2);
            } else if (transWipeMode === "rectcrop" || transWipeMode.includes("open") || transWipeMode.includes("close")) {
              const rw = cw * transWipeP;
              const rh = ch * transWipeP;
              ctx.rect((cw - rw) / 2, (ch - rh) / 2, rw, rh);
            } else if (transWipeMode.endsWith("right")) {
              ctx.rect(cw * (1 - transWipeP), 0, cw * transWipeP, ch);
            } else if (transWipeMode.endsWith("up")) {
              ctx.rect(0, ch * (1 - transWipeP), cw, ch * transWipeP);
            } else if (transWipeMode.endsWith("down")) {
              ctx.rect(0, 0, cw, ch * transWipeP);
            } else {
              ctx.rect(0, 0, cw * transWipeP, ch);
            }
            ctx.clip();
          }
          ctx.globalAlpha = finalAlpha;
          if ("filter" in ctx && cssFilter !== "none") {
            ctx.filter = cssFilter;
          }
          ctx.translate(cw / 2 + finalTxPx, ch / 2 + finalTyPx);
          if (Math.abs(rotRad) > 0.0005) ctx.rotate(rotRad);
          ctx.scale(motionTf.scale * transZoomMult, motionTf.scale * transZoomMult);
          drawSourceContained(ctx, sourceEl, sw, sh, cw, ch);
          ctx.restore();
          drewAnyRealFrame = true;

          if (transFlashWhite > 0.01) {
            ctx.save();
            ctx.fillStyle = `rgba(255, 255, 255, ${transFlashWhite.toFixed(3)})`;
            ctx.fillRect(0, 0, cw, ch);
            ctx.restore();
          }

          // Optional vignette matching FFmpeg vignette
          if (
            clip.videoFx?.presetId === "vignette" ||
            clip.videoFx?.presetId === "bw-noir"
          ) {
            const grad = ctx.createRadialGradient(
              cw / 2,
              ch / 2,
              Math.min(cw, ch) * 0.34,
              cw / 2,
              ch / 2,
              Math.max(cw, ch) * 0.65
            );
            grad.addColorStop(0, "rgba(0,0,0,0)");
            grad.addColorStop(1, "rgba(0,0,0,0.62)");
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, cw, ch);
          }
        }
      }

      if (drewAnyRealFrame) {
        if (!lastGoodCanvasRef.current) {
          lastGoodCanvasRef.current = document.createElement("canvas");
        }
        const lg = lastGoodCanvasRef.current;
        if (lg.width !== cw || lg.height !== ch) {
          lg.width = cw;
          lg.height = ch;
        }
        lg.getContext("2d")?.drawImage(canvas, 0, 0);
      } else if (lastGoodCanvasRef.current && lastGoodCanvasRef.current.width > 0) {
        // Hold last valid frame instead of flashing black during rapid scrubbing/cuts
        ctx.drawImage(lastGoodCanvasRef.current, 0, 0, cw, ch);
      }

      ctx.restore();
      setBufferingHint(nextHint);

      videoDeckPool.pauseInactive(activeAssetIds);
      videoDeckPool.preloadUpcoming(upcomingPreload);
      videoDeckPool.prune(activeAssetIds, ramFrameCache.getLimits().maxDecks);

      if (playing || nextHint === "Memuat frame...") {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [project, proxyRevs, playheadTicks, isPlaying, playbackRate]);

  const captionBeats = project.captions?.enabled ? buildActiveCaptionBeats(project) : [];
  const activeCaption = project.captions?.enabled
    ? getActiveCaptionBeatAtTick(captionBeats, playheadTicks)
    : null;
  const fallbackPreviewCaption =
    project.captions?.enabled && !activeCaption && captionBeats.length > 0
      ? { beat: captionBeats[0], activeWordIndex: 0 }
      : null;
  const shownCaption = activeCaption ?? fallbackPreviewCaption;
  const activeOverlays = getActiveOverlaysAtTick(project, playheadTicks);

  const hasAnyVisualClip = project.tracks.some(
    (t) => t.kind === "video" && t.clips.some((c) => c.kind !== "audio")
  );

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
          <canvas
            ref={canvasRef}
            data-testid="program-monitor-canvas"
            className={hasAnyVisualClip ? "block h-full w-full" : "hidden"}
          />

          {!hasAnyVisualClip && (
            <div className="flex flex-col items-center justify-center gap-2 p-6 text-center text-zinc-400">
              <Film className="h-8 w-8 text-zinc-500" aria-hidden="true" />
              <p className="text-xs font-semibold text-zinc-200">
                Preview siap digunakan
              </p>
              <p className="max-w-[210px] text-[11px] leading-relaxed text-zinc-400">
                Tarik &amp; lepas media ke sini atau tekan Buat Sample Video (6d) di panel Media.
              </p>
            </div>
          )}

          {/* Subtle status badge only when genuinely loading/waiting for codec proxy */}
          {hasAnyVisualClip && bufferingHint && (
            <div
              className="pointer-events-none absolute top-2 left-2 rounded px-2 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: "rgba(17, 19, 24, 0.78)",
                color: "#FFFDF9",
                border: "1px solid rgba(255, 107, 26, 0.45)",
              }}
            >
              {bufferingHint}
            </div>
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

          {/* Live Per-Word Caption Preview (matches 30-template ASS burn-in safe zones) */}
          {project.captions?.enabled && shownCaption && (() => {
            const preset = CAPTION_STYLE_PRESETS[project.captions.styleId];
            const isBox =
              preset?.boxMode === "box" ||
              (project.captions.bgColor !== "transparent" && Boolean(project.captions.bgColor));
            const activeScale =
              preset?.animation === "slam"
                ? 1.16
                : preset?.animation === "bounce"
                  ? 1.12
                  : preset?.animation === "pop"
                    ? 1.09
                    : 1;
            return (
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
                    fontStyle: preset?.italic ? "italic" : "normal",
                    letterSpacing: preset?.letterSpacing ? `${preset.letterSpacing * 0.45}px` : undefined,
                    fontSize: `${Math.max(12, Math.round(project.captions.fontSizePx * 0.4))}px`,
                    backgroundColor: isBox ? project.captions.bgColor : "transparent",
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
                          transform: isActive ? `scale(${activeScale})` : "scale(1)",
                          display: "inline-block",
                          transition: "transform 90ms ease-out",
                          textShadow: isBox
                            ? "none"
                            : `0 2px 4px ${project.captions.outlineColor}, -1px -1px 0 ${project.captions.outlineColor}, 1px -1px 0 ${project.captions.outlineColor}, -1px 1px 0 ${project.captions.outlineColor}, 1px 1px 0 ${project.captions.outlineColor}`,
                        }}
                      >
                        {w.text}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Optional Social Safe Zone Guide (9:16 Reels / TikTok) */}
          {safeZoneVisible && (
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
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
              {duckActive && <span style={{ color: "var(--warning)" }}>DUCK</span>}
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
