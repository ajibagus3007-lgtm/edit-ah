import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {
  buildActiveCaptionBeats,
  computeTimelineDurationTicks,
  dbToLinear,
  EditAhProject,
  ExportRequest,
  ExportVerificationResult,
  generateAssFromBeats,
  getDimensionsForAspectRatio,
  getSpectrumPresetById,
  getStickerPresetById,
  GraphicOverlayItem,
  HardwareProbeResult,
  isTrackAudible,
  ticksToSeconds,
  TimelineClip,
  TransformKeyframe,
} from "@editah/core";

export class ExportCancelledError extends Error {
  constructor(message = "Export dibatalkan oleh pengguna.") {
    super(message);
    this.name = "ExportCancelledError";
  }
}

function escapeDrawtext(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/%/g, "\\%")
    .replace(/\r?\n/g, " ");
}

function hexToFfmpegColor(hex: string, alpha = 1): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "").slice(0, 6).padEnd(6, "0");
  return `0x${clean}@${Math.min(1, Math.max(0, alpha)).toFixed(2)}`;
}

function getDefaultBoldFontArg(): string {
  if (process.platform === "win32") {
    return `fontfile='${escapeFfmpegFilterPath("C:/Windows/Fonts/arialbd.ttf")}':`;
  }
  return "";
}

function buildScalarKeyframeExpr(
  keyframes: TransformKeyframe[] | undefined,
  getter: (k: TransformKeyframe) => number,
  baseVal: number,
  tStartSec: number,
  timeVar: "t" | "T" = "t"
): string {
  if (!keyframes || keyframes.length === 0) {
    return baseVal.toFixed(4);
  }
  const sorted = [...keyframes].sort((a, b) => a.offsetTicks - b.offsetTicks);
  const timeOf = (k: TransformKeyframe) => tStartSec + ticksToSeconds(k.offsetTicks);
  if (sorted.length === 1) {
    return getter(sorted[0]).toFixed(4);
  }

  let expr = `${getter(sorted[sorted.length - 1]).toFixed(4)}`;
  for (let i = sorted.length - 2; i >= 0; i--) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const tA = timeOf(a);
    const tB = timeOf(b);
    const dur = Math.max(0.001, tB - tA);
    const vA = getter(a);
    const vB = getter(b);
    const dv = vB - vA;
    const p = `clip((${timeVar}-${tA.toFixed(3)})/${dur.toFixed(3)},0,1)`;
    const eased =
      b.easing === "ease-in"
        ? `pow(${p},3)`
        : b.easing === "ease-out"
          ? `(1-pow(1-${p},3))`
          : b.easing === "ease-in-out"
            ? `(0.5-0.5*cos(PI*${p}))`
            : p;
    const segExpr =
      Math.abs(dv) < 0.0001
        ? `${vA.toFixed(4)}`
        : `(${vA.toFixed(4)}+${dv.toFixed(4)}*${eased})`;
    expr = `if(lt(${timeVar},${tB.toFixed(3)}),${segExpr},${expr})`;
  }
  return `if(lt(${timeVar},${timeOf(sorted[0]).toFixed(3)}),${getter(sorted[0]).toFixed(4)},${expr})`;
}

function buildMotionOffsetExprs(
  clip: TimelineClip,
  tStartSec: number,
  tDurSec: number
): { xOffset: string | null; yOffset: string | null } {
  const m = clip.motion;
  if (!m || m.presetId === "none" || m.intensity <= 0.01) {
    return { xOffset: null, yOffset: null };
  }
  const k = Math.min(1, Math.max(0, m.intensity));
  const dur = Math.max(0.05, tDurSec);
  const p = `clip((t-${tStartSec.toFixed(3)})/${dur.toFixed(3)},0,1)`;
  const ease = `(0.5-0.5*cos(PI*${p}))`;

  switch (m.presetId) {
    case "pan-left":
      return {
        xOffset: `((0.04-0.08*${ease})*${k.toFixed(3)})`,
        yOffset: null,
      };
    case "pan-right":
      return {
        xOffset: `((-0.04+0.08*${ease})*${k.toFixed(3)})`,
        yOffset: null,
      };
    case "slide-up-reveal": {
      const reveal = `clip(${p}*4,0,1)`;
      return {
        xOffset: null,
        yOffset: `(pow(1-${reveal},3)*0.12*${k.toFixed(3)})`,
      };
    }
    default:
      return { xOffset: null, yOffset: null };
  }
}

function buildEffectiveScaleExpr(
  clip: TimelineClip,
  tStartSec: number,
  tDurSec: number,
  beatPulseExpr?: string
): { isAnimated: boolean; expr: string; staticScale: number } {
  const kfs = clip.transform.keyframes;
  const hasScaleKf = Boolean(
    kfs && kfs.length >= 2 && kfs.some((k) => Math.abs(k.scale - kfs[0].scale) >= 0.005)
  );
  const singleKfScale = kfs && kfs.length === 1 ? kfs[0].scale : clip.transform.scale;
  const baseScale = Math.min(3, Math.max(0.25, singleKfScale));

  const m = clip.motion;
  const kVal = m ? Math.min(1, Math.max(0, m.intensity)) : 0;
  const dur = Math.max(0.05, tDurSec);
  const p = `clip((t-${tStartSec.toFixed(3)})/${dur.toFixed(3)},0,1)`;
  const ease = `(0.5-0.5*cos(PI*${p}))`;

  let motionExpr: string | null = null;
  let staticMotionMult = 1;
  if (m && kVal > 0.01) {
    if (m.presetId === "ken-burns-in") {
      motionExpr = `(1+0.14*${kVal.toFixed(3)}*${ease})`;
    } else if (m.presetId === "ken-burns-out") {
      motionExpr = `(1+0.14*${kVal.toFixed(3)}*(1-${ease}))`;
    } else if (m.presetId === "zoom-pulse") {
      motionExpr = `(1+0.10*${kVal.toFixed(3)}*sin(PI*${p}))`;
    } else if (m.presetId === "pan-left" || m.presetId === "pan-right") {
      staticMotionMult = 1 + 0.1 * kVal;
    }
  }

  const beatZoomExpr =
    clip.videoFx?.presetId === "beat-shockwave" &&
    clip.videoFx.intensity > 0.01 &&
    beatPulseExpr
      ? `(1+${(0.06 * Math.min(1, clip.videoFx.intensity)).toFixed(4)}*(${beatPulseExpr}))`
      : null;

  const staticScale = Math.min(3, Math.max(0.25, baseScale * staticMotionMult));
  const isAnimated = hasScaleKf || motionExpr !== null || beatZoomExpr !== null;

  if (!isAnimated) {
    return { isAnimated: false, expr: staticScale.toFixed(4), staticScale };
  }

  const baseExpr = hasScaleKf
    ? `clip(${buildScalarKeyframeExpr(kfs, (k) => k.scale, baseScale, tStartSec, "t")},0.25,3.0)`
    : staticScale.toFixed(4);
  const factors: string[] = [hasScaleKf ? baseExpr : baseScale.toFixed(4)];
  if (!hasScaleKf && motionExpr === null) {
    factors[0] = staticScale.toFixed(4);
  } else {
    if (Math.abs(staticMotionMult - 1) >= 0.0005 && (hasScaleKf || motionExpr !== null)) {
      factors.push(staticMotionMult.toFixed(4));
    }
    if (motionExpr) factors.push(motionExpr);
  }
  if (beatZoomExpr) factors.push(beatZoomExpr);
  const expr = factors.length === 1 ? factors[0] : `(${factors.join("*")})`;

  return { isAnimated: true, expr, staticScale };
}

function buildOverlayAxisExpr(
  clip: TimelineClip,
  axis: "x" | "y",
  tStartSec: number,
  tDurSec: number
): string {
  const dim = axis === "x" ? "W" : "H";
  const self = axis === "x" ? "w" : "h";
  const center = `(${dim}-${self})/2`;
  const baseVal = axis === "x" ? clip.transform.x : clip.transform.y;
  const kfs = clip.transform.keyframes;
  const motion = buildMotionOffsetExprs(clip, tStartSec, tDurSec);
  const mOff = axis === "x" ? motion.xOffset : motion.yOffset;

  const hasKf = Boolean(kfs && kfs.length > 0);
  const valExpr = hasKf
    ? `(${buildScalarKeyframeExpr(kfs, (k) => (axis === "x" ? k.x : k.y) * 0.5, baseVal * 0.5, tStartSec)})`
    : Math.abs(baseVal) >= 0.001
      ? (baseVal * 0.5).toFixed(4)
      : null;

  if (!valExpr && !mOff) return center;
  if (valExpr && mOff) return `${center}+${dim}*(${valExpr}+${mOff})`;
  if (valExpr) return `${center}+${dim}*${valExpr}`;
  return `${center}+${dim}*${mOff}`;
}

