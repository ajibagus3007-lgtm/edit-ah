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
  tStartSec: number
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
    const p = `clip((t-${tA.toFixed(3)})/${dur.toFixed(3)},0,1)`;
    const eased = b.easing === "ease-out" ? `(1-pow(1-${p},3))` : p;
    const segExpr =
      Math.abs(dv) < 0.0001
        ? `${vA.toFixed(4)}`
        : `(${vA.toFixed(4)}+${dv.toFixed(4)}*${eased})`;
    expr = `if(lt(t,${tB.toFixed(3)}),${segExpr},${expr})`;
  }
  return `if(lt(t,${timeOf(sorted[0]).toFixed(3)}),${getter(sorted[0]).toFixed(4)},${expr})`;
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

function buildClipZoompanFilter(
  clip: TimelineClip,
  dims: { width: number; height: number },
  fps: number,
  tDurSec: number
): string | null {
  const totalFrames = Math.max(2, Math.round(tDurSec * fps));
  const kfs = clip.transform.keyframes;
  const hasScaleKf = Boolean(
    kfs && kfs.length >= 2 && kfs.some((k) => Math.abs(k.scale - kfs[0].scale) >= 0.01)
  );
  const m = clip.motion;
  const hasZoomMotion = Boolean(
    m &&
      m.intensity > 0.01 &&
      (m.presetId === "ken-burns-in" ||
        m.presetId === "ken-burns-out" ||
        m.presetId === "zoom-pulse")
  );
  if (!hasScaleKf && !hasZoomMotion) return null;

  let zExpr = "1";
  if (hasZoomMotion && m) {
    const k = Math.min(1, Math.max(0, m.intensity)).toFixed(3);
    const p = `clip(on/${totalFrames},0,1)`;
    const ease = `(0.5-0.5*cos(PI*${p}))`;
    if (m.presetId === "ken-burns-in") {
      zExpr = `(1+0.14*${k}*${ease})`;
    } else if (m.presetId === "ken-burns-out") {
      zExpr = `(1+0.14*${k}*(1-${ease}))`;
    } else if (m.presetId === "zoom-pulse") {
      zExpr = `(1+0.10*${k}*sin(PI*${p}))`;
    }
  }
  if (hasScaleKf && kfs) {
    const baseScale = Math.max(0.25, clip.transform.scale);
    const sorted = [...kfs].sort((a, b) => a.offsetTicks - b.offsetTicks);
    const frameOf = (k: TransformKeyframe) => Math.round(ticksToSeconds(k.offsetTicks) * fps);
    let kfZ = (sorted[sorted.length - 1].scale / baseScale).toFixed(4);
    for (let i = sorted.length - 2; i >= 0; i--) {
      const a = sorted[i];
      const b = sorted[i + 1];
      const fA = frameOf(a);
      const fB = frameOf(b);
      const df = Math.max(1, fB - fA);
      const vA = a.scale / baseScale;
      const vB = b.scale / baseScale;
      const dv = vB - vA;
      const pf = `clip((on-${fA})/${df},0,1)`;
      const ef = b.easing === "ease-out" ? `(1-pow(1-${pf},3))` : pf;
      const seg = Math.abs(dv) < 0.001 ? vA.toFixed(4) : `(${vA.toFixed(4)}+${dv.toFixed(4)}*${ef})`;
      kfZ = `if(lt(on,${fB}),${seg},${kfZ})`;
    }
    kfZ = `if(lt(on,${frameOf(sorted[0])}),${(sorted[0].scale / baseScale).toFixed(4)},${kfZ})`;
    zExpr = hasZoomMotion ? `(${zExpr}*${kfZ})` : kfZ;
  }

  return `zoompan=z='max(1,${zExpr})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${dims.width}x${dims.height}:fps=${fps}`;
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
  const m = clip.motion;
  const hasMotionOffset = Boolean(
    m &&
      m.intensity > 0.01 &&
      (m.presetId === "pan-left" || m.presetId === "pan-right" || m.presetId === "slide-up-reveal")
  );
  return (
    Math.abs(clip.transform.x) >= 0.001 ||
    Math.abs(clip.transform.y) >= 0.001 ||
    Boolean(clip.transform.keyframes && clip.transform.keyframes.length > 0) ||
    hasMotionOffset
  );
}

