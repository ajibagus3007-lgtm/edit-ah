import { useEffect, useRef, useState } from "react";
import {
  buildActiveCaptionBeats,
  buildPreviewCssFilter,
  CAPTION_STYLE_PRESETS,
  computeTimelineDurationTicks,
  evaluateBeatPulseAtSec,
  evaluateMotionTransformAtProgress,
  evaluateOverlayAnimationAtTime,
  evaluateTransformAtOffset,
  formatTimecode,
  FramingGridMode,
  getActiveCaptionBeatAtTick,
  getActiveClipsAtTick,
  getActiveOverlaysAtTick,
  getActiveParticleLayersAtTick,
  getActiveSpectrumLayersAtTick,
  getStickerPresetById,
  secondsToTicks,
  ticksPerFrame,
  ticksToSeconds,
  TimelineClip,
} from "@editah/core";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Film,
  Grid,
  Heart,
  Maximize2,
  MessageCircle,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  Share2,
  SkipBack,
} from "lucide-react";
import { getCustomFontFileUrl, getMediaStreamUrl } from "../api/engineClient";
import type { RamPerformanceProfile } from "../api/engineClient";
import { webAudioEngine } from "../audio/webAudioEngine";
import { PlaybackResolution, ramFrameCache } from "../preview/ramFrameCache";
import {
  drawParticleLayersOnCanvas,
  drawSpectrumLayersOnCanvas,
} from "../preview/spectrumParticleRenderer";
import { videoDeckPool } from "../preview/videoDeckPool";
import { useEditorStore } from "../store/useEditorStore";
import { BrandWatermark } from "./BrandWatermark";

function resolvePreviewCanvasSize(
  projectW: number,
  projectH: number,
  playbackRes: PlaybackResolution,
  ramProfile: RamPerformanceProfile
): { width: number; height: number } {
  const pw = Math.max(2, projectW || 1280);
  const ph = Math.max(2, projectH || 720);
  const maxEdgeTarget =
    playbackRes === "full"
      ? 1280
      : playbackRes === "half"
        ? 640
        : playbackRes === "quarter"
          ? 360
          : ramProfile === "max"
            ? 1080
            : ramProfile === "balanced"
              ? 720
              : 480;
  const maxSide = Math.max(pw, ph);
  const ratio = Math.min(1, maxEdgeTarget / maxSide);
  const w = Math.max(180, Math.round((pw * ratio) / 2) * 2);
  const h = Math.max(180, Math.round((ph * ratio) / 2) * 2);
  return { width: w, height: h };
}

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

function drawSourceCovered(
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
    rw = dh * srcRatio;
  } else {
    rh = dw / srcRatio;
  }
  ctx.drawImage(source, -rw / 2, -rh / 2, rw, rh);
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) return [0, 255, 0];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function applyLiveChromaKey(
  scratch: HTMLCanvasElement,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  keyColor: string,
  similarity: number,
  blend: number
): HTMLCanvasElement {
  const maxEdge = 480;
  const scale = Math.min(1, maxEdge / Math.max(sw, sh, 1));
  const cw = Math.max(2, Math.round(sw * scale));
  const ch = Math.max(2, Math.round(sh * scale));
  if (scratch.width !== cw || scratch.height !== ch) {
    scratch.width = cw;
    scratch.height = ch;
  }
  const sctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!sctx) return scratch;
  sctx.clearRect(0, 0, cw, ch);
  sctx.drawImage(source, 0, 0, cw, ch);

  const img = sctx.getImageData(0, 0, cw, ch);
  const data = img.data;
  const [kr, kg, kb] = parseHexRgb(keyColor);
  const maxDist = Math.sqrt(255 * 255 * 3);
  const sim = Math.min(0.5, Math.max(0.01, similarity));
  const bl = Math.max(0.005, Math.min(0.3, blend));

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - kr;
    const dg = data[i + 1] - kg;
    const db = data[i + 2] - kb;
    const distNorm = Math.sqrt(dr * dr + dg * dg + db * db) / maxDist;
    if (distNorm <= sim) {
      data[i + 3] = 0;
    } else if (distNorm < sim + bl) {
      const a = (distNorm - sim) / bl;
      data[i + 3] = Math.round(data[i + 3] * Math.min(1, Math.max(0, a)));
    }
  }
  sctx.putImageData(img, 0, 0);
  return scratch;
}

/**
 * Multi-layer anti-black-frame Canvas compositor backed by a persistent <video> deck pool
 * and bounded LRU RAM frame cache. Never unmounts decoders on cuts and holds last-valid frames.
 */