function hasAnimatedTransformForRun(clip: TimelineClip): boolean {
  const segDurSec = ticksToSeconds(clip.durationTicks);
  const scaleInfo = buildEffectiveScaleExpr(clip, 0, segDurSec);
  const m = clip.motion;
  const hasMotionOffset = Boolean(
    m &&
      m.intensity > 0.01 &&
      (m.presetId === "pan-left" || m.presetId === "pan-right" || m.presetId === "slide-up-reveal")
  );
  const hasBeatZoom = Boolean(
    clip.videoFx?.presetId === "beat-shockwave" && clip.videoFx.intensity > 0.01
  );
  return (
    Math.abs(clip.transform.x) >= 0.001 ||
    Math.abs(clip.transform.y) >= 0.001 ||
    scaleInfo.isAnimated ||
    hasBeatZoom ||
    Math.abs(scaleInfo.staticScale - 1) >= 0.001 ||
    Boolean(clip.transform.keyframes && clip.transform.keyframes.length > 0) ||
    hasMotionOffset
  );
}

function buildOverlayMotionExprs(
  ov: GraphicOverlayItem,
  startSec: number,
  endSec: number,
  dims: { width: number; height: number }
): { dxExpr: string; dyExpr: string; hasMotion: boolean } {
  const dur = Math.max(0.1, endSec - startSec);
  const animDur = Math.min(dur * 0.45, Math.max(0.15, Math.min(1.5, ov.animDurationSec ?? 0.45)));
  const pIn = `clip((t-${startSec.toFixed(3)})/${animDur.toFixed(3)},0,1)`;
  const easeIn = `(1-pow(1-${pIn},3))`;
  const dxTerms: string[] = [];
  const dyTerms: string[] = [];
  const inMode = ov.inAnimation ?? "none";
  const outMode = ov.outAnimation ?? "none";
  const loopMode = ov.loopAnimation ?? "static";

  if (inMode === "slide-left") dxTerms.push(`(${Math.round(dims.width * 0.35)}*(1-${easeIn}))`);
  else if (inMode === "slide-right") dxTerms.push(`(-${Math.round(dims.width * 0.35)}*(1-${easeIn}))`);
  else if (inMode === "slide-up") dyTerms.push(`(${Math.round(dims.height * 0.25)}*(1-${easeIn}))`);
  else if (inMode === "slide-down") dyTerms.push(`(-${Math.round(dims.height * 0.25)}*(1-${easeIn}))`);
  else if (inMode === "heavy-drop") dyTerms.push(`(-${Math.round(dims.height * 0.35)}*pow(1-${pIn},2))`);

  const pOut = `clip((${endSec.toFixed(3)}-t)/${animDur.toFixed(3)},0,1)`;
  const easeOut = `(1-pow(1-${pOut},3))`;
  if (outMode === "slide-left") dxTerms.push(`(${Math.round(dims.width * 0.35)}*(1-${easeOut}))`);
  else if (outMode === "slide-right") dxTerms.push(`(-${Math.round(dims.width * 0.35)}*(1-${easeOut}))`);
  else if (outMode === "slide-up") dyTerms.push(`(${Math.round(dims.height * 0.25)}*(1-${easeOut}))`);
  else if (outMode === "slide-down") dyTerms.push(`(-${Math.round(dims.height * 0.25)}*(1-${easeOut}))`);
  else if (outMode === "heavy-drop") dyTerms.push(`(-${Math.round(dims.height * 0.35)}*pow(1-${pOut},2))`);

  const localT = `max(0,t-${startSec.toFixed(3)})`;
  if (loopMode === "float") dyTerms.push(`(sin(${localT}*4.4)*${Math.round(dims.height * 0.022)})`);
  else if (loopMode === "wave") {
    dxTerms.push(`(sin(${localT}*6.28)*${Math.round(dims.width * 0.02)})`);
    dyTerms.push(`(cos(${localT}*6.28)*${Math.round(dims.height * 0.012)})`);
  } else if (loopMode === "shake") {
    dxTerms.push(`(sin(${localT}*28)*${Math.round(dims.width * 0.01)})`);
    dyTerms.push(`(cos(${localT}*24)*${Math.round(dims.height * 0.006)})`);
  }

  return {
    dxExpr: dxTerms.length > 0 ? dxTerms.join("+") : "0",
    dyExpr: dyTerms.length > 0 ? dyTerms.join("+") : "0",
    hasMotion: dxTerms.length > 0 || dyTerms.length > 0,
  };
}

function buildOverlayAlphaExpr(
  ov: GraphicOverlayItem,
  startSec: number,
  endSec: number
): string | null {
  const dur = Math.max(0.1, endSec - startSec);
  const animDur = Math.min(dur * 0.45, Math.max(0.15, Math.min(1.5, ov.animDurationSec ?? 0.45)));
  const factors: string[] = [Math.min(1, Math.max(0.05, ov.opacity ?? 1)).toFixed(3)];
  const inMode = ov.inAnimation ?? "none";
  const outMode = ov.outAnimation ?? "none";
  const loopMode = ov.loopAnimation ?? "static";

  if (inMode !== "none" && inMode !== "typewriter" && inMode !== "wipe-linear") {
    factors.push(`clip((t-${startSec.toFixed(3)})/${animDur.toFixed(3)},0,1)`);
  }
  if (outMode !== "none" && outMode !== "typewriter" && outMode !== "wipe-linear") {
    factors.push(`clip((${endSec.toFixed(3)}-t)/${animDur.toFixed(3)},0,1)`);
  }
  if (loopMode === "shimmer") {
    factors.push(`(0.8+0.2*(0.5+0.5*sin((t-${startSec.toFixed(3)})*12.56)))`);
  } else if (loopMode === "flicker") {
    factors.push(`if(gt(sin((t-${startSec.toFixed(3)})*17),-0.65),1,0.45)`);
  }
  if (factors.length === 1) return null;
  return factors.join("*");
}

function buildDrawtextStyleArgs(ov: GraphicOverlayItem, fontPx: number, textColorHex: string): string[] {
  const args: string[] = [
    `fontsize=${fontPx}`,
    `fontcolor=${hexToFfmpegColor(textColorHex, Math.min(1, Math.max(0.05, ov.opacity ?? 1)))}`,
  ];
  const outlineW = Math.round(Math.min(8, Math.max(0, ov.outlineWidth ?? 0)));
  if (outlineW > 0) {
    args.push(`borderw=${outlineW}`);
    args.push(`bordercolor=${hexToFfmpegColor(ov.outlineColor || "#000000", 0.95)}`);
  }
  const shadowB = Math.round(Math.min(24, Math.max(0, ov.shadowBlur ?? 0)));
  if (shadowB > 0) {
    const offset = Math.max(1, Math.min(8, Math.round(shadowB / 3)));
    args.push(`shadowcolor=${hexToFfmpegColor(ov.shadowColor || "#000000", 0.72)}`);
    args.push(`shadowx=${offset}`);
    args.push(`shadowy=${offset}`);
  }
  return args;
}

