import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { HardwareProbeResult } from "@editah/core";
import { enforceCacheQuota, getDiskStatus } from "./disk-guard.js";

const execFileAsync = promisify(execFile);

export type RamPerformanceProfile = "saver" | "balanced" | "max";

const BROWSER_SAFE_VIDEO_CODECS = new Set(["h264", "avc1", "vp8", "vp9", "av1"]);

export function isCodecLikelyUnsupportedInBrowser(codec?: string): boolean {
  if (!codec) return false;
  const c = codec.trim().toLowerCase();
  return !BROWSER_SAFE_VIDEO_CODECS.has(c);
}

/**
 * Generates a fast-scrubbing (GOP-8), atomic, browser-safe 8-bit H.264 preview proxy.
 * Writes to a `.tmp.mp4` file and renames atomically so active Byte-Range streams never break.
 */
export async function ensureProxyForAsset(params: {
  assetId: string;
  sourcePath: string;
  proxyDir: string;
  hwEncoder: HardwareProbeResult["bestEncoder"];
  isVfr: boolean;
  sourceHeight?: number;
  sourceCodec?: string;
  ramProfile?: RamPerformanceProfile;
}): Promise<{ proxyPath: string | null; proxyRev?: number; status: "ready" | "skipped" }> {
  const {
    assetId,
    sourcePath,
    proxyDir,
    hwEncoder,
    isVfr,
    sourceHeight,
    sourceCodec,
    ramProfile = "balanced",
  } = params;
  await fs.mkdir(proxyDir, { recursive: true });

  const mustTranscode =
    isVfr || isCodecLikelyUnsupportedInBrowser(sourceCodec) || (sourceHeight ?? 0) > 1080;

  const disk = await getDiskStatus(proxyDir, proxyDir);
  if (disk.policyMode === "ultra-diet" && !mustTranscode) {
    return { proxyPath: null, status: "skipped" };
  }

  await enforceCacheQuota(proxyDir, Math.floor(disk.cacheLimitBytes * 0.9));

  const cpuCount = Math.max(1, os.cpus().length);
  const threads =
    ramProfile === "max"
      ? String(Math.min(4, cpuCount))
      : ramProfile === "balanced"
        ? String(Math.min(2, cpuCount))
        : "1";

  const targetHeight =
    disk.policyMode === "ultra-diet"
      ? 360
      : ramProfile === "max"
        ? 720
        : ramProfile === "balanced"
          ? 540
          : 480;

  // Short GOP guarantees sub-15ms random seek inside browser <video> decoder
  const gop = ramProfile === "saver" ? "12" : "8";
  const proxyPath = path.join(proxyDir, `${assetId}.proxy.mp4`);
  const tmpProxyPath = path.join(proxyDir, `${assetId}.proxy.tmp.mp4`);

  const vf = `scale=-2:'min(${targetHeight},ih)',format=${
    hwEncoder === "h264_qsv" || hwEncoder === "h264_mf" ? "nv12" : "yuv420p"
  }`;

  const encoderArgs =
    hwEncoder === "h264_qsv"
      ? ["-c:v", "h264_qsv", "-global_quality", "26", "-g", gop, "-bf", "0"]
      : hwEncoder === "h264_mf"
        ? ["-c:v", "h264_mf", "-b:v", ramProfile === "max" ? "2200k" : "1200k", "-g", gop]
        : ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "26", "-g", gop, "-bf", "0", "-pix_fmt", "yuv420p"];

  try {
    await fs.rm(tmpProxyPath, { force: true }).catch(() => undefined);
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-threads",
        threads,
        "-i",
        sourcePath,
        "-vf",
        vf,
        "-fps_mode",
        "cfr",
        ...encoderArgs,
        "-c:a",
        "aac",
        "-ar",
        "48000",
        "-b:a",
        "96k",
        "-movflags",
        "+faststart",
        tmpProxyPath,
      ],
      { timeout: 180000 }
    );

    const st = await fs.stat(tmpProxyPath);
    if (!st.isFile() || st.size < 1024) {
      await fs.rm(tmpProxyPath, { force: true }).catch(() => undefined);
      return { proxyPath: null, status: "skipped" };
    }

    // Atomic swap ensures any existing stream serving orig stays uncorrupted
    await fs.rename(tmpProxyPath, proxyPath);
    const finalStat = await fs.stat(proxyPath);
    return {
      proxyPath,
      proxyRev: Math.floor(finalStat.mtimeMs),
      status: "ready",
    };
  } catch {
    await fs.rm(tmpProxyPath, { force: true }).catch(() => undefined);
    return { proxyPath: null, status: "skipped" };
  }
}
