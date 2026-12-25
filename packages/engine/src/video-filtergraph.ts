import path from "node:path";
import {
  ColorCurveChannel,
  ColorCurvePoint,
  ColorCurvesConfig,
  SelectiveColorBand,
  SelectiveColorConfig,
  TimelineClip,
} from "@editah/core";

function escapePathForFilter(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

function isCurveChannelModified(pts: ColorCurvePoint[] | undefined): boolean {
  if (!pts || pts.length < 2) return false;
  return pts.some((p) => Math.abs(p.y - p.x) >= 0.008);
}

export function buildCurvesFilter(curves: ColorCurvesConfig | undefined): string | null {
  if (!curves) return null;
  const channels: ColorCurveChannel[] = ["master", "r", "g", "b"];
  const args: string[] = [];
  for (const ch of channels) {
    const pts = curves[ch];
    if (!isCurveChannelModified(pts)) continue;
    const sorted = [...pts].sort((a, b) => a.x - b.x);
    const expr = sorted
      .map((p) => `${Math.min(1, Math.max(0, p.x)).toFixed(3)}/${Math.min(1, Math.max(0, p.y)).toFixed(3)}`)
      .join(" ");
    args.push(`${ch}='${expr}'`);
  }
  return args.length > 0 ? `curves=${args.join(":")}` : null;
}

export function buildSelectiveColorFilter(
  sel: SelectiveColorConfig | undefined
): string | null {
  if (!sel) return null;
  const order: SelectiveColorBand[] = [
    "reds",
    "yellows",
    "greens",
    "cyans",
    "blues",
    "magentas",
    "whites",
    "neutrals",
  ];
  const args: string[] = [];
  for (const band of order) {
    const adj = sel[band];
    if (!adj) continue;
    if (
      Math.abs(adj.c) < 0.01 &&
      Math.abs(adj.m) < 0.01 &&
      Math.abs(adj.y) < 0.01 &&
      Math.abs(adj.k) < 0.01
    ) {
      continue;
    }
    const clamp1 = (v: number) => Math.min(1, Math.max(-1, v)).toFixed(2);
    args.push(`${band}='${clamp1(adj.c)} ${clamp1(adj.m)} ${clamp1(adj.y)} ${clamp1(adj.k)}'`);
  }
  return args.length > 0 ? `selectivecolor=${args.join(":")}` : null;
}

export interface BeatFilterContext {
  beatTimesSec?: number[];
  clipStartSec: number;
  clipEndSec: number;
  timeOffsetSec: number;
}

/**
 * Generates an FFmpeg expression (0..1) that peaks strictly at the detected beat timestamps,
 * mirroring @editah/core `evaluateBeatPulseAtSec`. Capped at 64 beats per clip for filter safety.
 */
export function buildBeatPulseFfmpegExpr(
  beatTimesSec: number[] | undefined,
  clipStartSec: number,
  clipEndSec: number,
  timeOffsetSec: number,
  windowSec = 0.14
): string {
  const safeBeats = (beatTimesSec ?? []).filter(
    (b) => Number.isFinite(b) && b >= clipStartSec - windowSec && b <= clipEndSec + windowSec
  );
  if (safeBeats.length === 0) {
    return "pow(abs(sin(PI*2*t)),4)";
  }
  const maxBeats = 64;
  const sampled =
    safeBeats.length <= maxBeats
      ? safeBeats
      : Array.from(
          { length: maxBeats },
          (_, i) => safeBeats[Math.floor((i * (safeBeats.length - 1)) / (maxBeats - 1))]
        );
  const wStr = Math.max(0.03, windowSec).toFixed(3);
  const terms = sampled.map((b) => {
    const bt = Math.max(0, b - timeOffsetSec).toFixed(3);
    return `pow(max(0,1-abs(t-${bt})/${wStr}),2)`;
  });
  return `clip(${terms.join("+")},0,1)`;
}

/**
 * Translates clip Chroma Key, Color Grading, .cube 3D LUT, and Video FX into verified FFmpeg 9.1 filters.
 */
export function buildClipColorAndFxFilters(
  clip: TimelineClip,
  lutsDir?: string,
  beatCtx?: BeatFilterContext
): string[] {
  const filters: string[] = [];

  if (clip.chromaKey?.enabled) {
    const cleanHex = clip.chromaKey.keyColor.replace(/^#/, "");
    const sim = Math.min(0.5, Math.max(0.01, clip.chromaKey.similarity));
    const blend = Math.min(0.3, Math.max(0, clip.chromaKey.blend));
    filters.push(`chromakey=0x${cleanHex}:${sim.toFixed(2)}:${blend.toFixed(2)}`);
  }

  const color = clip.colorGrade;
  if (color) {
    const needsEq =
      Math.abs(color.brightness) >= 0.005 ||
      Math.abs(color.contrast - 1) >= 0.005 ||
      Math.abs(color.saturation - 1) >= 0.005 ||
      Math.abs(color.gamma - 1) >= 0.005;
    if (needsEq) {
      filters.push(
        `eq=brightness=${color.brightness.toFixed(3)}:contrast=${color.contrast.toFixed(3)}:saturation=${color.saturation.toFixed(3)}:gamma=${color.gamma.toFixed(3)}`
      );
    }

    if (Math.abs(color.temperature) >= 0.02 || Math.abs(color.tint) >= 0.02) {
      const t = color.temperature;
      const ti = color.tint;
      filters.push(
        `colorbalance=rs=${(t * 0.25).toFixed(3)}:gs=${(-ti * 0.18).toFixed(3)}:bs=${(-t * 0.25).toFixed(3)}:rm=${(t * 0.18).toFixed(3)}:bm=${(-t * 0.18).toFixed(3)}`
      );
    }

    const curvesFilter = buildCurvesFilter(color.curves);
    if (curvesFilter) filters.push(curvesFilter);

    const selectiveFilter = buildSelectiveColorFilter(color.selectiveColor);
    if (selectiveFilter) filters.push(selectiveFilter);

    if (color.lutFileName && lutsDir) {
      const lutPath = path.join(lutsDir, path.basename(color.lutFileName));
      filters.push(`lut3d=file='${escapePathForFilter(lutPath)}'`);
    }
  }

  const fx = clip.videoFx;
  if (fx && fx.presetId !== "none" && fx.intensity > 0.01) {
    const k = Math.min(1, Math.max(0, fx.intensity));
    switch (fx.presetId) {
      case "glow":
        filters.push(
          `unsharp=5:5:-0.4`,
          `eq=brightness=${(0.06 * k).toFixed(3)}:contrast=${(1 + 0.12 * k).toFixed(3)}:saturation=${(1 + 0.15 * k).toFixed(3)}`
        );
        break;
      case "film-grain":
        filters.push(`noise=alls=${Math.max(2, Math.round(22 * k))}:allf=t+u`);
        break;
      case "vignette":
        filters.push(`vignette=angle=${(0.35 + 0.55 * k).toFixed(3)}`);
        break;
      case "blur":
        filters.push(`gblur=sigma=${(0.8 + 5.5 * k).toFixed(2)}`);
        break;
      case "sharpen":
        filters.push(`unsharp=5:5:${(0.4 + 1.4 * k).toFixed(2)}`);
        break;
      case "rgb-glitch": {
        const shift = Math.max(2, Math.round(10 * k));
        filters.push(`rgbashift=rh=${shift}:bh=${-shift}`);
        break;
      }
      case "retro-vhs": {
        const shift = Math.max(1, Math.round(4 * k));
        filters.push(
          `colorbalance=rs=${(0.12 * k).toFixed(3)}:bs=${(-0.1 * k).toFixed(3)}`,
          `rgbashift=rh=${shift}:bh=${-shift}`,
          `noise=alls=${Math.max(3, Math.round(14 * k))}:allf=t+u`
        );
        break;
      }
      case "bw-noir":
        filters.push(
          `eq=saturation=${(1 - k).toFixed(3)}:contrast=${(1 + 0.35 * k).toFixed(3)}`,
          `vignette=angle=${(0.45 * k).toFixed(3)}`
        );
        break;
      case "dream-warm":
        filters.push(
          `colorbalance=rs=${(0.16 * k).toFixed(3)}:gs=${(0.05 * k).toFixed(3)}:bs=${(-0.14 * k).toFixed(3)}`,
          `gblur=sigma=${(0.6 + 1.6 * k).toFixed(2)}`
        );
        break;
      case "cyber-cool":
        filters.push(
          `colorbalance=rs=${(-0.12 * k).toFixed(3)}:bs=${(0.18 * k).toFixed(3)}`,
          `eq=saturation=${(1 + 0.4 * k).toFixed(3)}:contrast=${(1 + 0.15 * k).toFixed(3)}`,
          `unsharp=5:5:${(0.5 * k).toFixed(2)}`
        );
        break;
      case "beat-glow": {
        const pulse = buildBeatPulseFfmpegExpr(
          beatCtx?.beatTimesSec,
          beatCtx?.clipStartSec ?? 0,
          beatCtx?.clipEndSec ?? 10,
          beatCtx?.timeOffsetSec ?? 0
        );
        filters.push(
          `hue=b='${(0.18 * k).toFixed(3)}*(${pulse})':s='1+${(0.30 * k).toFixed(3)}*(${pulse})'`,
          `unsharp=5:5:-0.35`
        );
        break;
      }
      case "beat-side-blur": {
        const pulse = buildBeatPulseFfmpegExpr(
          beatCtx?.beatTimesSec,
          beatCtx?.clipStartSec ?? 0,
          beatCtx?.clipEndSec ?? 10,
          beatCtx?.timeOffsetSec ?? 0
        );
        filters.push(
          `gblur=sigma=${(0.4 + 1.4 * k).toFixed(2)}`,
          `vignette=angle='0.35+${(0.65 * k).toFixed(3)}*(${pulse})':eval=frame`
        );
        break;
      }
      case "beat-shockwave": {
        const shift = Math.max(2, Math.round(8 * k));
        const pulse = buildBeatPulseFfmpegExpr(
          beatCtx?.beatTimesSec,
          beatCtx?.clipStartSec ?? 0,
          beatCtx?.clipEndSec ?? 10,
          beatCtx?.timeOffsetSec ?? 0
        );
        filters.push(
          `rgbashift=rh=${shift}:bh=${-shift}`,
          `hue=s='1+${(0.40 * k).toFixed(3)}*(${pulse})':b='${(0.14 * k).toFixed(3)}*(${pulse})'`
        );
        break;
      }
      default:
        break;
    }
  }

  return filters;
}

export function hasClipCreativeTreatment(clip: TimelineClip): boolean {
  const hasFx = Boolean(clip.videoFx && clip.videoFx.presetId !== "none" && clip.videoFx.intensity > 0.01);
  const hasColor = Boolean(
    clip.colorGrade &&
      (clip.colorGrade.lookId !== "natural" ||
        clip.colorGrade.lutFileName ||
        Math.abs(clip.colorGrade.brightness) >= 0.005 ||
        Math.abs(clip.colorGrade.contrast - 1) >= 0.005 ||
        Math.abs(clip.colorGrade.saturation - 1) >= 0.005 ||
        Boolean(buildCurvesFilter(clip.colorGrade.curves)) ||
        Boolean(buildSelectiveColorFilter(clip.colorGrade.selectiveColor)))
  );
  const hasChroma = Boolean(clip.chromaKey?.enabled);
  const hasMask = Boolean(clip.polygonMask?.enabled && clip.polygonMask.points.length >= 3);
  const hasMotion = Boolean(clip.motion && clip.motion.presetId !== "none" && clip.motion.intensity > 0.01);
  return hasFx || hasColor || hasChroma || hasMask || hasMotion;
}

export function computeEffectiveClipScale(clip: TimelineClip): number {
  let scale = clip.transform.scale;
  // Pan presets need subtle overscan so horizontal motion never reveals empty edges.
  // Ken Burns & Zoom Pulse are now animated frame-by-frame via zoompan in exporter.ts.
  if (
    clip.motion &&
    (clip.motion.presetId === "pan-left" || clip.motion.presetId === "pan-right")
  ) {
    scale *= 1 + 0.1 * Math.min(1, Math.max(0, clip.motion.intensity));
  }
  return Math.min(3, Math.max(0.25, scale));
}