function emitGraphicOverlayPass(params: {
  overlays: GraphicOverlayItem[] | undefined;
  dims: { width: number; height: number };
  fps: number;
  totalSec: number;
  filterParts: string[];
  currentVideoLabel: string;
  vLayerIdx: number;
  registerStickerInput: (assetId: string) => number | null;
}): { currentVideoLabel: string; vLayerIdx: number; count: number } {
  const { overlays, dims, fps, totalSec, filterParts, registerStickerInput } = params;
  let { currentVideoLabel, vLayerIdx } = params;
  if (!overlays || overlays.length === 0) return { currentVideoLabel, vLayerIdx, count: 0 };

  const fontArg = getDefaultBoldFontArg();
  let count = 0;

  for (const ov of overlays) {
    const startSec = Math.max(0, ticksToSeconds(ov.startTicks));
    const endSec = Math.min(totalSec, startSec + Math.max(0.1, ticksToSeconds(ov.durationTicks)));
    if (endSec <= startSec) continue;
    const ovDur = Math.max(0.1, endSec - startSec);
    const enable = `between(t,${startSec.toFixed(3)},${endSec.toFixed(3)})`;
    const cx = Math.round(dims.width * (0.5 + ov.x * 0.5));
    const cy = Math.round(dims.height * (0.5 + ov.y * 0.5));
    const motion = buildOverlayMotionExprs(ov, startSec, endSec, dims);
    const baseRot = ov.rotationDeg ?? 0;
    const hasRot = Math.abs(baseRot) >= 0.5 || ov.loopAnimation === "swing";
    const rotRadExpr =
      ov.loopAnimation === "swing"
        ? `(${baseRot.toFixed(2)}+6*sin(max(0,t-${startSec.toFixed(3)})*6.91))*PI/180`
        : `(${baseRot.toFixed(2)})*PI/180`;

    // 1. Uploaded image / PNG / WebP / animated GIF sticker
    if (ov.kind === "sticker" && ov.stickerAssetId) {
      const inIdx = registerStickerInput(ov.stickerAssetId);
      if (inIdx === null) continue;
      const targetW = Math.max(24, Math.round(((ov.widthPct / 100) * dims.width) / 2) * 2);
      const chain: string[] = [
        `trim=duration=${ovDur.toFixed(3)}`,
        `setpts=PTS-STARTPTS+${startSec.toFixed(3)}/TB`,
        `fps=${fps}`,
        "format=rgba",
        `scale=${targetW}:-2`,
      ];
      if (hasRot) {
        chain.push(`rotate=a='${rotRadExpr}':c=black@0:ow=iw:oh=ih`);
      }
      if ((ov.opacity ?? 1) < 0.999) {
        chain.push(`colorchannelmixer=aa=${Math.min(1, Math.max(0.05, ov.opacity)).toFixed(3)}`);
      }
      const stkLbl = `vstk${vLayerIdx}`;
      const nextOut = `vovlc${vLayerIdx}`;
      filterParts.push(`[${inIdx}:v]${chain.join(",")}[${stkLbl}]`);
      filterParts.push(
        `[${currentVideoLabel}][${stkLbl}]overlay=x='${cx}-w/2+(${motion.dxExpr})':y='${cy}-h/2+(${motion.dyExpr})':eval=frame:shortest=0:eof_action=pass:enable='${enable}'[${nextOut}]`
      );
      currentVideoLabel = nextOut;
      vLayerIdx += 1;
      count += 1;
      continue;
    }

    // 2. Text, shape, or built-in preset sticker
    const preset = ov.stickerPresetId ? getStickerPresetById(ov.stickerPresetId) : undefined;
    const text = (ov.text || preset?.defaultText || "").trim();
    const textColor = ov.color || preset?.textColor || "#FFFDF9";
    const bgHex =
      ov.bgColor === "transparent"
        ? "transparent"
        : ov.bgColor || preset?.bgColor || "#111318";
    const scaleFactor = dims.width / 1080;
    const fontPx = Math.max(16, Math.round(ov.fontSizePx * scaleFactor));
    const boxW = Math.max(48, Math.round(((ov.widthPct / 100) * dims.width) / 2) * 2);
    const padY = Math.round(fontPx * 0.45);
    const boxH = Math.max(36, Math.round((fontPx + padY * 2) / 2) * 2);
    const boxX = Math.max(0, Math.min(dims.width - boxW, Math.round(cx - boxW / 2)));
    const boxY = Math.max(0, Math.min(dims.height - boxH, Math.round(cy - boxH / 2)));
    const alphaExpr = buildOverlayAlphaExpr(ov, startSec, endSec);
    const dtStyle = buildDrawtextStyleArgs(ov, fontPx, textColor);

    if (!motion.hasMotion && !hasRot) {
      const staticFilters: string[] = [];
      if (bgHex !== "transparent" && (ov.kind === "shape" || ov.kind === "sticker" || ov.bgColor)) {
        const bgAlpha = ov.kind === "shape" || ov.kind === "sticker" ? ov.opacity : ov.opacity * 0.85;
        staticFilters.push(
          `drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=${hexToFfmpegColor(bgHex, bgAlpha)}:t=fill:enable='${enable}'`
        );
      }
      if (text.length > 0) {
        const extraAlpha = alphaExpr ? `:alpha='${alphaExpr}'` : "";
        staticFilters.push(
          `drawtext=${fontArg}text='${escapeDrawtext(text)}':${dtStyle.join(":")}:x=${boxX}+(${boxW}-text_w)/2:y=${boxY}+(${boxH}-text_h)/2${extraAlpha}:enable='${enable}'`
        );
      }
      if (staticFilters.length > 0) {
        const nextOut = `vovlc${vLayerIdx}`;
        filterParts.push(`[${currentVideoLabel}]${staticFilters.join(",")}[${nextOut}]`);
        currentVideoLabel = nextOut;
        vLayerIdx += 1;
        count += 1;
      }
      continue;
    }

    // Animated RGBA card for motion/rotation overlays (100% FFmpeg 9.1 safe)
    const cardBg =
      bgHex === "transparent"
        ? "black@0"
        : hexToFfmpegColor(bgHex, ov.kind === "shape" || ov.kind === "sticker" ? ov.opacity : ov.opacity * 0.85);
    const cardChain: string[] = ["format=rgba"];
    if (text.length > 0) {
      const localAlpha =
        alphaExpr ? `:alpha='${alphaExpr.replace(/\bt\b/g, `(t+${startSec.toFixed(3)})`)}'` : "";
      cardChain.push(
        `drawtext=${fontArg}text='${escapeDrawtext(text)}':${dtStyle.join(":")}:x=(w-text_w)/2:y=(h-text_h)/2${localAlpha}`
      );
    }
    if (hasRot) {
      cardChain.push(`rotate=a='${rotRadExpr.replace(/\bt\b/g, `(t+${startSec.toFixed(3)})`)}':c=black@0:ow=iw:oh=ih`);
    }
    cardChain.push(`setpts=PTS+${startSec.toFixed(3)}/TB`);

    const cardLbl = `vovcard${vLayerIdx}`;
    const nextOut = `vovlc${vLayerIdx}`;
    filterParts.push(
      `color=c=${cardBg}:s=${boxW}x${boxH}:r=${fps}:d=${ovDur.toFixed(3)},${cardChain.join(",")}[${cardLbl}]`
    );
    filterParts.push(
      `[${currentVideoLabel}][${cardLbl}]overlay=x='${cx}-w/2+(${motion.dxExpr})':y='${cy}-h/2+(${motion.dyExpr})':eval=frame:shortest=0:eof_action=pass:enable='${enable}'[${nextOut}]`
    );
    currentVideoLabel = nextOut;
    vLayerIdx += 1;
    count += 1;
  }

  return { currentVideoLabel, vLayerIdx, count };
}
import { checkExportDiskBudget } from "./disk-guard.js";
import {
  buildClipKeyframeVolumeFilter,
  buildMasterGraphicEqFilters,
  buildSidechainDuckFilter,
  buildTrackAudioRackFilters,
  buildTrackPanFilter,
} from "./audio-filtergraph.js";
import { measureAudioLoudness } from "./loudness-analyzer.js";
import { renderPolygonMaskPng } from "./mask-rasterizer.js";
import { probeMediaFile } from "./media-probe.js";
import { renderParticleLoopMov } from "./particle-rasterizer.js";
import {
  buildBeatPulseFfmpegExpr,
  buildClipColorAndFxFilters,
  hasClipCreativeTreatment,
} from "./video-filtergraph.js";
import { detectAudioBeats } from "./waveform.js";

function buildAtempoChain(speed: number): string[] {
  const safe = Math.min(4, Math.max(0.25, speed));
  if (Math.abs(safe - 1) < 0.01) return [];
  const chain: string[] = [];
  let remaining = safe;
  while (remaining > 2.0) {
    chain.push("atempo=2.0");
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    chain.push("atempo=0.5");
    remaining /= 0.5;
  }
  chain.push(`atempo=${remaining.toFixed(3)}`);
  return chain;
}

function buildChannelFilter(mode: TimelineClip["audio"]["channelMode"]): string | null {
  if (mode === "mono-sum") return "pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1";
  if (mode === "fill-left") return "pan=stereo|c0=c0|c1=c0";
  if (mode === "fill-right") return "pan=stereo|c0=c1|c1=c1";
  return null;
}

function escapeFfmpegFilterPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export interface ExportBuildContext {
  project: EditAhProject;
  request: ExportRequest;
  assetPaths: Record<string, string>;
  outputPath: string;
  encoder: HardwareProbeResult["bestEncoder"];
  assSubtitlePath?: string;
  fontsDir?: string;
  lutsDir?: string;
  particleMovPaths?: Record<string, string>;
  clipMaskPaths?: Record<string, string>;
  beatTimesSec?: number[];
}

