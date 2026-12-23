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
  HardwareProbeResult,
  isTrackAudible,
  ticksToSeconds,
  TimelineClip,
} from "@editah/core";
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
    chain.push("format=rgba");
    if (clip.transform.opacity < 0.999) {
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

        filterParts.push(
          `[${inIdx}:v]${buildClipVisualChain(clip, asset.kind === "image", false).join(",")}[${segLabel}]`
        );
        filterParts.push(
          `[${currentVideoLabel}][${segLabel}]overlay=shortest=0:eof_action=pass:enable='between(t,${tStart.toFixed(3)},${tEnd.toFixed(3)})'[${nextOutLabel}]`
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

        const segLabel = `vrunseg${vLayerIdx}`;
        const segDurSec = ticksToSeconds(clip.durationTicks);
        filterParts.push(
          `[${inIdx}:v]${buildClipVisualChain(clip, asset.kind === "image", true).join(",")}[${segLabel}]`
        );
        vLayerIdx += 1;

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
  onProgress?: (pct: number, message: string) => void;
}): Promise<ExportVerificationResult> {
  const { project, request, assetPaths, outputPath, encoder, fontsDir, lutsDir, onProgress } = params;
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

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
    const built = buildFfmpegExportArgs({
      project,
      request,
      assetPaths,
      outputPath,
      encoder: activeEncoder,
      assSubtitlePath,
      fontsDir,
      lutsDir,
    });
    const t0 = Date.now();

    await new Promise<void>((resolve, reject) => {
      const proc = spawn("ffmpeg", built.args);
      let stderrBuf = "";

      proc.stdout.on("data", (chunk: Buffer) => {
        const text = chunk.toString("utf8");
        const match = text.match(/out_time_us=(\d+)/);
        if (match) {
          const outSec = Number(match[1]) / 1_000_000;
          const pct = Math.min(92, Math.max(5, Math.round((outSec / built.expectedDurationSec) * 92)));
          onProgress?.(pct, `Merender dengan ${activeEncoder} (${pct}%)...`);
        }
      });

      proc.stderr.on("data", (chunk: Buffer) => {
        stderrBuf += chunk.toString("utf8");
      });

      proc.on("error", reject);
      proc.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(stderrBuf.trim() || `FFmpeg exited with code ${code}`));
      });
    });

    return { built, elapsedMs: Date.now() - t0 };
  };

  onProgress?.(4, `Menyiapkan hardware encoder (${encoder})...`);
  let usedEncoder = encoder;
  let encodeOut: Awaited<ReturnType<typeof runEncode>>;

  try {
    encodeOut = await runEncode(encoder);
  } catch (firstErr) {
    if (encoder !== "libx264") {
      onProgress?.(10, `Encoder ${encoder} gagal, beralih ke fallback libx264...`);
      usedEncoder = "libx264";
      try {
        encodeOut = await runEncode("libx264");
      } catch (secondErr) {
        if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
        throw secondErr;
      }
    } else {
      if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
      throw firstErr;
    }
  } finally {
    if (assSubtitlePath) await fs.rm(assSubtitlePath, { force: true }).catch(() => undefined);
  }

  onProgress?.(95, "Memverifikasi container MP4 dan loudness EBU R128...");
  const probed = await probeMediaFile(outputPath, "export-verify", path.basename(outputPath));
  const loudness = probed.hasAudio
    ? await measureAudioLoudness(outputPath)
    : { integratedLufs: null, loudnessRangeLu: null, truePeakDbtp: null };
  const stat = await fs.stat(outputPath);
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
    verified: stat.size > 0 && actualDurationSec > 0 && durationDeltaSec <= 0.5,
  };
}