export function ProgramMonitor({
  layoutMode = "center-preview",
}: {
  layoutMode?: "center-preview" | "right-preview";
} = {}) {
  const project = useEditorStore((s) => s.history.present);
  const proxyRevs = useEditorStore((s) => s.proxyRevs);
  const audioProxyRevs = useEditorStore((s) => s.audioProxyRevs);
  const playbackResolution = useEditorStore((s) => s.playbackResolution);
  const ramProfile = useEditorStore((s) => s.ramProfile);
  const refreshProxyStatuses = useEditorStore((s) => s.refreshProxyStatuses);
  const setPlaybackResolution = useEditorStore((s) => s.setPlaybackResolution);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const playbackRate = useEditorStore((s) => s.playbackRate);
  const safeZoneVisible = useEditorStore((s) => s.safeZoneVisible);
  const framingGrid = useEditorStore((s) => s.framingGrid);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedOverlayId = useEditorStore((s) => s.selectedOverlayId);
  const maskEditMode = useEditorStore((s) => s.maskEditMode);
  const musicBeatTicks = useEditorStore((s) => s.musicBeatTicks);
  const selectedAudioTrackId = useEditorStore((s) => s.selectedAudioTrackId);

  const setPlayheadTicks = useEditorStore((s) => s.setPlayheadTicks);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const togglePlayPause = useEditorStore((s) => s.togglePlayPause);
  const toggleSafeZone = useEditorStore((s) => s.toggleSafeZone);
  const setFramingGrid = useEditorStore((s) => s.setFramingGrid);
  const selectOverlay = useEditorStore((s) => s.selectOverlay);
  const updateClip = useEditorStore((s) => s.updateClip);
  const updateOverlay = useEditorStore((s) => s.updateOverlay);
  const applyClipPolygonMask = useEditorStore((s) => s.applyClipPolygonMask);
  const upsertTransformKeyframe = useEditorStore((s) => s.upsertTransformKeyframe);

  const [draggingMaskIdx, setDraggingMaskIdx] = useState<number | null>(null);
  const [liveMaskPts, setLiveMaskPts] = useState<Array<{ x: number; y: number }> | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewFrameRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const lastGoodCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chromaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastBufferingHintRef = useRef<string | null>(null);
  const drawCurrentFrameRef = useRef<(tickOverride?: number) => void>(() => {});
  const clipDragPatchRef = useRef<{
    clipId: string;
    x: number;
    y: number;
    scale: number;
    rotation: number;
  } | null>(null);
  const dragSessionRef = useRef<
    | {
        target: "clip";
        mode: "move" | "scale" | "rotate";
        clipId: string;
        startClientX: number;
        startClientY: number;
        rect: DOMRect;
        initX: number;
        initY: number;
        initScale: number;
        initRot: number;
        initDist: number;
        initAngle: number;
      }
    | {
        target: "overlay";
        mode: "move" | "scale";
        overlayId: string;
        startClientX: number;
        startClientY: number;
        rect: DOMRect;
        initX: number;
        initY: number;
        initWidthPct: number;
      }
    | null
  >(null);
  const [liveOverlayPatch, setLiveOverlayPatch] = useState<{
    overlayId: string;
    x: number;
    y: number;
    widthPct: number;
  } | null>(null);
  const [liveClipHud, setLiveClipHud] = useState<{
    clipId: string;
    x: number;
    y: number;
    scale: number;
    rotation: number;
    dragging: boolean;
  } | null>(null);
  const [meterPeakDb, setMeterPeakDb] = useState(-60);
  const [duckActive, setDuckActive] = useState(false);
  const [bufferingHint, setBufferingHint] = useState<string | null>(null);
  const [previewZoomPct, setPreviewZoomPct] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [audioHint, setAudioHint] = useState<{ error: string | null; buffering: boolean }>({
    error: null,
    buffering: false,
  });

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = () => {
    const el = viewportRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    } else {
      void el.requestFullscreen?.().catch(() => undefined);
    }
  };

  const totalTicks = computeTimelineDurationTicks(project);

  // Poll background GOP-8 video & .audio.m4a proxy readiness until every asset is ready
  useEffect(() => {
    const assets = Object.values(project.assets);
    const pendingVideo = assets.filter((a) => a.kind === "video" && !proxyRevs[a.id]).length;
    const pendingAudio = assets.filter((a) => a.hasAudio && !audioProxyRevs[a.id]).length;
    if (pendingVideo === 0 && pendingAudio === 0) return;

    void refreshProxyStatuses();
    const timer = setInterval(() => {
      void refreshProxyStatuses();
    }, 2500);
    return () => clearInterval(timer);
  }, [project.assets, proxyRevs, audioProxyRevs, refreshProxyStatuses]);

  // Unified single 60fps playback rAF loop locked to hardware audio clock when available
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const store = useEditorStore.getState();
      const proj = store.history.present;
      const maxTicks = computeTimelineDurationTicks(proj);

      const audioClockTicks = webAudioEngine.getMasterClockTimelineTicks(
        proj,
        store.playheadTicks,
        store.playbackRate
      );
      const next =
        audioClockTicks !== null && audioClockTicks >= store.playheadTicks
          ? audioClockTicks
          : store.playheadTicks + Math.round(dtSec * store.playbackRate * 240_000);

      if (maxTicks > 0 && next >= maxTicks) {
        setPlayheadTicks(maxTicks);
        webAudioEngine.sync(proj, maxTicks, false, store.playbackRate, store.audioProxyRevs);
        drawCurrentFrameRef.current(maxTicks);
        setPlaying(false);
        return;
      }
      if (next <= 0 && store.playbackRate < 0) {
        setPlayheadTicks(0);
        webAudioEngine.sync(proj, 0, false, store.playbackRate, store.audioProxyRevs);
        drawCurrentFrameRef.current(0);
        setPlaying(false);
        return;
      }
      setPlayheadTicks(next);
      webAudioEngine.sync(proj, next, true, store.playbackRate, store.audioProxyRevs);
      drawCurrentFrameRef.current(next);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, setPlayheadTicks, setPlaying]);

  // Synchronize Web Audio when paused/scrubbing (playback sync happens inside unified rAF loop)
  useEffect(() => {
    if (isPlaying) return;
    webAudioEngine.sync(project, playheadTicks, false, playbackRate, audioProxyRevs);
  }, [isPlaying, project, playheadTicks, playbackRate, audioProxyRevs]);

  // Compact live meter & honest audio status update while playing
  useEffect(() => {
    if (!isPlaying) {
      setMeterPeakDb(-60);
      setDuckActive(false);
      setAudioHint(webAudioEngine.getPlaybackStatus());
      return;
    }
    const timer = setInterval(() => {
      const t = webAudioEngine.getTelemetry(selectedAudioTrackId);
      setMeterPeakDb(t.peakDb);
      setDuckActive(t.duckingActive);
      setAudioHint(webAudioEngine.getPlaybackStatus());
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

  // Keep stable frame renderer in a ref so playback never tears down/recreates compositor effects
  drawCurrentFrameRef.current = (tickOverride?: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const store = useEditorStore.getState();
    const proj = store.history.present;
    const revs = store.proxyRevs;
    const tick = tickOverride ?? store.playheadTicks;
    const playing = store.isPlaying;
    const pRate = store.playbackRate;
    const maxTicks = computeTimelineDurationTicks(proj);

    const { width: cw, height: ch } = resolvePreviewCanvasSize(
      proj.settings.width || 1280,
      proj.settings.height || 720,
      store.playbackResolution,
      store.ramProfile
    );
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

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

      const bgMode = proj.settings.canvasBgMode ?? "black";
      const bgFill = bgMode === "color" ? (proj.settings.canvasBgColor ?? "#000000") : "#000000";

      const activeSpectrums = getActiveSpectrumLayersAtTick(proj, sampleTick);
      const activeParticles = getActiveParticleLayersAtTick(proj, sampleTick);
      const getLogoImg = (assetId: string) =>
        videoDeckPool.getImage(assetId, getMediaStreamUrl(assetId, true));

      if (activeFrames.length === 0) {
        videoDeckPool.pauseInactive(activeAssetIds);
        ctx.fillStyle = bgFill;
        ctx.fillRect(0, 0, cw, ch);
        if (activeSpectrums.length > 0) {
          drawSpectrumLayersOnCanvas(
            ctx,
            activeSpectrums,
            sampleTick,
            playing,
            webAudioEngine.getMasterFftBins(),
            cw,
            ch,
            getLogoImg
          );
        }
        if (activeParticles.length > 0) {
          drawParticleLayersOnCanvas(ctx, activeParticles, sampleTick, cw, ch);
        }
        setBufferingHint(null);
        return;
      }

      ctx.save();
      ctx.fillStyle = bgFill;
      ctx.fillRect(0, 0, cw, ch);

      let drewAnyRealFrame = false;
      let nextHint: string | null = null;

      for (const frame of activeFrames) {
        const { clip, track, sourceTimeSec } = frame;
        const asset = proj.assets[clip.assetId];
        if (!asset) continue;
        activeAssetIds.add(asset.id);

        const clipOffsetTicks = Math.max(0, sampleTick - clip.timelineStartTicks);
        const evalTf = evaluateTransformAtOffset(clip.transform, clipOffsetTicks);
        const dragOv =
          clipDragPatchRef.current && clipDragPatchRef.current.clipId === clip.id
            ? clipDragPatchRef.current
            : null;
        const kfTransform = dragOv
          ? {
              ...evalTf,
              x: dragOv.x,
              y: dragOv.y,
              scale: dragOv.scale,
              rotation: dragOv.rotation,
            }
          : evalTf;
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
          let renderEl: CanvasImageSource = sourceEl;
          let rsw = sw;
          let rsh = sh;
          if (clip.chromaKey?.enabled) {
            if (!chromaCanvasRef.current) {
              chromaCanvasRef.current = document.createElement("canvas");
            }
            const keyed = applyLiveChromaKey(
              chromaCanvasRef.current,
              sourceEl,
              sw,
              sh,
              clip.chromaKey.keyColor,
              clip.chromaKey.similarity,
              clip.chromaKey.blend
            );
            renderEl = keyed;
            rsw = keyed.width;
            rsh = keyed.height;
          }

          const rawFitMode = clip.transform.fitMode ?? "contain";
          const fitMode =
            rawFitMode === "contain" && proj.settings.canvasBgMode === "blur"
              ? "blur-bg"
              : rawFitMode;
          const flipScaleX = clip.transform.flipH ? -1 : 1;
          const flipScaleY = clip.transform.flipV ? -1 : 1;

          const isBeatFx =
            clip.videoFx?.presetId === "beat-glow" ||
            clip.videoFx?.presetId === "beat-side-blur" ||
            clip.videoFx?.presetId === "beat-shockwave";
          let beatPulse = 0;
          if (isBeatFx && (clip.videoFx?.intensity ?? 0) > 0.01) {
            const rawBeatTicks =
              proj.settings.beatTicks && proj.settings.beatTicks.length > 0
                ? proj.settings.beatTicks
                : musicBeatTicks;
            const beatTimesSec = rawBeatTicks.map(ticksToSeconds);
            beatPulse =
              evaluateBeatPulseAtSec(ticksToSeconds(sampleTick), beatTimesSec, 0.14) *
              (clip.videoFx?.intensity ?? 0.6);
          }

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
          ctx.translate(cw / 2 + finalTxPx, ch / 2 + finalTyPx);
          if (Math.abs(rotRad) > 0.0005) ctx.rotate(rotRad);
          const beatScale =
            clip.videoFx?.presetId === "beat-shockwave" ? 1 + beatPulse * 0.06 : 1;
          ctx.scale(
            motionTf.scale * transZoomMult * beatScale,
            motionTf.scale * transZoomMult * beatScale
          );

          // Live Custom Polygon Mask clip
          if (clip.polygonMask?.enabled && clip.polygonMask.points.length >= 3) {
            ctx.beginPath();
            if (clip.polygonMask.inverted) {
              ctx.rect(-cw / 2, -ch / 2, cw, ch);
            }
            clip.polygonMask.points.forEach((pt, pIdx) => {
              const mx = -cw / 2 + pt.x * cw;
              const my = -ch / 2 + pt.y * ch;
              if (pIdx === 0) ctx.moveTo(mx, my);
              else ctx.lineTo(mx, my);
            });
            ctx.closePath();
            ctx.clip(clip.polygonMask.inverted ? "evenodd" : "nonzero");
          }

          if (fitMode === "blur-bg") {
            ctx.save();
            const bgBlurFilter = cssFilter !== "none" ? `${cssFilter} blur(14px)` : "blur(14px)";
            if ("filter" in ctx) ctx.filter = bgBlurFilter;
            ctx.scale(flipScaleX, flipScaleY);
            drawSourceCovered(ctx, sourceEl, sw, sh, cw, ch);
            ctx.restore();
          }

          ctx.save();
          if ("filter" in ctx && cssFilter !== "none") {
            ctx.filter = cssFilter;
          }
          ctx.scale(flipScaleX, flipScaleY);
          if (fitMode === "cover") {
            drawSourceCovered(ctx, renderEl, rsw, rsh, cw, ch);
          } else {
            drawSourceContained(ctx, renderEl, rsw, rsh, cw, ch);
          }
          ctx.restore();

          if (isBeatFx && beatPulse > 0.03) {
            ctx.save();
            if (clip.videoFx?.presetId === "beat-glow") {
              ctx.fillStyle = `rgba(255, 240, 200, ${(beatPulse * 0.24).toFixed(3)})`;
              ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
            } else if (clip.videoFx?.presetId === "beat-side-blur") {
              const vig = ctx.createRadialGradient(
                0,
                0,
                Math.min(cw, ch) * 0.28,
                0,
                0,
                Math.max(cw, ch) * 0.68
              );
              vig.addColorStop(0, "rgba(0,0,0,0)");
              vig.addColorStop(1, `rgba(0,0,0,${Math.min(0.82, 0.25 + beatPulse * 0.55).toFixed(3)})`);
              ctx.fillStyle = vig;
              ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
            } else if (clip.videoFx?.presetId === "beat-shockwave") {
              ctx.strokeStyle = `rgba(56, 189, 248, ${(beatPulse * 0.55).toFixed(3)})`;
              ctx.lineWidth = Math.max(2, beatPulse * 10);
              ctx.beginPath();
              ctx.arc(0, 0, Math.min(cw, ch) * (0.18 + beatPulse * 0.35), 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }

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

      if (activeSpectrums.length > 0) {
        drawSpectrumLayersOnCanvas(
          ctx,
          activeSpectrums,
          sampleTick,
          playing,
          webAudioEngine.getMasterFftBins(),
          cw,
          ch,
          getLogoImg
        );
      }
      if (activeParticles.length > 0) {
        drawParticleLayersOnCanvas(ctx, activeParticles, sampleTick, cw, ch);
      }

      ctx.restore();
      if (lastBufferingHintRef.current !== nextHint) {
        lastBufferingHintRef.current = nextHint;
        setBufferingHint(nextHint);
      }

      videoDeckPool.pauseInactive(activeAssetIds);
      videoDeckPool.preloadUpcoming(upcomingPreload);
      videoDeckPool.prune(activeAssetIds, ramFrameCache.getLimits().maxDecks);
  };

  // Draw paused/scrubbing frames on state change (gentle retry if decoder is warming first frame)
  useEffect(() => {
    if (isPlaying) return;
    drawCurrentFrameRef.current(playheadTicks);

    let retries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const retryIfLoading = () => {
      if (lastBufferingHintRef.current !== "Memuat frame..." || retries >= 15) return;
      retries += 1;
      timer = setTimeout(() => {
        drawCurrentFrameRef.current(useEditorStore.getState().playheadTicks);
        retryIfLoading();
      }, 60);
    };
    retryIfLoading();

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isPlaying, project, proxyRevs, audioProxyRevs, playbackResolution, ramProfile, playheadTicks, playbackRate]);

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
  const activeSelectedFrame =
    !isPlaying && selectedClipId
      ? getActiveClipsAtTick(project, playheadTicks).find(
          (f) => f.track.kind === "video" && f.clip.id === selectedClipId && f.clip.kind !== "audio"
        ) ?? null
      : null;

  const selectedClipTransform = activeSelectedFrame
    ? liveClipHud && liveClipHud.clipId === activeSelectedFrame.clip.id
      ? liveClipHud
      : (() => {
          const off = Math.max(0, playheadTicks - activeSelectedFrame.clip.timelineStartTicks);
          const ev = evaluateTransformAtOffset(activeSelectedFrame.clip.transform, off);
          return {
            clipId: activeSelectedFrame.clip.id,
            x: ev.x,
            y: ev.y,
            scale: ev.scale,
            rotation: ev.rotation,
            dragging: false,
          };
        })()
    : null;

  const startClipDrag = (
    e: React.PointerEvent,
    mode: "move" | "scale" | "rotate"
  ) => {
    if (!activeSelectedFrame || !selectedClipTransform || !previewFrameRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = previewFrameRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width * (0.5 + selectedClipTransform.x * 0.5);
    const cy = rect.top + rect.height * (0.5 + selectedClipTransform.y * 0.5);
    const initDist = Math.max(12, Math.hypot(e.clientX - cx, e.clientY - cy));
    const initAngle = Math.atan2(e.clientY - cy, e.clientX - cx);

    dragSessionRef.current = {
      target: "clip",
      mode,
      clipId: activeSelectedFrame.clip.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      rect,
      initX: selectedClipTransform.x,
      initY: selectedClipTransform.y,
      initScale: selectedClipTransform.scale,
      initRot: selectedClipTransform.rotation,
      initDist,
      initAngle,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setLiveClipHud({ ...selectedClipTransform, dragging: true });
  };

  const startOverlayDrag = (
    e: React.PointerEvent,
    ovId: string,
    mode: "move" | "scale"
  ) => {
    const ov = activeOverlays.find((o) => o.id === ovId);
    if (!ov || !previewFrameRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    selectOverlay(ov.id);
    dragSessionRef.current = {
      target: "overlay",
      mode,
      overlayId: ov.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      rect: previewFrameRef.current.getBoundingClientRect(),
      initX: ov.x,
      initY: ov.y,
      initWidthPct: ov.widthPct,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setLiveOverlayPatch({ overlayId: ov.id, x: ov.x, y: ov.y, widthPct: ov.widthPct });
  };

  const onDirectPointerMove = (e: React.PointerEvent) => {
    const sess = dragSessionRef.current;
    if (!sess) return;
    e.stopPropagation();

    if (sess.target === "overlay") {
      if (sess.mode === "move") {
        const dx = ((e.clientX - sess.startClientX) / Math.max(1, sess.rect.width)) * 2;
        const dy = ((e.clientY - sess.startClientY) / Math.max(1, sess.rect.height)) * 2;
        setLiveOverlayPatch({
          overlayId: sess.overlayId,
          x: Math.max(-0.9, Math.min(0.9, Number((sess.initX + dx).toFixed(3)))),
          y: Math.max(-0.9, Math.min(0.9, Number((sess.initY + dy).toFixed(3)))),
          widthPct: sess.initWidthPct,
        });
      } else {
        const dxPct = ((e.clientX - sess.startClientX) / Math.max(1, sess.rect.width)) * 200;
        setLiveOverlayPatch({
          overlayId: sess.overlayId,
          x: sess.initX,
          y: sess.initY,
          widthPct: Math.max(10, Math.min(95, Math.round(sess.initWidthPct + dxPct))),
        });
      }
      return;
    }

    let nextX = sess.initX;
    let nextY = sess.initY;
    let nextScale = sess.initScale;
    let nextRot = sess.initRot;

    if (sess.mode === "move") {
      const dx = ((e.clientX - sess.startClientX) / Math.max(1, sess.rect.width)) * 2;
      const dy = ((e.clientY - sess.startClientY) / Math.max(1, sess.rect.height)) * 2;
      nextX = Math.max(-1, Math.min(1, Number((sess.initX + dx).toFixed(3))));
      nextY = Math.max(-1, Math.min(1, Number((sess.initY + dy).toFixed(3))));
    } else if (sess.mode === "scale") {
      const cx = sess.rect.left + sess.rect.width * (0.5 + sess.initX * 0.5);
      const cy = sess.rect.top + sess.rect.height * (0.5 + sess.initY * 0.5);
      const dist = Math.max(12, Math.hypot(e.clientX - cx, e.clientY - cy));
      nextScale = Math.max(0.25, Math.min(3.0, Number((sess.initScale * (dist / sess.initDist)).toFixed(2))));
    } else if (sess.mode === "rotate") {
      const cx = sess.rect.left + sess.rect.width * (0.5 + sess.initX * 0.5);
      const cy = sess.rect.top + sess.rect.height * (0.5 + sess.initY * 0.5);
      const angle = Math.atan2(e.clientY - cy, e.clientX - cx);
      let deg = sess.initRot + ((angle - sess.initAngle) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      if (deg > 180) deg -= 360;
      if (deg < -180) deg += 360;
      nextRot = Math.round(deg);
    }

    clipDragPatchRef.current = {
      clipId: sess.clipId,
      x: nextX,
      y: nextY,
      scale: nextScale,
      rotation: nextRot,
    };
    setLiveClipHud({
      clipId: sess.clipId,
      x: nextX,
      y: nextY,
      scale: nextScale,
      rotation: nextRot,
      dragging: true,
    });
    drawCurrentFrameRef.current(useEditorStore.getState().playheadTicks);
  };

  const onDirectPointerUp = (e: React.PointerEvent) => {
    const sess = dragSessionRef.current;
    if (!sess) return;
    dragSessionRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore release errors
    }

    if (sess.target === "overlay" && liveOverlayPatch) {
      updateOverlay(sess.overlayId, {
        x: liveOverlayPatch.x,
        y: liveOverlayPatch.y,
        widthPct: liveOverlayPatch.widthPct,
      });
      setLiveOverlayPatch(null);
      return;
    }

    const patch = clipDragPatchRef.current;
    clipDragPatchRef.current = null;
    setLiveClipHud(null);
    if (!patch) return;

    const clip = activeSelectedFrame?.clip;
    if (clip && clip.transform.keyframes && clip.transform.keyframes.length > 0) {
      const off = Math.max(0, Math.min(clip.durationTicks, playheadTicks - clip.timelineStartTicks));
      upsertTransformKeyframe(clip.id, off, {
        x: patch.x,
        y: patch.y,
        scale: patch.scale,
        rotation: patch.rotation,
      });
    } else {
      updateClip(patch.clipId, {
        transform: {
          x: patch.x,
          y: patch.y,
          scale: patch.scale,
          rotation: patch.rotation,
        },
      });
    }
  };

  const hasAnyVisualClip =
    project.tracks.some((t) => t.kind === "video" && t.clips.some((c) => c.kind !== "audio")) ||
    (project.spectrumLayers?.length ?? 0) > 0 ||
    (project.particleLayers?.length ?? 0) > 0;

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
      className={
        layoutMode === "right-preview"
          ? "flex h-full w-full md:w-[360px] lg:w-[420px] shrink-0 flex-col md:border-l min-w-0 min-h-0"
          : "flex flex-1 flex-col min-w-0 min-h-0"
      }
      style={{
        backgroundColor: "var(--bg-canvas)",
        ...(layoutMode === "right-preview" ? { borderColor: "var(--border)" } : {}),
      }}
    >
      {/* Viewport */}
      <div
        ref={viewportRef}
        className="relative flex flex-1 items-center justify-center p-3 sm:p-5 min-h-[200px] overflow-hidden"
        style={{ backgroundColor: "var(--bg-canvas)" }}
      >
        <BrandWatermark />
        <div
          ref={previewFrameRef}
          onClick={() => selectOverlay(null)}
          className="relative flex items-center justify-center overflow-hidden rounded-md border bg-black transition-transform duration-150"
          style={{
            aspectRatio: aspectStyle,
            maxHeight: "100%",
            maxWidth: "100%",
            height: project.settings.aspectRatio === "16:9" ? "auto" : "100%",
            width: project.settings.aspectRatio === "16:9" ? "100%" : "auto",
            borderColor: "var(--border)",
            backgroundColor:
              (project.settings.canvasBgMode ?? "black") === "color"
                ? (project.settings.canvasBgColor ?? "#000000")
                : "#000000",
            transform: previewZoomPct !== 100 ? `scale(${previewZoomPct / 100})` : undefined,
            transformOrigin: "center center",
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

          {/* Subtle status badge only when genuinely loading/waiting for codec proxy or audio */}
          {hasAnyVisualClip && (bufferingHint || audioHint.error || (isPlaying && audioHint.buffering)) && (
            <div
              data-testid="monitor-status-hint"
              className="pointer-events-none absolute top-2 left-2 rounded px-2 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: "rgba(17, 19, 24, 0.82)",
                color: audioHint.error ? "#FFB703" : "#FFFDF9",
                border: `1px solid ${audioHint.error ? "rgba(255, 183, 3, 0.65)" : "rgba(255, 107, 26, 0.45)"}`,
              }}
            >
              {audioHint.error
                ? `Audio: ${audioHint.error}`
                : bufferingHint
                  ? bufferingHint
                  : "Menyiapkan audio..."}
            </div>
          )}

          {/* Interactive Polygon Mask Point Editor */}
          {maskEditMode && !isPlaying && activeSelectedFrame && (() => {
            const clip = activeSelectedFrame.clip;
            const pts = liveMaskPts ?? clip.polygonMask?.points ?? [];
            const toNorm = (clientX: number, clientY: number) => {
              const rect = previewFrameRef.current?.getBoundingClientRect();
              if (!rect) return { x: 0.5, y: 0.5 };
              return {
                x: Math.max(0, Math.min(1, Number(((clientX - rect.left) / Math.max(1, rect.width)).toFixed(4)))),
                y: Math.max(0, Math.min(1, Number(((clientY - rect.top) / Math.max(1, rect.height)).toFixed(4)))),
              };
            };
            return (
              <svg
                data-testid="polygon-mask-editor"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full cursor-crosshair"
                style={{ zIndex: 20 }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (draggingMaskIdx !== null) return;
                  const pt = toNorm(e.clientX, e.clientY);
                  const nextPts = [...pts, pt];
                  applyClipPolygonMask(clip.id, {
                    enabled: nextPts.length >= 3,
                    points: nextPts,
                  });
                }}
                onPointerMove={(e) => {
                  if (draggingMaskIdx === null) return;
                  e.stopPropagation();
                  const pt = toNorm(e.clientX, e.clientY);
                  const nextPts = pts.map((p, idx) => (idx === draggingMaskIdx ? pt : p));
                  setLiveMaskPts(nextPts);
                }}
                onPointerUp={() => {
                  if (draggingMaskIdx === null) return;
                  if (liveMaskPts) {
                    applyClipPolygonMask(clip.id, {
                      enabled: liveMaskPts.length >= 3,
                      points: liveMaskPts,
                    });
                  }
                  setDraggingMaskIdx(null);
                  setLiveMaskPts(null);
                }}
              >
                {pts.length >= 2 && (
                  <polygon
                    points={pts.map((p) => `${p.x * 100},${p.y * 100}`).join(" ")}
                    fill="rgba(45, 212, 191, 0.14)"
                    stroke="#2DD4BF"
                    strokeWidth="0.6"
                    strokeDasharray="2 1.5"
                  />
                )}
                {pts.map((p, idx) => (
                  <circle
                    key={idx}
                    cx={p.x * 100}
                    cy={p.y * 100}
                    r="2.4"
                    fill="#2DD4BF"
                    stroke="#090B0F"
                    strokeWidth="0.5"
                    className="cursor-grab"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDraggingMaskIdx(idx);
                      setLiveMaskPts(pts);
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                ))}
              </svg>
            );
          })()}

          {/* Direct Manipulation Selection Box for Active Video/Image Clip */}
          {!isPlaying && !maskEditMode && selectedClipTransform && !selectedOverlayId && (
            <div
              data-testid="direct-transform-box"
              onPointerDown={(e) => startClipDrag(e, "move")}
              onPointerMove={onDirectPointerMove}
              onPointerUp={onDirectPointerUp}
              onClick={(e) => e.stopPropagation()}
              className="absolute border border-dashed cursor-move select-none"
              style={{
                left: `${50 + selectedClipTransform.x * 50}%`,
                top: `${50 + selectedClipTransform.y * 50}%`,
                width: `${Math.min(180, Math.max(18, selectedClipTransform.scale * 100))}%`,
                height: `${Math.min(180, Math.max(18, selectedClipTransform.scale * 100))}%`,
                transform: `translate(-50%, -50%) rotate(${selectedClipTransform.rotation}deg)`,
                borderColor: "rgba(45, 212, 191, 0.85)",
                boxShadow: "0 0 0 1px rgba(0,0,0,0.45) inset",
                zIndex: 8,
              }}
            >
              {/* Rotate Handle (Shift+Drag snaps 15 deg) */}
              <div
                className="absolute left-1/2 -top-6 -translate-x-1/2 flex flex-col items-center"
                onPointerDown={(e) => startClipDrag(e, "rotate")}
                onPointerMove={onDirectPointerMove}
                onPointerUp={onDirectPointerUp}
              >
                <div
                  data-testid="transform-rotate-handle"
                  title="Putar (tahan Shift untuk snap 15 derajat)"
                  className="h-3.5 w-3.5 rounded-full border-2 border-white bg-teal-400 cursor-grab active:cursor-grabbing shadow"
                />
                <div className="h-2.5 w-px bg-teal-300" />
              </div>

              {/* 4 Corner Resize Handles */}
              {(
                [
                  { id: "nw", cls: "-top-1.5 -left-1.5 cursor-nwse-resize" },
                  { id: "ne", cls: "-top-1.5 -right-1.5 cursor-nesw-resize" },
                  { id: "sw", cls: "-bottom-1.5 -left-1.5 cursor-nesw-resize" },
                  { id: "se", cls: "-bottom-1.5 -right-1.5 cursor-nwse-resize" },
                ] as const
              ).map((h) => (
                <div
                  key={h.id}
                  data-testid={`transform-scale-${h.id}`}
                  onPointerDown={(e) => startClipDrag(e, "scale")}
                  onPointerMove={onDirectPointerMove}
                  onPointerUp={onDirectPointerUp}
                  title="Tarik untuk mengubah ukuran"
                  className={`absolute h-3 w-3 rounded-sm border border-black bg-teal-300 shadow ${h.cls}`}
                />
              ))}

              {selectedClipTransform.dragging && (
                <div className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/85 px-1.5 py-0.5 font-mono text-[9px] text-teal-200">
                  X {Math.round(selectedClipTransform.x * 100)}% | Y {Math.round(selectedClipTransform.y * 100)}% |{" "}
                  {Math.round(selectedClipTransform.scale * 100)}% | {Math.round(selectedClipTransform.rotation)}°
                </div>
              )}
            </div>
          )}

          {/* Live Text, Shape & Animated Sticker Overlays (interactive drag & resize, above video, below captions) */}
          {activeOverlays.map((ov) => {
            const ovPatch = liveOverlayPatch?.overlayId === ov.id ? liveOverlayPatch : null;
            const ox = ovPatch ? ovPatch.x : ov.x;
            const oy = ovPatch ? ovPatch.y : ov.y;
            const ow = ovPatch ? ovPatch.widthPct : ov.widthPct;
            const isSelected = selectedOverlayId === ov.id;
            const localSec = Math.max(0, ticksToSeconds(playheadTicks - ov.startTicks));
            const durSec = Math.max(0.1, ticksToSeconds(ov.durationTicks));
            const anim = evaluateOverlayAnimationAtTime(ov, localSec, durSec);
            const preset = ov.stickerPresetId ? getStickerPresetById(ov.stickerPresetId) : undefined;
            const isUploadedSticker = ov.kind === "sticker" && Boolean(ov.stickerAssetId);
            const isVectorSticker =
              ov.kind === "sticker" &&
              preset &&
              (preset.shape === "ring" ||
                preset.shape === "arrow" ||
                preset.shape === "star" ||
                preset.shape === "eq");

            const filterParts: string[] = [];
            if (anim.blurPx > 0.2) filterParts.push(`blur(${anim.blurPx.toFixed(1)}px)`);
            if (Math.abs(anim.hueShiftDeg) > 1) {
              filterParts.push(`hue-rotate(${Math.round(anim.hueShiftDeg)}deg)`);
            }

            const outlineW = Math.max(0, ov.outlineWidth ?? 0);
            const outlineCol = ov.outlineColor ?? "#000000";
            const shadowB = Math.max(0, ov.shadowBlur ?? 0);
            const shadowCol = ov.shadowColor ?? "rgba(0,0,0,0.75)";
            const textShadows: string[] = [];
            if (outlineW > 0) {
              const w = Math.max(1, Math.round(outlineW * 0.55));
              textShadows.push(
                `${-w}px ${-w}px 0 ${outlineCol}`,
                `${w}px ${-w}px 0 ${outlineCol}`,
                `${-w}px ${w}px 0 ${outlineCol}`,
                `${w}px ${w}px 0 ${outlineCol}`
              );
            }
            if (shadowB > 0) {
              textShadows.push(`0 2px ${Math.round(shadowB * 0.6)}px ${shadowCol}`);
            }

            const rawText = ov.text || preset?.defaultText || "";
            const shownText =
              (ov.inAnimation === "typewriter" || ov.outAnimation === "typewriter") &&
              anim.revealRatio < 0.99
                ? rawText.slice(0, Math.max(1, Math.round(rawText.length * anim.revealRatio)))
                : rawText;
            const wipeClip =
              (ov.inAnimation === "wipe-linear" || ov.outAnimation === "wipe-linear") &&
              anim.revealRatio < 0.99
                ? `inset(0 ${Math.round((1 - anim.revealRatio) * 100)}% 0 0)`
                : undefined;

            const hasGradient =
              Array.isArray(ov.gradientColors) && ov.gradientColors.length === 2;
            const bgStyle =
              isUploadedSticker || isVectorSticker
                ? "transparent"
                : hasGradient
                  ? `linear-gradient(135deg, ${ov.gradientColors![0]}, ${ov.gradientColors![1]})`
                  : ov.bgColor || preset?.bgColor || "transparent";

            return (
              <div
                key={ov.id}
                data-testid={`live-overlay-${ov.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  selectOverlay(ov.id);
                }}
                onPointerDown={(e) => startOverlayDrag(e, ov.id, "move")}
                onPointerMove={onDirectPointerMove}
                onPointerUp={onDirectPointerUp}
                className="absolute flex items-center justify-center text-center font-bold cursor-move select-none"
                style={{
                  left: `${50 + ox * 50 + anim.txPct}%`,
                  top: `${50 + oy * 50 + anim.tyPct}%`,
                  width: `${ow}%`,
                  transform: `translate(-50%, -50%) rotate(${anim.rotationDeg.toFixed(1)}deg) scale(${anim.scale.toFixed(3)}) perspective(400px) rotateY(${anim.flipYDeg.toFixed(1)}deg)`,
                  background: bgStyle,
                  color: ov.color || preset?.textColor || "#FFFDF9",
                  opacity: anim.opacity,
                  filter: filterParts.length > 0 ? filterParts.join(" ") : undefined,
                  clipPath: wipeClip,
                  textShadow: textShadows.length > 0 ? textShadows.join(", ") : undefined,
                  fontSize: `${Math.max(10, Math.round(ov.fontSizePx * 0.36))}px`,
                  fontFamily: ov.fontFamily ? `"${ov.fontFamily}", sans-serif` : undefined,
                  borderRadius: ov.shapeType === "rect" ? "4px" : "999px",
                  padding: isUploadedSticker || isVectorSticker ? "2px" : "6px 12px",
                  outline: isSelected ? "1.5px dashed #FBBF24" : "none",
                  outlineOffset: "2px",
                  zIndex: 12,
                }}
              >
                {isUploadedSticker && ov.stickerAssetId ? (
                  <img
                    src={getMediaStreamUrl(ov.stickerAssetId, true)}
                    alt={ov.label}
                    draggable={false}
                    className="h-auto w-full pointer-events-none select-none"
                  />
                ) : isVectorSticker && preset ? (
                  preset.shape === "ring" ? (
                    <svg viewBox="0 0 100 100" className="w-full h-auto pointer-events-none" aria-hidden="true">
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        fill="none"
                        stroke={preset.accentColor}
                        strokeWidth="8"
                        strokeDasharray="14 6"
                      />
                    </svg>
                  ) : preset.shape === "arrow" ? (
                    <svg viewBox="0 0 120 60" className="w-full h-auto pointer-events-none" aria-hidden="true">
                      <path
                        d="M8 22 H72 V6 L112 30 L72 54 V38 H8 Z"
                        fill={preset.accentColor}
                        stroke="#111318"
                        strokeWidth="4"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : preset.shape === "star" ? (
                    <svg viewBox="0 0 100 100" className="w-full h-auto pointer-events-none" aria-hidden="true">
                      <path
                        d="M50 6 L60 38 L92 48 L60 58 L50 90 L40 58 L8 48 L40 38 Z"
                        fill={preset.accentColor}
                      />
                      <path
                        d="M82 10 L86 22 L98 26 L86 30 L82 42 L78 30 L66 26 L78 22 Z"
                        fill="#FFFFFF"
                      />
                    </svg>
                  ) : (
                    <div
                      className="flex h-10 w-full items-end justify-center gap-1 rounded-md px-2 pb-1.5"
                      style={{ backgroundColor: preset.bgColor }}
                    >
                      {[0, 1, 2, 3, 4].map((bar) => {
                        const pct = 25 + Math.round(65 * Math.abs(Math.sin(localSec * 6 + bar * 1.1)));
                        return (
                          <span
                            key={bar}
                            className="w-1.5 rounded-t"
                            style={{ height: `${pct}%`, backgroundColor: preset.accentColor }}
                          />
                        );
                      })}
                    </div>
                  )
                ) : (
                  <span className="truncate">{shownText}</span>
                )}

                {isSelected && (
                  <div
                    data-testid={`overlay-resize-${ov.id}`}
                    onPointerDown={(e) => startOverlayDrag(e, ov.id, "scale")}
                    onPointerMove={onDirectPointerMove}
                    onPointerUp={onDirectPointerUp}
                    title="Tarik lebar overlay"
                    className="absolute -right-1.5 -bottom-1.5 h-3 w-3 rounded-sm border border-black bg-amber-300 cursor-ew-resize"
                  />
                )}
              </div>
            );
          })}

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

          {/* 8-Mode Non-Destructive Framing Grid Overlay */}
          {framingGrid !== "off" && (
            <svg
              data-testid="framing-grid-overlay"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              style={{ zIndex: 15 }}
              aria-hidden="true"
            >
              {framingGrid === "thirds" && (
                <g stroke="rgba(255,255,255,0.55)" strokeWidth="0.35">
                  <line x1="33.33" y1="0" x2="33.33" y2="100" />
                  <line x1="66.67" y1="0" x2="66.67" y2="100" />
                  <line x1="0" y1="33.33" x2="100" y2="33.33" />
                  <line x1="0" y1="66.67" x2="100" y2="66.67" />
                </g>
              )}
              {framingGrid === "golden-ratio" && (
                <g stroke="rgba(251,191,36,0.6)" strokeWidth="0.35">
                  <line x1="38.2" y1="0" x2="38.2" y2="100" />
                  <line x1="61.8" y1="0" x2="61.8" y2="100" />
                  <line x1="0" y1="38.2" x2="100" y2="38.2" />
                  <line x1="0" y1="61.8" x2="100" y2="61.8" />
                </g>
              )}
              {framingGrid === "golden-spiral" && (
                <g fill="none" stroke="rgba(251,191,36,0.65)" strokeWidth="0.45">
                  <line x1="61.8" y1="0" x2="61.8" y2="100" strokeWidth="0.25" />
                  <line x1="61.8" y1="61.8" x2="100" y2="61.8" strokeWidth="0.25" />
                  <line x1="76.4" y1="61.8" x2="76.4" y2="100" strokeWidth="0.25" />
                  <path d="M 0 100 Q 0 0 61.8 0 Q 100 0 100 61.8 Q 100 100 76.4 100 Q 61.8 100 61.8 76.4 Q 61.8 61.8 76.4 61.8" />
                </g>
              )}
              {framingGrid === "center-cross" && (
                <g stroke="rgba(45,212,191,0.7)" strokeWidth="0.35">
                  <line x1="50" y1="0" x2="50" y2="100" strokeDasharray="2 2" />
                  <line x1="0" y1="50" x2="100" y2="50" strokeDasharray="2 2" />
                  <circle cx="50" cy="50" r="2.2" fill="none" />
                </g>
              )}
              {framingGrid === "safe-margins" && (
                <g fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="0.35">
                  <rect x="5" y="5" width="90" height="90" strokeDasharray="2 2" />
                  <rect x="10" y="10" width="80" height="80" />
                </g>
              )}
              {framingGrid === "diagonals" && (
                <g stroke="rgba(255,255,255,0.5)" strokeWidth="0.35">
                  <line x1="0" y1="0" x2="100" y2="100" />
                  <line x1="100" y1="0" x2="0" y2="100" />
                </g>
              )}
              {framingGrid === "square-grid" && (
                <g stroke="rgba(255,255,255,0.32)" strokeWidth="0.25">
                  {[12.5, 25, 37.5, 50, 62.5, 75, 87.5].map((v) => (
                    <g key={v}>
                      <line x1={v} y1="0" x2={v} y2="100" />
                      <line x1="0" y1={v} x2="100" y2={v} />
                    </g>
                  ))}
                </g>
              )}
            </svg>
          )}

          {/* Realistic Social Safe Zone Guide (never burned into export) */}
          {safeZoneVisible &&
            (project.settings.aspectRatio === "9:16" || project.settings.aspectRatio === "4:5" ? (
              <div
                data-testid="social-safe-zone-overlay"
                className="pointer-events-none absolute inset-0"
                aria-hidden="true"
              >
                {/* Safe area dashed frame */}
                <div
                  className="absolute inset-x-[12%] top-[12%] bottom-[22%] border border-dashed"
                  style={{ borderColor: "rgba(255, 107, 26, 0.72)" }}
                />
                {/* Top TikTok/Reels tabs mockup */}
                <div className="absolute top-[5%] inset-x-0 flex items-center justify-center gap-3 text-[10px] font-semibold text-white/85 drop-shadow">
                  <span className="opacity-70">Mengikuti</span>
                  <span className="border-b-2 border-white pb-0.5 font-bold">Untuk Anda</span>
                </div>
                {/* Right vertical engagement icons */}
                <div className="absolute right-[3.5%] bottom-[16%] flex flex-col items-center gap-2.5 text-white/90 drop-shadow">
                  <div className="h-6 w-6 rounded-full border border-white/80 bg-zinc-700/70" />
                  <div className="flex flex-col items-center gap-0.5">
                    <Heart className="h-4 w-4 fill-white/85" />
                    <span className="text-[8px] font-semibold">4.4K</span>
                  </div>
                  <div className="flex flex-col items-center gap-0.5">
                    <MessageCircle className="h-4 w-4 fill-white/85" />
                    <span className="text-[8px] font-semibold">64</span>
                  </div>
                  <div className="flex flex-col items-center gap-0.5">
                    <Bookmark className="h-4 w-4 fill-white/85" />
                    <span className="text-[8px] font-semibold">238</span>
                  </div>
                  <div className="flex flex-col items-center gap-0.5">
                    <Share2 className="h-4 w-4" />
                    <span className="text-[7px] font-semibold">Bagi</span>
                  </div>
                </div>
                {/* Bottom creator caption area */}
                <div className="absolute left-[4.5%] right-[20%] bottom-[5%] space-y-0.5 text-left text-white/90 drop-shadow">
                  <p className="text-[10px] font-bold leading-none">@namaakun</p>
                  <p className="text-[9px] leading-snug opacity-85 line-clamp-2">
                    Area caption platform. Hindari teks penting di zona bawah ini.
                  </p>
                  <p className="text-[8px] opacity-75">♪ Suara asli</p>
                </div>
              </div>
            ) : (
              <div
                data-testid="social-safe-zone-overlay"
                className="pointer-events-none absolute inset-0"
                aria-hidden="true"
              >
                <div
                  className="absolute inset-x-[10%] inset-y-[10%] border border-dashed"
                  style={{ borderColor: "var(--accent)" }}
                />
              </div>
            ))}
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

          <select
            data-testid="playback-resolution-select"
            aria-label="Resolusi playback preview"
            title="Resolusi preview saja (tidak memengaruhi kualitas hasil export)"
            value={playbackResolution}
            onChange={(e) => setPlaybackResolution(e.target.value as PlaybackResolution)}
            className="h-7 rounded-md border px-1.5 font-mono text-[10px] font-semibold outline-none"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="auto">Auto</option>
            <option value="full">Full</option>
            <option value="half">1/2</option>
            <option value="quarter">1/4</option>
          </select>

          <div
            className="hidden xl:flex items-center gap-0.5 rounded-md border px-1 h-7"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border)",
            }}
          >
            <button
              type="button"
              aria-label="Perkecil zoom preview"
              onClick={() => setPreviewZoomPct((z) => Math.max(50, z - 25))}
              className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-secondary)" }}
            >
              <Minus className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="preview-zoom-reset"
              title="Reset zoom preview ke 100%"
              onClick={() => setPreviewZoomPct(100)}
              className="min-w-[34px] text-center font-mono text-[10px] font-semibold tabular-nums"
              style={{ color: "var(--text-primary)" }}
            >
              {previewZoomPct}%
            </button>
            <button
              type="button"
              aria-label="Perbesar zoom preview"
              onClick={() => setPreviewZoomPct((z) => Math.min(200, z + 25))}
              className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-secondary)" }}
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <span
            className="hidden lg:inline-block whitespace-nowrap shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
            style={{
              borderColor: "var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            {project.settings.aspectRatio} | HD
          </span>

          <select
            data-testid="framing-grid-select"
            aria-label="Pilih grid panduan frame"
            title="8 Mode Framing Grid (tidak ikut ter-export)"
            value={framingGrid}
            onChange={(e) => setFramingGrid(e.target.value as FramingGridMode)}
            className="hidden sm:inline-block h-7 rounded-md border px-1.5 font-mono text-[10px] font-semibold outline-none"
            style={{
              backgroundColor: framingGrid !== "off" ? "var(--accent-soft)" : "var(--bg-elevated)",
              borderColor: framingGrid !== "off" ? "var(--accent)" : "var(--border)",
              color: framingGrid !== "off" ? "var(--accent)" : "var(--text-primary)",
            }}
          >
            <option value="off">Grid: Off</option>
            <option value="thirds">Rule of 3rds</option>
            <option value="golden-ratio">Golden Ratio</option>
            <option value="golden-spiral">Golden Spiral</option>
            <option value="center-cross">Center Cross</option>
            <option value="safe-margins">Safe Margins</option>
            <option value="diagonals">Diagonals</option>
            <option value="square-grid">Square Grid</option>
          </select>

          <button
            type="button"
            data-testid="safe-zone-toggle-btn"
            onClick={toggleSafeZone}
            title="Tampilkan batas aman sosmed (TikTok / Reels)"
            aria-label="Toggle batas aman sosmed"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              borderColor: safeZoneVisible ? "var(--accent)" : "var(--border)",
              backgroundColor: safeZoneVisible ? "var(--accent-soft)" : "transparent",
              color: safeZoneVisible ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <Grid className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="preview-fullscreen-btn"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar layar penuh" : "Layar penuh preview"}
            aria-label={isFullscreen ? "Keluar layar penuh" : "Layar penuh preview"}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              borderColor: "var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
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
