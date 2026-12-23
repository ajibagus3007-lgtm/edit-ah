import path from "node:path";
import { TimelineClip } from "@editah/core";

function escapePathForFilter(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

/**
 * Translates clip Chroma Key, Color Grading, .cube 3D LUT, and Video FX into verified FFmpeg 9.1 filters.
 */
export function buildClipColorAndFxFilters(clip: TimelineClip, lutsDir?: string): string[] {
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
        Math.abs(clip.colorGrade.saturation - 1) >= 0.005)
  );
  const hasChroma = Boolean(clip.chromaKey?.enabled);
  const hasMotion = Boolean(clip.motion && clip.motion.presetId !== "none" && clip.motion.intensity > 0.01);
  return hasFx || hasColor || hasChroma || hasMotion;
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