export function buildFfmpegExportArgs(ctx: ExportBuildContext): {
  args: string[];
  expectedDurationSec: number;
  width: number;
  height: number;
  transitionsAppliedCount: number;
  fxClipsCount: number;
  overlaysRenderedCount: number;
} {
  const { project, request, assetPaths, outputPath, encoder } = ctx;
  const format = request.format ?? "mp4";
  const isAudioOnly = format === "mp3";
  const dims = isAudioOnly
    ? { width: 0, height: 0 }
    : getDimensionsForAspectRatio(project.settings.aspectRatio, request.resolution);
  const fps = request.fps;
  const totalSec = Math.max(0.2, ticksToSeconds(computeTimelineDurationTicks(project)));

  const inputs: string[] = [];
  const assetInputIndex = new Map<string, number>();

  const registerInput = (assetId: string): number | null => {
    if (assetInputIndex.has(assetId)) return assetInputIndex.get(assetId)!;
    const p = assetPaths[assetId];
    if (!p) return null;
    const asset = project.assets[assetId];
    const ext = path.extname(p).toLowerCase();
    if (asset?.kind === "image") {
      if (ext === ".gif") {
        inputs.push("-ignore_loop", "0", "-t", totalSec.toFixed(3), "-i", p);
      } else {
        inputs.push("-loop", "1", "-t", totalSec.toFixed(3), "-i", p);
      }
      const realIdx = inputs.filter((tok) => tok === "-i").length - 1;
      assetInputIndex.set(assetId, realIdx);
      return realIdx;
    }
    const realIdx = inputs.filter((tok) => tok === "-i").length;
    inputs.push("-i", p);
    assetInputIndex.set(assetId, realIdx);
    return realIdx;
  };

  const registerStickerInput = (assetId: string): number | null => {
    const p = assetPaths[assetId];
    if (!p) return null;
    const ext = path.extname(p).toLowerCase();
    if (ext === ".gif") {
      inputs.push("-ignore_loop", "0", "-t", totalSec.toFixed(3), "-i", p);
    } else {
      inputs.push("-loop", "1", "-t", totalSec.toFixed(3), "-i", p);
    }
    return inputs.filter((tok) => tok === "-i").length - 1;
  };

  // Video layers bottom-to-top (main first, overlay on top)
  const videoTracks = project.tracks
    .filter((t) => t.kind === "video" && !t.muted)
    .sort((a, b) => b.order - a.order);

  const audioTracks = project.tracks.filter(
    (t) => t.kind === "audio" && isTrackAudible(project, t)
  );

  const filterParts: string[] = [];
  let currentVideoLabel = "vbase0";
  let vLayerIdx = 0;
  let transitionsAppliedCount = 0;
  let fxClipsCount = 0;
  let overlayPassCount = 0;

  if (!isAudioOnly) {
    const baseCanvasLabel = "vbase0";
    const bgMode = project.settings.canvasBgMode ?? "black";
    const bgHex =
      bgMode === "color" && project.settings.canvasBgColor
        ? hexToFfmpegColor(project.settings.canvasBgColor, 1)
        : "black";
    filterParts.push(
      `color=c=${bgHex}:s=${dims.width}x${dims.height}:r=${fps}:d=${totalSec.toFixed(3)},format=rgba[${baseCanvasLabel}]`
    );
    currentVideoLabel = baseCanvasLabel;

    const emitClipVisualFilters = (
    inIdx: number,
    clip: TimelineClip,
    isImage: boolean,
    localPts: boolean,
    outLabel: string,
    prefix: string
  ): void => {
    const tStart = ticksToSeconds(clip.timelineStartTicks);
    const tDur = ticksToSeconds(clip.durationTicks);
    const srcIn = ticksToSeconds(clip.sourceInTicks);
    const srcOut = ticksToSeconds(clip.sourceOutTicks);
    const localStart = localPts ? 0 : tStart;

    const preChain: string[] = [];
    if (isImage) {
      preChain.push(
        `trim=duration=${tDur.toFixed(3)}`,
        localPts ? "setpts=PTS-STARTPTS" : `setpts=PTS-STARTPTS+${tStart.toFixed(3)}/TB`
      );
    } else {
      preChain.push(
        `trim=start=${srcIn.toFixed(3)}:end=${srcOut.toFixed(3)}`,
        localPts
          ? `setpts=(PTS-STARTPTS)/${clip.speed.toFixed(3)}`
          : `setpts=(PTS-STARTPTS)/${clip.speed.toFixed(3)}+${tStart.toFixed(3)}/TB`
      );
    }
    preChain.push(`fps=${fps}`);

    // Verified FFmpeg 9.1 order: fitMode -> flip -> color/fx/chromaKey -> rgba -> [polygonMask alphamerge] -> rotate -> opacity(T) -> scale(eval=frame)
    const preMaskChain: string[] = [];
    if (clip.transform.flipH) preMaskChain.push("hflip");
    if (clip.transform.flipV) preMaskChain.push("vflip");

    const beatCtx = {
      beatTimesSec: ctx.beatTimesSec ?? (project.settings.beatTicks ?? []).map(ticksToSeconds),
      clipStartSec: tStart,
      clipEndSec: tStart + tDur,
      timeOffsetSec: localPts ? tStart : 0,
    };
    const beatPulseExpr =
      clip.videoFx?.presetId === "beat-shockwave" && clip.videoFx.intensity > 0.01
        ? buildBeatPulseFfmpegExpr(
            beatCtx.beatTimesSec,
            beatCtx.clipStartSec,
            beatCtx.clipEndSec,
            beatCtx.timeOffsetSec
          )
        : undefined;

    preMaskChain.push(...buildClipColorAndFxFilters(clip, ctx.lutsDir, beatCtx));
    preMaskChain.push("format=rgba");

    const afterMaskChain: string[] = [];
    const kfs = clip.transform.keyframes;
    const hasRotKf = Boolean(
      kfs && kfs.length >= 2 && kfs.some((k) => Math.abs(k.rotation - kfs[0].rotation) >= 0.1)
    );
    const staticRot = kfs && kfs.length === 1 ? kfs[0].rotation : clip.transform.rotation;
    const hasStaticRot = Math.abs(staticRot) >= 0.05;
    if (hasRotKf || hasStaticRot) {
      const degExpr = hasRotKf
        ? buildScalarKeyframeExpr(kfs, (k) => k.rotation, clip.transform.rotation, localStart, "t")
        : staticRot.toFixed(2);
      afterMaskChain.push(`rotate=a='(${degExpr})*PI/180':c=black@0:ow=iw:oh=ih`);
    }

    const hasOpacityKf = Boolean(
      kfs && kfs.length >= 2 && kfs.some((k) => Math.abs(k.opacity - kfs[0].opacity) >= 0.01)
    );
    const staticOpacity = kfs && kfs.length === 1 ? kfs[0].opacity : clip.transform.opacity;
    if (hasOpacityKf) {
      // geq requires uppercase 'T' for timestamp and constant frame dimensions (runs before dynamic scale)
      const opExprT = buildScalarKeyframeExpr(kfs, (k) => k.opacity, clip.transform.opacity, localStart, "T");
      afterMaskChain.push(`geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*clip(${opExprT},0,1)'`);
    } else if (staticOpacity < 0.999) {
      afterMaskChain.push(`colorchannelmixer=aa=${staticOpacity.toFixed(3)}`);
    }

    const scaleInfo = buildEffectiveScaleExpr(clip, localStart, tDur, beatPulseExpr);
    if (scaleInfo.isAnimated) {
      afterMaskChain.push(
        `scale=w='max(16,trunc(iw*(${scaleInfo.expr})/2)*2)':h='max(16,trunc(ih*(${scaleInfo.expr})/2)*2)':eval=frame`
      );
    } else if (Math.abs(scaleInfo.staticScale - 1) >= 0.001) {
      const sw = Math.max(16, Math.round((dims.width * scaleInfo.staticScale) / 2) * 2);
      const sh = Math.max(16, Math.round((dims.height * scaleInfo.staticScale) / 2) * 2);
      afterMaskChain.push(`scale=${sw}:${sh}`);
    }

    const maskPath =
      clip.polygonMask?.enabled && clip.polygonMask.points.length >= 3
        ? ctx.clipMaskPaths?.[clip.id]
        : undefined;

    const finalizeWithOptionalMask = (srcPipe: string): void => {
      if (!maskPath) {
        const all = afterMaskChain.length > 0 ? `${preMaskChain.join(",")},${afterMaskChain.join(",")}` : preMaskChain.join(",");
        filterParts.push(`${srcPipe}${all}[${outLabel}]`);
        return;
      }
      const maskInIdx = inputs.filter((tok) => tok === "-i").length;
      inputs.push("-loop", "1", "-t", totalSec.toFixed(3), "-i", maskPath);
      const rgbaLbl = `${prefix}mrgba`;
      const maskLbl = `${prefix}mask`;
      filterParts.push(`${srcPipe}${preMaskChain.join(",")}[${rgbaLbl}]`);
      filterParts.push(
        `[${maskInIdx}:v]fps=${fps},scale=${dims.width}:${dims.height},format=gray[${maskLbl}]`
      );
      const tail = afterMaskChain.length > 0 ? `,${afterMaskChain.join(",")}` : "";
      filterParts.push(`[${rgbaLbl}][${maskLbl}]alphamerge${tail}[${outLabel}]`);
    };

    const rawFitMode = clip.transform.fitMode ?? "contain";
    const fitMode =
      rawFitMode === "contain" && project.settings.canvasBgMode === "blur"
        ? "blur-bg"
        : rawFitMode;
    if (fitMode === "blur-bg") {
      const bgRaw = `${prefix}bg`;
      const fgRaw = `${prefix}fg`;
      const bgBlur = `${prefix}bgb`;
      const fgFit = `${prefix}fgf`;
      filterParts.push(`[${inIdx}:v]${preChain.join(",")},split[${bgRaw}][${fgRaw}]`);
      filterParts.push(
        `[${bgRaw}]scale=${dims.width}:${dims.height}:force_original_aspect_ratio=increase,crop=${dims.width}:${dims.height},gblur=sigma=18,setsar=1[${bgBlur}]`
      );
      filterParts.push(
        `[${fgRaw}]scale=${dims.width}:${dims.height}:force_original_aspect_ratio=decrease,setsar=1[${fgFit}]`
      );
      finalizeWithOptionalMask(`[${bgBlur}][${fgFit}]overlay=(W-w)/2:(H-h)/2,setsar=1,`);
      return;
    }

    const fitFilters =
      fitMode === "cover"
        ? [
            `scale=${dims.width}:${dims.height}:force_original_aspect_ratio=increase`,
            `crop=${dims.width}:${dims.height}`,
            "setsar=1",
          ]
        : [
            `scale=${dims.width}:${dims.height}:force_original_aspect_ratio=decrease`,
            `pad=${dims.width}:${dims.height}:(ow-iw)/2:(oh-ih)/2:color=black@0`,
            "setsar=1",
          ];

    finalizeWithOptionalMask(`[${inIdx}:v]${[...preChain, ...fitFilters].join(",")},`);
  };

  for (const track of videoTracks) {
    const sortedClips = [...track.clips].sort(
      (a, b) => a.timelineStartTicks - b.timelineStartTicks
    );

    // Group contiguous clips into zero-drift tpad+xfade runs when transitions exist on V1 Utama
    const runs: TimelineClip[][] = [];
    for (const clip of sortedClips) {
      if (hasClipCreativeTreatment(clip)) fxClipsCount += 1;
      const prevRun = runs[runs.length - 1];
      const prevClip = prevRun?.[prevRun.length - 1];
      const isContiguous =
        track.role === "main" &&
        prevClip &&
        Math.abs(clip.timelineStartTicks - (prevClip.timelineStartTicks + prevClip.durationTicks)) <= 4000;
      const hasTrans = Boolean(clip.transitionIn && clip.transitionIn.type !== "none");

      if (prevRun && isContiguous && hasTrans) {
        prevRun.push(clip);
      } else {
        runs.push([clip]);
      }
    }

    for (const run of runs) {
      if (run.length === 1) {
        const clip = run[0];
        const inIdx = registerInput(clip.assetId);
        const asset = project.assets[clip.assetId];
        if (inIdx === null || !asset) continue;

        const tStart = ticksToSeconds(clip.timelineStartTicks);
        const tDur = ticksToSeconds(clip.durationTicks);
        const tEnd = tStart + tDur;
        const segLabel = `vseg${vLayerIdx}`;
        const nextOutLabel = `vcomp${vLayerIdx}`;

        const xExpr = buildOverlayAxisExpr(clip, "x", tStart, tDur);
        const yExpr = buildOverlayAxisExpr(clip, "y", tStart, tDur);
        emitClipVisualFilters(inIdx, clip, asset.kind === "image", false, segLabel, `vp${vLayerIdx}`);
        filterParts.push(
          `[${currentVideoLabel}][${segLabel}]overlay=x='${xExpr}':y='${yExpr}':eval=frame:shortest=0:eof_action=pass:enable='between(t,${tStart.toFixed(3)},${tEnd.toFixed(3)})'[${nextOutLabel}]`
        );
        currentVideoLabel = nextOutLabel;
        vLayerIdx += 1;
        continue;
      }

      // Multi-clip xfade run with tpad tail hold -> exact zero-drift timeline duration!
      const runStartSec = ticksToSeconds(run[0].timelineStartTicks);
      let accLabel = "";
      let accDurSec = 0;

      for (let i = 0; i < run.length; i++) {
        const clip = run[i];
        const inIdx = registerInput(clip.assetId);
        const asset = project.assets[clip.assetId];
        if (inIdx === null || !asset) continue;

        const rawSegLabel = `vrunseg${vLayerIdx}`;
        const segDurSec = ticksToSeconds(clip.durationTicks);
        emitClipVisualFilters(inIdx, clip, asset.kind === "image", true, rawSegLabel, `vrp${vLayerIdx}`);
        vLayerIdx += 1;

        let segLabel = rawSegLabel;
        if (hasAnimatedTransformForRun(clip)) {
          const canvasLbl = `vrunbg${vLayerIdx}`;
          const posLbl = `vrunpos${vLayerIdx}`;
          const lx = buildOverlayAxisExpr(clip, "x", 0, segDurSec);
          const ly = buildOverlayAxisExpr(clip, "y", 0, segDurSec);
          filterParts.push(
            `color=c=black@0:s=${dims.width}x${dims.height}:r=${fps}:d=${segDurSec.toFixed(3)},format=rgba[${canvasLbl}]`
          );
          filterParts.push(
            `[${canvasLbl}][${rawSegLabel}]overlay=x='${lx}':y='${ly}':eval=frame:shortest=0:eof_action=pass[${posLbl}]`
          );
          segLabel = posLbl;
          vLayerIdx += 1;
        }

        if (!accLabel) {
          accLabel = segLabel;
          accDurSec = segDurSec;
        } else {
          const prevDurSec = ticksToSeconds(run[i - 1].durationTicks);
          const reqDur = clip.transitionIn?.durationSec ?? 0.35;
          const xfadeDur = Math.max(
            0.12,
            Math.min(reqDur, prevDurSec * 0.45, segDurSec * 0.45)
          );
          const padLabel = `vpad${vLayerIdx}`;
          const joinLabel = `vxf${vLayerIdx}`;
          filterParts.push(
            `[${accLabel}]tpad=stop_mode=clone:stop_duration=${xfadeDur.toFixed(3)}[${padLabel}]`
          );
          filterParts.push(
            `[${padLabel}][${segLabel}]xfade=transition=${clip.transitionIn!.type}:duration=${xfadeDur.toFixed(3)}:offset=${accDurSec.toFixed(3)}[${joinLabel}]`
          );
          accLabel = joinLabel;
          accDurSec += segDurSec;
          transitionsAppliedCount += 1;
          vLayerIdx += 1;
        }
      }

      if (accLabel) {
        const shiftedLabel = `vshift${vLayerIdx}`;
        const nextOutLabel = `vcomp${vLayerIdx}`;
        filterParts.push(`[${accLabel}]setpts=PTS+${runStartSec.toFixed(3)}/TB[${shiftedLabel}]`);
        filterParts.push(
          `[${currentVideoLabel}][${shiftedLabel}]overlay=shortest=0:eof_action=pass:enable='between(t,${runStartSec.toFixed(3)},${(runStartSec + accDurSec).toFixed(3)})'[${nextOutLabel}]`
        );
        currentVideoLabel = nextOutLabel;
        vLayerIdx += 1;
      }
    }
  }

    // Render Text / Shape / Sticker overlays above video layers and below Spectrum/Particles/Captions
    const overlayPass = emitGraphicOverlayPass({
      overlays: project.overlays,
      dims,
      fps,
      totalSec,
      filterParts,
      currentVideoLabel,
      vLayerIdx,
      registerStickerInput,
    });
    currentVideoLabel = overlayPass.currentVideoLabel;
    vLayerIdx = overlayPass.vLayerIdx;
    overlayPassCount = overlayPass.count;
  }

  // Pro Audio Submix Graph: per-track DSP rack, rubber-band keyframes, sidechain Auto-Ducking, LUFS + limiter
  const dialogueBuses: string[] = [];
  const musicBuses: string[] = [];
  const otherBuses: string[] = [];
  let aIdx = 0;
  let busIdx = 0;

  for (const track of audioTracks) {
    const trackGain = dbToLinear(track.volumeDb);
    if (trackGain <= 0.0001) continue;

    const trackClipLabels: string[] = [];
    for (const clip of track.clips) {
      if (clip.audio.muted) continue;
      const asset = project.assets[clip.assetId];
      if (!asset || !asset.hasAudio) continue;
      const inIdx = registerInput(clip.assetId);
      if (inIdx === null) continue;

      const tStart = ticksToSeconds(clip.timelineStartTicks);
      const tDur = ticksToSeconds(clip.durationTicks);
      const srcIn = ticksToSeconds(clip.sourceInTicks);
      const srcOut = ticksToSeconds(clip.sourceOutTicks);

      const aChain: string[] = [
        `atrim=start=${srcIn.toFixed(3)}:end=${srcOut.toFixed(3)}`,
        `asetpts=PTS-STARTPTS`,
        ...buildAtempoChain(clip.speed),
        `aformat=sample_rates=48000:channel_layouts=stereo`,
      ];

      const chFilter = buildChannelFilter(clip.audio.channelMode);
      if (chFilter) aChain.push(chFilter);

      aChain.push(buildClipKeyframeVolumeFilter(clip));

      const fadeInSec = Math.max(
        clip.audio.fadeInMs / 1000,
        clip.audio.autoDeClickMs / 1000
      );
      const fadeOutSec = Math.max(
        clip.audio.fadeOutMs / 1000,
        clip.audio.autoDeClickMs / 1000
      );
      if (fadeInSec > 0.001) {
        aChain.push(`afade=t=in:st=0:d=${Math.min(fadeInSec, tDur / 2).toFixed(3)}`);
      }
      if (fadeOutSec > 0.001) {
        const safeOut = Math.min(fadeOutSec, tDur / 2);
        const stOut = Math.max(0, tDur - safeOut);
        aChain.push(`afade=t=out:st=${stOut.toFixed(3)}:d=${safeOut.toFixed(3)}`);
      }

      const delayMs = Math.round(tStart * 1000);
      if (delayMs > 0) {
        aChain.push(`adelay=${delayMs}|${delayMs}`);
      }

      const lbl = `aseg${aIdx}`;
      filterParts.push(`[${inIdx}:a]${aChain.join(",")}[${lbl}]`);
      trackClipLabels.push(`[${lbl}]`);
      aIdx += 1;
    }

    if (trackClipLabels.length === 0) continue;

    const rawBus = `traw${busIdx}`;
    if (trackClipLabels.length === 1) {
      filterParts.push(`${trackClipLabels[0]}anull[${rawBus}]`);
    } else {
      filterParts.push(
        `${trackClipLabels.join("")}amix=inputs=${trackClipLabels.length}:duration=longest:dropout_transition=0:normalize=0[${rawBus}]`
      );
    }

    const rackChain: string[] = [
      `apad=whole_dur=${totalSec.toFixed(3)}`,
      `atrim=0:${totalSec.toFixed(3)}`,
      `aformat=sample_rates=48000:channel_layouts=stereo`,
      `volume=${trackGain.toFixed(4)}`,
    ];
    const panFilter = buildTrackPanFilter(track.pan);
    if (panFilter) rackChain.push(panFilter);
    rackChain.push(...buildTrackAudioRackFilters(track.audioRack));

    const finalBus = `tbus${busIdx}`;
    filterParts.push(`[${rawBus}]${rackChain.join(",")}[${finalBus}]`);

    if (track.role === "dialogue") dialogueBuses.push(`[${finalBus}]`);
    else if (track.role === "music") musicBuses.push(`[${finalBus}]`);
    else otherBuses.push(`[${finalBus}]`);
    busIdx += 1;
  }

  let hasAudioOutput = false;
  const allBusCount = dialogueBuses.length + musicBuses.length + otherBuses.length;
  if (allBusCount > 0) {
    hasAudioOutput = true;
    const masterInputs: string[] = [];

    if (
      project.settings.autoDucking?.enabled &&
      dialogueBuses.length > 0 &&
      musicBuses.length > 0
    ) {
      if (dialogueBuses.length === 1) {
        filterParts.push(`${dialogueBuses[0]}asplit=2[dlg_main][dlg_sc]`);
      } else {
        filterParts.push(
          `${dialogueBuses.join("")}amix=inputs=${dialogueBuses.length}:duration=longest:dropout_transition=0:normalize=0,asplit=2[dlg_main][dlg_sc]`
        );
      }

      if (musicBuses.length === 1) {
        filterParts.push(`${musicBuses[0]}anull[mus_raw]`);
      } else {
        filterParts.push(
          `${musicBuses.join("")}amix=inputs=${musicBuses.length}:duration=longest:dropout_transition=0:normalize=0[mus_raw]`
        );
      }

      filterParts.push(
        `[mus_raw][dlg_sc]${buildSidechainDuckFilter(project.settings.autoDucking)}[mus_ducked]`
      );
      masterInputs.push("[dlg_main]", "[mus_ducked]", ...otherBuses);
    } else {
      masterInputs.push(...dialogueBuses, ...musicBuses, ...otherBuses);
    }

    const amixFilter =
      masterInputs.length === 1
        ? `${masterInputs[0]}anull[amix0]`
        : `${masterInputs.join("")}amix=inputs=${masterInputs.length}:duration=longest:dropout_transition=0:normalize=0[amix0]`;
    filterParts.push(amixFilter);

    const targetLufs = project.settings.targetLoudnessLufs ?? -14;
    const masterEqChain = buildMasterGraphicEqFilters(project.settings.masterEq);
    const masterEqPrefix = masterEqChain.length > 0 ? `${masterEqChain.join(",")},` : "";
    filterParts.push(
      `[amix0]${masterEqPrefix}loudnorm=I=${targetLufs}:TP=-1.0:LRA=11:dual_mono=true,aresample=48000,alimiter=limit=0.891:level=disabled,atrim=0:${totalSec.toFixed(3)}[aout]`
    );
  }

  let finalAudioLabel = "[aout]";
  if (!isAudioOnly) {
    // Audio Spectrum Pass (splits [aout] when audio-reactive visualizers are present)
    const activeSpecs = (project.spectrumLayers ?? []).filter((s) => {
      const st = Math.max(0, ticksToSeconds(s.startTicks));
      const en = Math.min(totalSec, st + Math.max(0.1, ticksToSeconds(s.durationTicks)));
      return en > st;
    });

    if (hasAudioOutput && activeSpecs.length > 0) {
      const specBranches = activeSpecs.map((_, idx) => `[aspec${idx}]`);
      finalAudioLabel = "[aout_final]";
      filterParts.push(`[aout]asplit=${1 + activeSpecs.length}${finalAudioLabel}${specBranches.join("")}`);

      for (let i = 0; i < activeSpecs.length; i++) {
        const spec = activeSpecs[i];
        const preset = getSpectrumPresetById(spec.presetId);
        const startSec = Math.max(0, ticksToSeconds(spec.startTicks));
        const endSec = Math.min(totalSec, startSec + Math.max(0.1, ticksToSeconds(spec.durationTicks)));
        const sw = Math.max(64, Math.round(((spec.widthPct / 100) * dims.width) / 2) * 2);
        const sh = Math.max(48, Math.round(((spec.heightPct / 100) * dims.height) / 2) * 2);
        const cx = Math.round(dims.width * (0.5 + spec.x * 0.5));
        const cy = Math.round(dims.height * (0.5 + spec.y * 0.5));
        const hexOnly = (spec.primaryColor || preset?.primaryColor || "#2DD4BF").replace(/[^0-9a-fA-F]/g, "").slice(0, 6).padEnd(6, "0");
        const opArg = (spec.opacity ?? 1) < 0.99 ? `,colorchannelmixer=aa=${Math.min(1, Math.max(0.1, spec.opacity)).toFixed(3)}` : "";

        const mode = preset?.ffmpegMode ?? "showfreqs";
        const visExpr =
          mode === "showwaves"
            ? `${specBranches[i]}showwaves=s=${sw}x${sh}:mode=line:rate=${fps}:colors=0x${hexOnly},colorkey=0x000000:0.12:0.10,format=rgba${opArg}`
            : mode === "avectorscope"
              ? `${specBranches[i]}avectorscope=s=${sw}x${sh}:rate=${fps}:draw=line:zoom=1.3,colorkey=0x000000:0.12:0.10,format=rgba${opArg}`
              : `${specBranches[i]}showfreqs=s=${sw}x${sh}:mode=bar:ascale=log:fscale=log:colors=0x${hexOnly},fps=${fps},colorkey=0x000000:0.12:0.10,format=rgba${opArg}`;

        const spLbl = `vspecl${vLayerIdx}`;
        const nextOut = `vspeco${vLayerIdx}`;
        filterParts.push(`${visExpr}[${spLbl}]`);
        filterParts.push(
          `[${currentVideoLabel}][${spLbl}]overlay=x=${Math.round(cx - sw / 2)}:y=${Math.round(cy - sh / 2)}:shortest=0:eof_action=pass:enable='between(t,${startSec.toFixed(3)},${endSec.toFixed(3)})'[${nextOut}]`
        );
        currentVideoLabel = nextOut;
        vLayerIdx += 1;

        if (spec.centerLogoAssetId && assetPaths[spec.centerLogoAssetId]) {
          const logoIdx = registerStickerInput(spec.centerLogoAssetId);
          if (logoIdx !== null) {
            const logoSz = Math.max(24, Math.round((Math.min(sw, sh) * 0.42) / 2) * 2);
            const logoLbl = `vslogo${vLayerIdx}`;
            const logoOut = `vslogoo${vLayerIdx}`;
            filterParts.push(
              `[${logoIdx}:v]fps=${fps},format=rgba,scale=${logoSz}:-2[${logoLbl}]`
            );
            filterParts.push(
              `[${currentVideoLabel}][${logoLbl}]overlay=x=${cx}-w/2:y=${cy}-h/2:shortest=0:eof_action=pass:enable='between(t,${startSec.toFixed(3)},${endSec.toFixed(3)})'[${logoOut}]`
            );
            currentVideoLabel = logoOut;
            vLayerIdx += 1;
          }
        }
      }
    }

    // Seamless-loop Alpha Particle Overlay Pass
    if (ctx.particleMovPaths && (project.particleLayers?.length ?? 0) > 0) {
      for (const ptcl of project.particleLayers ?? []) {
        const movPath = ctx.particleMovPaths[ptcl.id];
        if (!movPath) continue;
        const startSec = Math.max(0, ticksToSeconds(ptcl.startTicks));
        const endSec = Math.min(totalSec, startSec + Math.max(0.1, ticksToSeconds(ptcl.durationTicks)));
        if (endSec <= startSec) continue;

        const inIdx = inputs.filter((tok) => tok === "-i").length;
        inputs.push("-stream_loop", "-1", "-t", totalSec.toFixed(3), "-i", movPath);
        const ptLbl = `vptcl${vLayerIdx}`;
        const nextOut = `vptclo${vLayerIdx}`;
        filterParts.push(
          `[${inIdx}:v]fps=${fps},scale=${dims.width}:${dims.height}:flags=bilinear,format=rgba[${ptLbl}]`
        );
        filterParts.push(
          `[${currentVideoLabel}][${ptLbl}]overlay=0:0:shortest=0:eof_action=pass:enable='between(t,${startSec.toFixed(3)},${endSec.toFixed(3)})'[${nextOut}]`
        );
        currentVideoLabel = nextOut;
        vLayerIdx += 1;
      }
    }

    const finalPixFmt =
      format === "webm"
        ? "yuv420p"
        : encoder === "h264_qsv" || encoder === "h264_mf"
          ? "nv12"
          : "yuv420p";
    if (ctx.assSubtitlePath) {
      const escapedAss = escapeFfmpegFilterPath(ctx.assSubtitlePath);
      const fontsArg = ctx.fontsDir
        ? `:fontsdir='${escapeFfmpegFilterPath(ctx.fontsDir)}'`
        : "";
      filterParts.push(
        `[${currentVideoLabel}]ass='${escapedAss}'${fontsArg},format=${finalPixFmt}[vout]`
      );
    } else {
      filterParts.push(`[${currentVideoLabel}]format=${finalPixFmt}[vout]`);
    }
  }

  if (isAudioOnly) {
    if (!hasAudioOutput) {
      throw new Error("Timeline tidak memiliki audio untuk diekspor ke MP3.");
    }
    const mp3Args: string[] = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-progress",
      "pipe:1",
      "-nostats",
      ...inputs,
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      "[aout]",
      "-vn",
      "-t",
      totalSec.toFixed(3),
      "-c:a",
      "libmp3lame",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-b:a",
      "192k",
      outputPath,
    ];
    return {
      args: mp3Args,
      expectedDurationSec: Number(totalSec.toFixed(2)),
      width: 0,
      height: 0,
      transitionsAppliedCount: 0,
      fxClipsCount: 0,
      overlaysRenderedCount: 0,
    };
  }

  const hwBitrate =
    request.resolution === "4k"
      ? "14000k"
      : request.resolution === "1440p"
        ? "9000k"
        : "4500k";

  const encArgs =
    format === "webm"
      ? [
          "-c:v",
          "libvpx-vp9",
          "-crf",
          "32",
          "-b:v",
          "0",
          "-deadline",
          "realtime",
          "-cpu-used",
          "4",
          "-row-mt",
          "1",
          "-g",
          String(fps * 2),
        ]
      : encoder === "h264_qsv"
        ? ["-c:v", "h264_qsv", "-global_quality", "23", "-g", String(fps * 2)]
        : encoder === "h264_nvenc"
          ? ["-c:v", "h264_nvenc", "-cq", "23", "-preset", "p4", "-g", String(fps * 2)]
          : encoder === "h264_amf"
            ? ["-c:v", "h264_amf", "-b:v", hwBitrate, "-g", String(fps * 2)]
            : encoder === "h264_mf"
              ? ["-c:v", "h264_mf", "-b:v", hwBitrate, "-g", String(fps * 2)]
              : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-g", String(fps * 2)];

  const audioArgs = hasAudioOutput
    ? format === "webm"
      ? ["-c:a", "libopus", "-ar", "48000", "-ac", "2", "-b:a", "128k"]
      : ["-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k"]
    : [];

  const args: string[] = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-progress",
    "pipe:1",
    "-nostats",
    ...inputs,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[vout]",
    ...(hasAudioOutput ? ["-map", finalAudioLabel] : ["-an"]),
    "-t",
    totalSec.toFixed(3),
    ...encArgs,
    ...audioArgs,
    ...(format === "mp4" ? ["-movflags", "+faststart"] : []),
    outputPath,
  ];

  return {
    args,
    expectedDurationSec: Number(totalSec.toFixed(2)),
    width: dims.width,
    height: dims.height,
    transitionsAppliedCount,
    fxClipsCount,
    overlaysRenderedCount: overlayPassCount,
  };
}