function buildGraphicOverlayFilters(
  overlays: GraphicOverlayItem[] | undefined,
  dims: { width: number; height: number },
  totalSec: number
): { filters: string[]; count: number } {
  if (!overlays || overlays.length === 0) return { filters: [], count: 0 };
  const filters: string[] = [];
  const fontArg = getDefaultBoldFontArg();
  let count = 0;

  for (const ov of overlays) {
    const startSec = Math.max(0, ticksToSeconds(ov.startTicks));
    const endSec = Math.min(totalSec, startSec + Math.max(0.1, ticksToSeconds(ov.durationTicks)));
    if (endSec <= startSec) continue;

    const enable = `between(t,${startSec.toFixed(3)},${endSec.toFixed(3)})`;
    const scaleFactor = dims.width / 1080;
    const fontPx = Math.max(16, Math.round(ov.fontSizePx * scaleFactor));
    const boxW = Math.max(80, Math.round((ov.widthPct / 100) * dims.width));
    const padY = Math.round(fontPx * 0.45);
    const boxH = Math.max(36, fontPx + padY * 2);
    const cx = Math.round(dims.width * (0.5 + ov.x * 0.5));
    const cy = Math.round(dims.height * (0.5 + ov.y * 0.5));
    const boxX = Math.max(0, Math.min(dims.width - boxW, Math.round(cx - boxW / 2)));
    const boxY = Math.max(0, Math.min(dims.height - boxH, Math.round(cy - boxH / 2)));

    if (ov.kind === "shape" || ov.bgColor) {
      const bgAlpha = ov.kind === "shape" ? ov.opacity : ov.opacity * 0.85;
      filters.push(
        `drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=${hexToFfmpegColor(ov.bgColor || "#111318", bgAlpha)}:t=fill:enable='${enable}'`
      );
    }

    const text = ov.text.trim();
    if (text.length > 0) {
      filters.push(
        `drawtext=${fontArg}text='${escapeDrawtext(text)}':fontsize=${fontPx}:fontcolor=${hexToFfmpegColor(ov.color || "#FFFDF9", ov.opacity)}:x=${boxX}+(${boxW}-text_w)/2:y=${boxY}+(${boxH}-text_h)/2:enable='${enable}'`
      );
    }
    count += 1;
  }

  return { filters, count };
}
import { checkExportDiskBudget } from "./disk-guard.js";
import {
  buildClipKeyframeVolumeFilter,
  buildSidechainDuckFilter,
  buildTrackAudioRackFilters,
  buildTrackPanFilter,
} from "./audio-filtergraph.js";
import { measureAudioLoudness } from "./loudness-analyzer.js";
import { probeMediaFile } from "./media-probe.js";
import {
  buildClipColorAndFxFilters,
  computeEffectiveClipScale,
  hasClipCreativeTreatment,
} from "./video-filtergraph.js";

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
  const dims = getDimensionsForAspectRatio(project.settings.aspectRatio, request.resolution);
  const fps = request.fps;
  const totalSec = Math.max(0.2, ticksToSeconds(computeTimelineDurationTicks(project)));

  const inputs: string[] = [];
  const assetInputIndex = new Map<string, number>();

  const registerInput = (assetId: string): number | null => {
    if (assetInputIndex.has(assetId)) return assetInputIndex.get(assetId)!;
    const p = assetPaths[assetId];
    if (!p) return null;
    const asset = project.assets[assetId];
    if (asset?.kind === "image") {
      inputs.push("-loop", "1", "-t", totalSec.toFixed(3), "-i", p);
      const realIdx = inputs.filter((tok) => tok === "-i").length - 1;
      assetInputIndex.set(assetId, realIdx);
      return realIdx;
    }
    const realIdx = inputs.filter((tok) => tok === "-i").length;
    inputs.push("-i", p);
    assetInputIndex.set(assetId, realIdx);
    return realIdx;
  };

  // Video layers bottom-to-top (main first, overlay on top)
  const videoTracks = project.tracks
    .filter((t) => t.kind === "video" && !t.muted)
    .sort((a, b) => b.order - a.order);

  const audioTracks = project.tracks.filter(
    (t) => t.kind === "audio" && isTrackAudible(project, t)
  );

  const filterParts: string[] = [];
  const baseCanvasLabel = "vbase0";
  filterParts.push(
    `color=c=black:s=${dims.width}x${dims.height}:r=${fps}:d=${totalSec.toFixed(3)},format=rgba[${baseCanvasLabel}]`
  );

  let currentVideoLabel = baseCanvasLabel;
  let vLayerIdx = 0;
  let transitionsAppliedCount = 0;
  let fxClipsCount = 0;

  const buildClipVisualChain = (
    clip: TimelineClip,
    isImage: boolean,
    localPts: boolean
  ): string[] => {
    const tStart = ticksToSeconds(clip.timelineStartTicks);
    const tDur = ticksToSeconds(clip.durationTicks);
    const srcIn = ticksToSeconds(clip.sourceInTicks);
    const srcOut = ticksToSeconds(clip.sourceOutTicks);
    const effScale = computeEffectiveClipScale(clip);
    const scaleW = Math.max(2, Math.round((dims.width * effScale) / 2) * 2);
    const scaleH = Math.max(2, Math.round((dims.height * effScale) / 2) * 2);

    const chain: string[] = [];
    if (isImage) {
      chain.push(
        `trim=duration=${tDur.toFixed(3)}`,
        localPts ? "setpts=PTS-STARTPTS" : `setpts=PTS-STARTPTS+${tStart.toFixed(3)}/TB`
      );
    } else {
      chain.push(
        `trim=start=${srcIn.toFixed(3)}:end=${srcOut.toFixed(3)}`,
        localPts
          ? `setpts=(PTS-STARTPTS)/${clip.speed.toFixed(3)}`
          : `setpts=(PTS-STARTPTS)/${clip.speed.toFixed(3)}+${tStart.toFixed(3)}/TB`
      );
    }
    chain.push(
      `fps=${fps}`,
      `scale=${scaleW}:${scaleH}:force_original_aspect_ratio=decrease`
    );
    if (effScale > 1.001) {
      const padW = Math.max(scaleW, dims.width);
      const padH = Math.max(scaleH, dims.height);
      chain.push(
        `pad=${padW}:${padH}:(ow-iw)/2:(oh-ih)/2:color=black@0`,
        `crop=${dims.width}:${dims.height}:(iw-ow)/2:(ih-oh)/2`,
        "setsar=1"
      );
    } else {
      chain.push(
        `pad=${dims.width}:${dims.height}:(ow-iw)/2:(oh-ih)/2:color=black@0`,
        "setsar=1"
      );
    }
    chain.push(...buildClipColorAndFxFilters(clip, ctx.lutsDir));
    const zpFilter = buildClipZoompanFilter(clip, dims, fps, tDur);
    if (zpFilter) {
      chain.push(zpFilter);
      // zoompan resets frame timestamps to 0; restore timeline offset for non-local clips
      if (!localPts && tStart > 0.0001) {
        chain.push(`setpts=PTS+${tStart.toFixed(3)}/TB`);
      }
    }
    chain.push("format=rgba");

    const kfs = clip.transform.keyframes;
    const hasRotKf = Boolean(
      kfs && kfs.length >= 2 && kfs.some((k) => Math.abs(k.rotation - kfs[0].rotation) >= 0.1)
    );
    const hasStaticRot = Math.abs(clip.transform.rotation) >= 0.05;
    if (hasRotKf || hasStaticRot) {
      const rotLocalStart = localPts ? 0 : tStart;
      const degExpr = hasRotKf
        ? buildScalarKeyframeExpr(kfs, (k) => k.rotation, clip.transform.rotation, rotLocalStart)
        : clip.transform.rotation.toFixed(2);
      chain.push(`rotate=a='(${degExpr})*PI/180':c=black@0:ow=iw:oh=ih`);
    }

    const hasOpacityKf = Boolean(
      kfs && kfs.length >= 2 && kfs.some((k) => Math.abs(k.opacity - kfs[0].opacity) >= 0.01)
    );
    if (hasOpacityKf) {
      const opLocalStart = localPts ? 0 : tStart;
      const opExpr = buildScalarKeyframeExpr(kfs, (k) => k.opacity, clip.transform.opacity, opLocalStart);
      chain.push(`geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*clip(${opExpr},0,1)'`);
    } else if (clip.transform.opacity < 0.999) {
      chain.push(`colorchannelmixer=aa=${clip.transform.opacity.toFixed(3)}`);
    }
    return chain;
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
        filterParts.push(
          `[${inIdx}:v]${buildClipVisualChain(clip, asset.kind === "image", false).join(",")}[${segLabel}]`
        );
        filterParts.push(
          `[${currentVideoLabel}][${segLabel}]overlay=x='${xExpr}':y='${yExpr}':shortest=0:eof_action=pass:enable='between(t,${tStart.toFixed(3)},${tEnd.toFixed(3)})'[${nextOutLabel}]`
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
        filterParts.push(
          `[${inIdx}:v]${buildClipVisualChain(clip, asset.kind === "image", true).join(",")}[${rawSegLabel}]`
        );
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
            `[${canvasLbl}][${rawSegLabel}]overlay=x='${lx}':y='${ly}':shortest=0:eof_action=pass[${posLbl}]`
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

  // Render Text / Shape overlays above video layers and below burned-in captions
  const overlayPass = buildGraphicOverlayFilters(project.overlays, dims, totalSec);
  if (overlayPass.filters.length > 0) {
    const ovLabel = `vovl${vLayerIdx}`;
    filterParts.push(`[${currentVideoLabel}]${overlayPass.filters.join(",")}[${ovLabel}]`);
    currentVideoLabel = ovLabel;
    vLayerIdx += 1;
  }

  const finalPixFmt =
    encoder === "h264_qsv" || encoder === "h264_mf" ? "nv12" : "yuv420p";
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
    filterParts.push(
      `[amix0]loudnorm=I=${targetLufs}:TP=-1.0:LRA=11:dual_mono=true,aresample=48000,alimiter=limit=0.891:level=disabled,atrim=0:${totalSec.toFixed(3)}[aout]`
    );
  }

  const encArgs =
    encoder === "h264_qsv"
      ? ["-c:v", "h264_qsv", "-global_quality", "23", "-g", String(fps * 2)]
      : encoder === "h264_nvenc"
        ? ["-c:v", "h264_nvenc", "-cq", "23", "-preset", "p4", "-g", String(fps * 2)]
        : encoder === "h264_amf"
          ? ["-c:v", "h264_amf", "-b:v", "4500k", "-g", String(fps * 2)]
          : encoder === "h264_mf"
            ? ["-c:v", "h264_mf", "-b:v", "4500k", "-g", String(fps * 2)]
            : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-g", String(fps * 2)];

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
    ...(hasAudioOutput ? ["-map", "[aout]"] : ["-an"]),
    "-t",
    totalSec.toFixed(3),
    ...encArgs,
    ...(hasAudioOutput
      ? ["-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k"]
      : []),
    "-movflags",
    "+faststart",
    outputPath,
  ];

  return {
    args,
    expectedDurationSec: Number(totalSec.toFixed(2)),
    width: dims.width,
    height: dims.height,
    transitionsAppliedCount,
    fxClipsCount,
    overlaysRenderedCount: overlayPass.count,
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
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  const report = (stage: "preparing" | "encoding" | "verifying", pct: number, msg: string) => {
    onStage?.(stage, pct, msg);
    onProgress?.(pct, msg);
  };

  if (signal?.aborted) {
    throw new ExportCancelledError();
  }

  const tmpOutputPath = `${outputPath}.tmp.mp4`;
  await fs.rm(tmpOutputPath, { force: true }).catch(() => undefined);

  const totalSec = ticksToSeconds(computeTimelineDurationTicks(project));
  if (totalSec <= 0.1) {
    throw new Error("Timeline kosong. Tambahkan minimal satu klip sebelum export.");
  }

  // Generate temporary ASS subtitle file for libass burn-in when Captions are enabled
  let assSubtitlePath: string | undefined;
  let captionsBurnedCount = 0;
  if (project.captions?.enabled) {
    const beats = buildActiveCaptionBeats(project);
    if (beats.length > 0) {
      const dims = getDimensionsForAspectRatio(project.settings.aspectRatio, request.resolution);
      const assContent = generateAssFromBeats(beats, project.captions, dims.width, dims.height);
      assSubtitlePath = `${outputPath}.captions.ass`;
      await fs.writeFile(assSubtitlePath, assContent, "utf8");
      captionsBurnedCount = beats.length;
    }
  }

  // Rough size estimate: ~0.65 MB/sec for 1080p, ~0.35 MB/sec for 720p
  const estBytes = Math.round(
    totalSec * (request.resolution === "1080p" ? 680_000 : 360_000)
  );
  const diskCheck = await checkExportDiskBudget(path.dirname(outputPath), estBytes);
  if (!diskCheck.ok) {
    if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
    throw new Error(diskCheck.reason ?? "Ruang disk tidak mencukupi untuk export.");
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

  report("preparing", 4, `Menyiapkan hardware encoder (${encoder})...`);
  let usedEncoder = encoder;
  let encodeOut: Awaited<ReturnType<typeof runEncode>>;

  try {
    encodeOut = await runEncode(encoder);
  } catch (firstErr) {
    if (firstErr instanceof ExportCancelledError || signal?.aborted) {
      await fs.rm(tmpOutputPath, { force: true }).catch(() => undefined);
      if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
      throw new ExportCancelledError();
    }
    if (encoder !== "libx264") {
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
  }

  if (signal?.aborted) {
    await fs.rm(tmpOutputPath, { force: true }).catch(() => undefined);
    throw new ExportCancelledError();
  }

  report("verifying", 95, "Memverifikasi container MP4 dan loudness EBU R128...");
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
    width: probed.width ?? encodeOut.built.width,
    height: probed.height ?? encodeOut.built.height,
    fps: probed.fps ?? request.fps,
    videoCodec: probed.codec ?? "h264",
    audioCodec: probed.hasAudio ? "aac" : null,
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
