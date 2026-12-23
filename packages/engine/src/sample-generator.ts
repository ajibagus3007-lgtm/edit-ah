import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { HardwareProbeResult } from "@editah/core";

const execFileAsync = promisify(execFile);

/**
 * Generates a crisp local 9:16 test talking-head clip with clear speech-cadence pauses
 * so waveforms, timeline cuts, J/L-cut audio overhangs, and QSV export can be verified immediately.
 */
export async function generateSampleTalkingClip(
  outputPath: string,
  hwEncoder: HardwareProbeResult["bestEncoder"] = "h264_qsv",
  durationSec = 6
): Promise<string> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const dur = Math.max(2, Math.min(20, durationSec));
  const pixFmt =
    hwEncoder === "h264_qsv" || hwEncoder === "h264_mf" ? "nv12" : "yuv420p";

  // Visual: animated slate with time-varying hue bars & clear framing cues
  const videoFilter = `testsrc2=size=720x1280:rate=30:duration=${dur},format=${pixFmt}`;
  // Audio: distinct cadence tone bursts (talking segments + clear silent pauses)
  const audioExpr = `0.38*sin(2*PI*220*t)*gt(mod(t,1.5),0.25)*lt(mod(t,1.5),1.15)+0.16*sin(2*PI*440*t)*gt(mod(t,1.5),0.35)*lt(mod(t,1.5),0.95)`;

  const encArgs =
    hwEncoder === "h264_qsv"
      ? ["-c:v", "h264_qsv", "-b:v", "1800k", "-g", "30"]
      : hwEncoder === "h264_mf"
        ? ["-c:v", "h264_mf", "-b:v", "1800k", "-g", "30"]
        : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-g", "30"];

  await execFileAsync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      videoFilter,
      "-f",
      "lavfi",
      "-i",
      `aevalsrc='${audioExpr}':s=48000:d=${dur}`,
      ...encArgs,
      "-c:a",
      "aac",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-b:a",
      "160k",
      "-movflags",
      "+faststart",
      outputPath,
    ],
    { timeout: 25000 }
  );

  return outputPath;
}

/**
 * Generates a gentle stereo ambient chord bed (48kHz AAC .m4a) so users can test
 * multi-track playback, Essential Sound, Auto-Ducking, and loudness metering in one click.
 */
export async function generateSampleMusicBed(
  outputPath: string,
  durationSec = 6
): Promise<string> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const dur = Math.max(2, Math.min(20, durationSec));
  const fadeOutSt = Math.max(0.2, dur - 0.35);

  const leftExpr =
    "0.11*sin(2*PI*130.81*t)+0.07*sin(2*PI*196.00*t)+0.05*sin(2*PI*293.66*t)+0.04*sin(2*PI*329.63*t)";
  const rightExpr =
    "0.11*sin(2*PI*130.81*t+0.35)+0.07*sin(2*PI*196.00*t+0.25)+0.05*sin(2*PI*293.66*t+0.4)+0.04*sin(2*PI*329.63*t+0.15)";

  await execFileAsync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      `aevalsrc='${leftExpr}|${rightExpr}':s=48000:d=${dur}`,
      "-af",
      `afade=t=in:st=0:d=0.25,afade=t=out:st=${fadeOutSt.toFixed(2)}:d=0.35`,
      "-c:a",
      "aac",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-b:a",
      "160k",
      "-movflags",
      "+faststart",
      outputPath,
    ],
    { timeout: 25000 }
  );

  return outputPath;
}