export async function exportProjectToMp4(params: {
  project: EditAhProject;
  request: ExportRequest;
  assetPaths: Record<string, string>;
  outputPath: string;
  encoder: HardwareProbeResult["bestEncoder"];
  fontsDir?: string;
  lutsDir?: string;
  signal?: AbortSignal;
  onProgress?: (pct: number, message: string) => void;
  onStage?: (stage: "preparing" | "encoding" | "verifying", pct: number, message: string) => void;
}): Promise<ExportVerificationResult> {
  const { project, request, assetPaths, outputPath, encoder, fontsDir, lutsDir, signal, onProgress, onStage } = params;
  const format = request.format ?? "mp4";
  const isAudioOnly = format === "mp3";
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  const report = (stage: "preparing" | "encoding" | "verifying", pct: number, msg: string) => {
    onStage?.(stage, pct, msg);
    onProgress?.(pct, msg);
  };

  if (signal?.aborted) {
    throw new ExportCancelledError();
  }

  const tmpOutputPath = `${outputPath}.tmp.${format}`;
  await fs.rm(tmpOutputPath, { force: true }).catch(() => undefined);

  const totalSec = ticksToSeconds(computeTimelineDurationTicks(project));
  if (totalSec <= 0.1) {
    throw new Error("Timeline kosong. Tambahkan minimal satu klip sebelum export.");
  }

  // Generate temporary ASS subtitle file for libass burn-in when Captions are enabled (video formats only)
  let assSubtitlePath: string | undefined;
  let captionsBurnedCount = 0;
  if (!isAudioOnly && project.captions?.enabled) {
    const beats = buildActiveCaptionBeats(project);
    if (beats.length > 0) {
      const dims = getDimensionsForAspectRatio(project.settings.aspectRatio, request.resolution);
      const assContent = generateAssFromBeats(beats, project.captions, dims.width, dims.height);
      assSubtitlePath = `${outputPath}.captions.ass`;
      await fs.writeFile(assSubtitlePath, assContent, "utf8");
      captionsBurnedCount = beats.length;
    }
  }

  // Rough size estimate based on format & resolution
  const bytesPerSec =
    format === "mp3"
      ? 28_000
      : request.resolution === "4k"
        ? 2_400_000
        : request.resolution === "1440p"
          ? 1_200_000
          : request.resolution === "1080p"
            ? 680_000
            : 360_000;
  const estBytes = Math.round(totalSec * bytesPerSec);
  const diskCheck = await checkExportDiskBudget(path.dirname(outputPath), estBytes);
  if (!diskCheck.ok) {
    if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
    throw new Error(diskCheck.reason ?? "Ruang disk tidak mencukupi untuk export.");
  }

  // Pre-render seamless-loop RGBA particle overlay clips when present
  const particleMovPaths: Record<string, string> = {};
  const tempParticleFiles: string[] = [];
  if (!isAudioOnly && (project.particleLayers?.length ?? 0) > 0) {
    const dims = getDimensionsForAspectRatio(project.settings.aspectRatio, request.resolution);
    report("preparing", 2, "Menyiapkan layer partikel animasi...");
    for (const ptcl of project.particleLayers ?? []) {
      const st = Math.max(0, ticksToSeconds(ptcl.startTicks));
      const en = Math.min(totalSec, st + Math.max(0.1, ticksToSeconds(ptcl.durationTicks)));
      if (en <= st) continue;
      const movPath = `${outputPath}.ptcl-${ptcl.id}.mov`;
      const ok = await renderParticleLoopMov({
        layer: ptcl,
        width: dims.width,
        height: dims.height,
        fps: Math.min(24, request.fps),
        outPath: movPath,
        loopSec: 2.5,
      });
      if (ok) {
        particleMovPaths[ptcl.id] = movPath;
        tempParticleFiles.push(movPath);
      }
    }
  }

  // Pre-render custom polygon mask PNGs when present
  const clipMaskPaths: Record<string, string> = {};
  if (!isAudioOnly) {
    const dims = getDimensionsForAspectRatio(project.settings.aspectRatio, request.resolution);
    for (const track of project.tracks) {
      if (track.kind !== "video" || track.muted) continue;
      for (const clip of track.clips) {
        if (clip.polygonMask?.enabled && clip.polygonMask.points.length >= 3) {
          const maskPath = `${outputPath}.mask-${clip.id}.png`;
          const ok = await renderPolygonMaskPng({
            mask: clip.polygonMask,
            width: dims.width,
            height: dims.height,
            outPath: maskPath,
          });
          if (ok) {
            clipMaskPaths[clip.id] = maskPath;
            tempParticleFiles.push(maskPath);
          }
        }
      }
    }
  }

  // Resolve exact beat timestamps for Beat-Reactive FX (persisted project beats -> else auto-detect from audio)
  let beatTimesSec: number[] = (project.settings.beatTicks ?? []).map(ticksToSeconds);
  const usesBeatFx =
    !isAudioOnly &&
    project.tracks.some(
      (t) =>
        t.kind === "video" &&
        !t.muted &&
        t.clips.some(
          (c) =>
            c.videoFx &&
            (c.videoFx.presetId === "beat-glow" ||
              c.videoFx.presetId === "beat-side-blur" ||
              c.videoFx.presetId === "beat-shockwave") &&
            c.videoFx.intensity > 0.01
        )
    );
  if (usesBeatFx && beatTimesSec.length === 0) {
    const musicTrack = project.tracks.find((t) => t.role === "music" && !t.muted && t.clips.length > 0);
    const dlgTrack = project.tracks.find((t) => t.role === "dialogue" && !t.muted && t.clips.length > 0);
    const audioClip = musicTrack?.clips[0] ?? dlgTrack?.clips[0];
    const audioPath = audioClip ? assetPaths[audioClip.assetId] : undefined;
    if (audioClip && audioPath) {
      report("preparing", 3, "Mendeteksi timestamp beat audio untuk sinkronisasi efek...");
      const detected = await detectAudioBeats(audioPath).catch(() => ({ bpm: null, beatTicks: [] as number[] }));
      const offsetTicks = audioClip.timelineStartTicks - audioClip.sourceInTicks;
      beatTimesSec = detected.beatTicks
        .map((t) => Math.round(t / Math.max(0.25, audioClip.speed) + offsetTicks))
        .filter(
          (t) =>
            t >= audioClip.timelineStartTicks &&
            t <= audioClip.timelineStartTicks + audioClip.durationTicks
        )
        .map(ticksToSeconds);
    }
  }

  const runEncode = async (activeEncoder: HardwareProbeResult["bestEncoder"]) => {
    if (signal?.aborted) {
      throw new ExportCancelledError();
    }
    const built = buildFfmpegExportArgs({
      project,
      request,
      assetPaths,
      outputPath: tmpOutputPath,
      encoder: activeEncoder,
      assSubtitlePath,
      fontsDir,
      lutsDir,
      particleMovPaths,
      clipMaskPaths,
      beatTimesSec,
    });
    const t0 = Date.now();

    await new Promise<void>((resolve, reject) => {
      const proc = spawn("ffmpeg", built.args);
      let stderrBuf = "";
      let aborted = false;

      const onAbort = () => {
        aborted = true;
        try {
          proc.kill("SIGKILL");
        } catch {
          // Process already exited
        }
      };

      if (signal) {
        if (signal.aborted) {
          onAbort();
          reject(new ExportCancelledError());
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }

      proc.stdout.on("data", (chunk: Buffer) => {
        const text = chunk.toString("utf8");
        const match = text.match(/out_time_us=(\d+)/);
        if (match && !aborted) {
          const outSec = Number(match[1]) / 1_000_000;
          const pct = Math.min(92, Math.max(5, Math.round((outSec / built.expectedDurationSec) * 92)));
          report("encoding", pct, `Merender dengan ${activeEncoder} (${pct}%)...`);
        }
      });

      proc.stderr.on("data", (chunk: Buffer) => {
        stderrBuf += chunk.toString("utf8");
      });

      proc.on("error", (err) => {
        if (signal) signal.removeEventListener("abort", onAbort);
        reject(aborted ? new ExportCancelledError() : err);
      });
      proc.on("close", (code) => {
        if (signal) signal.removeEventListener("abort", onAbort);
        if (aborted || signal?.aborted) {
          reject(new ExportCancelledError());
        } else if (code === 0) {
          resolve();
        } else {
          reject(new Error(stderrBuf.trim() || `FFmpeg exited with code ${code}`));
        }
      });
    });

    return { built, elapsedMs: Date.now() - t0 };
  };

  const displayEncoder =
    format === "mp3" ? "libmp3lame" : format === "webm" ? "libvpx-vp9" : encoder;
  report("preparing", 4, `Menyiapkan encoder (${displayEncoder})...`);
  let usedEncoder: string = displayEncoder;
  let encodeOut: Awaited<ReturnType<typeof runEncode>>;

  try {
    encodeOut = await runEncode(encoder);
  } catch (firstErr) {
    if (firstErr instanceof ExportCancelledError || signal?.aborted) {
      await fs.rm(tmpOutputPath, { force: true }).catch(() => undefined);
      if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
      throw new ExportCancelledError();
    }
    if (format === "mp4" && encoder !== "libx264") {
      report("encoding", 10, `Encoder ${encoder} gagal, beralih ke fallback libx264...`);
      usedEncoder = "libx264";
      try {
        encodeOut = await runEncode("libx264");
      } catch (secondErr) {
        await fs.rm(tmpOutputPath, { force: true }).catch(() => undefined);
        if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
        throw secondErr;
      }
    } else {
      await fs.rm(tmpOutputPath, { force: true }).catch(() => undefined);
      if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
      throw firstErr;
    }
  } finally {
    if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
    for (const pf of tempParticleFiles) {
      await fs.rm(pf, { force: true }).catch(() => undefined);
    }
  }

  if (signal?.aborted) {
    await fs.rm(tmpOutputPath, { force: true }).catch(() => undefined);
    throw new ExportCancelledError();
  }

  report("verifying", 95, `Memverifikasi container ${format.toUpperCase()} dan loudness EBU R128...`);
  const probed = await probeMediaFile(tmpOutputPath, "export-verify", path.basename(outputPath));
  const loudness = probed.hasAudio
    ? await measureAudioLoudness(tmpOutputPath)
    : { integratedLufs: null, loudnessRangeLu: null, truePeakDbtp: null };
  const stat = await fs.stat(tmpOutputPath);

  if (signal?.aborted) {
    await fs.rm(tmpOutputPath, { force: true }).catch(() => undefined);
    throw new ExportCancelledError();
  }

  // Atomic publish: final MP4 appears only after validation completes
  await fs.rename(tmpOutputPath, outputPath);

  const actualDurationSec = Number(ticksToSeconds(probed.durationTicks).toFixed(2));
  const durationDeltaSec = Number(
    Math.abs(actualDurationSec - encodeOut.built.expectedDurationSec).toFixed(2)
  );
  const realtimeFactor = Number(
    (actualDurationSec / Math.max(0.05, encodeOut.elapsedMs / 1000)).toFixed(2)
  );

  onProgress?.(100, "Export selesai dan terverifikasi.");

  return {
    fileName: path.basename(outputPath),
    sizeBytes: stat.size,
    durationSec: actualDurationSec,
    expectedDurationSec: encodeOut.built.expectedDurationSec,
    durationDeltaSec,
    width: isAudioOnly ? 0 : (probed.width ?? encodeOut.built.width),
    height: isAudioOnly ? 0 : (probed.height ?? encodeOut.built.height),
    fps: isAudioOnly ? 0 : (probed.fps ?? request.fps),
    videoCodec: isAudioOnly ? "none" : (probed.codec ?? (format === "webm" ? "vp9" : "h264")),
    audioCodec: probed.hasAudio ? (format === "mp3" ? "mp3" : format === "webm" ? "opus" : "aac") : null,
    sampleRate: probed.sampleRate ?? null,
    encoderUsed: usedEncoder,
    exportDurationMs: encodeOut.elapsedMs,
    realtimeFactor,
    avSyncDeltaSec: durationDeltaSec <= 0.15 ? durationDeltaSec : null,
    integratedLufs: loudness.integratedLufs,
    loudnessRangeLu: loudness.loudnessRangeLu,
    truePeakDbtp: loudness.truePeakDbtp,
    targetLoudnessLufs: project.settings.targetLoudnessLufs,
    captionsBurnedCount,
    transitionsAppliedCount: encodeOut.built.transitionsAppliedCount,
    fxClipsCount: encodeOut.built.fxClipsCount,
    overlaysRenderedCount: encodeOut.built.overlaysRenderedCount,
    verified: stat.size > 0 && actualDurationSec > 0 && durationDeltaSec <= 0.5,
  };
}
