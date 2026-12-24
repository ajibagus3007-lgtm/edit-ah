import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import type { HardwareProbeResult } from "@editah/core";

async function runMjpegPipe(params: {
  mjpegBuffer: Buffer;
  tmpPath: string;
  fps: number;
  encoder: HardwareProbeResult["bestEncoder"];
}): Promise<void> {
  const { mjpegBuffer, tmpPath, fps, encoder } = params;
  const pixFmt = encoder === "h264_qsv" || encoder === "h264_mf" ? "nv12" : "yuv420p";
  const encArgs =
    encoder === "h264_qsv"
      ? ["-c:v", "h264_qsv", "-global_quality", "22", "-g", String(fps)]
      : encoder === "h264_nvenc"
        ? ["-c:v", "h264_nvenc", "-cq", "22", "-preset", "p4", "-g", String(fps)]
        : encoder === "h264_amf"
          ? ["-c:v", "h264_amf", "-b:v", "4000k", "-g", String(fps)]
          : encoder === "h264_mf"
            ? ["-c:v", "h264_mf", "-b:v", "4000k", "-g", String(fps)]
            : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-g", String(fps)];

  await new Promise<void>((resolve, reject) => {
    const proc = spawn("ffmpeg", [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "mjpeg",
      "-framerate",
      String(fps),
      "-i",
      "pipe:0",
      "-vf",
      `scale='trunc(iw/2)*2':'trunc(ih/2)*2',format=${pixFmt}`,
      "-fps_mode",
      "cfr",
      ...encArgs,
      "-movflags",
      "+faststart",
      tmpPath,
    ]);

    let stderr = "";
    proc.stderr.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    proc.on("error", (err) => reject(err));
    proc.stdin.on("error", () => {
      // Ignore EPIPE when FFmpeg exits early; close handler reports exact error
    });
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `FFmpeg MJPEG bake gagal (exit ${code}).`));
    });

    proc.stdin.end(mjpegBuffer);
  });
}

/**
 * Encodes concatenated JPEG frames (MJPEG pipe) into an atomic, faststart H.264 MP4 clip.
 * Automatically falls back to libx264 once if a hardware encoder rejects unusual dimensions.
 */
export async function bakeMjpegBufferToMp4(params: {
  mjpegBuffer: Buffer;
  outputPath: string;
  fps: number;
  encoder: HardwareProbeResult["bestEncoder"];
}): Promise<void> {
  const { mjpegBuffer, outputPath, fps, encoder } = params;
  if (mjpegBuffer.byteLength < 1024) {
    throw new Error("Data frame motion B-Roll kosong atau terlalu kecil.");
  }

  const safeFps = fps === 24 || fps === 60 ? fps : 30;
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const tmpPath = `${outputPath}.tmp.mp4`;
  await fs.rm(tmpPath, { force: true }).catch(() => undefined);

  try {
    try {
      await runMjpegPipe({ mjpegBuffer, tmpPath, fps: safeFps, encoder });
    } catch (err) {
      if (encoder === "libx264") throw err;
      await fs.rm(tmpPath, { force: true }).catch(() => undefined);
      await runMjpegPipe({ mjpegBuffer, tmpPath, fps: safeFps, encoder: "libx264" });
    }

    const st = await fs.stat(tmpPath);
    if (!st.isFile() || st.size < 1024) {
      throw new Error("File MP4 hasil bake motion B-Roll tidak valid.");
    }
    await fs.rename(tmpPath, outputPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }
}
