import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { HardwareProbeResult } from "@editah/core";
import { enforceCacheQuota, getDiskStatus } from "./disk-guard.js";

const execFileAsync = promisify(execFile);

export async function ensureProxyForAsset(params: {
  assetId: string;
  sourcePath: string;
  proxyDir: string;
  hwEncoder: HardwareProbeResult["bestEncoder"];
  isVfr: boolean;
  sourceHeight?: number;
}): Promise<{ proxyPath: string | null; status: "ready" | "skipped" }> {
  const { assetId, sourcePath, proxyDir, hwEncoder, isVfr, sourceHeight } = params;
  await fs.mkdir(proxyDir, { recursive: true });

  const disk = await getDiskStatus(proxyDir, proxyDir);
  if (disk.policyMode === "ultra-diet" && !isVfr && (sourceHeight ?? 0) <= 1080) {
    return { proxyPath: null, status: "skipped" };
  }

  await enforceCacheQuota(proxyDir, Math.floor(disk.cacheLimitBytes * 0.9));

  const targetHeight = disk.policyMode === "ultra-diet" ? 360 : 480;
  const proxyPath = path.join(proxyDir, `${assetId}.proxy.mp4`);

  const vf = `scale=-2:'min(${targetHeight},ih)',format=${
    hwEncoder === "h264_qsv" || hwEncoder === "h264_mf" ? "nv12" : "yuv420p"
  }`;

  const encoderArgs =
    hwEncoder === "h264_qsv"
      ? ["-c:v", "h264_qsv", "-global_quality", "28", "-g", "15"]
      : hwEncoder === "h264_mf"
        ? ["-c:v", "h264_mf", "-b:v", "900k", "-g", "15"]
        : ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "28", "-g", "15"];

  try {
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-threads",
        "1",
        "-i",
        sourcePath,
        "-vf",
        vf,
        "-vsync",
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
        proxyPath,
      ],
      { timeout: 120000 }
    );
    return { proxyPath, status: "ready" };
  } catch {
    return { proxyPath: null, status: "skipped" };
  }
}
