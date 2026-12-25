import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { AssetKind, MediaAsset, secondsToTicks } from "@editah/core";

const execFileAsync = promisify(execFile);

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  sample_rate?: string;
  duration?: string;
}

interface FfprobeJson {
  format?: {
    duration?: string;
    size?: string;
  };
  streams?: FfprobeStream[];
}

function parseFraction(rate?: string): number | null {
  if (!rate || !rate.includes("/")) return null;
  const [nStr, dStr] = rate.split("/");
  const n = Number(nStr);
  const d = Number(dStr);
  if (!Number.isFinite(n) || !Number.isFinite(d) || d <= 0 || n <= 0) return null;
  return n / d;
}

export function inferAssetKind(filePath: string, hasVideoStream: boolean, hasAudioStream: boolean): AssetKind {
  const ext = path.extname(filePath).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"].includes(ext)) return "image";
  if ([".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"].includes(ext)) return "audio";
  if (hasVideoStream) return "video";
  if (hasAudioStream) return "audio";
  return "image";
}

export async function probeMediaFile(
  filePath: string,
  assetId: string,
  displayName?: string
): Promise<MediaAsset> {
  const stat = await fs.stat(filePath);
  const { stdout } = await execFileAsync(
    "ffprobe",
    [
      "-v",
      "quiet",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ],
    { timeout: 10000 }
  );

  const parsed = JSON.parse(stdout) as FfprobeJson;
  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");

  const kind = inferAssetKind(filePath, Boolean(videoStream), Boolean(audioStream));
  const rawDurationSec =
    Number(parsed.format?.duration) ||
    Number(videoStream?.duration) ||
    Number(audioStream?.duration) ||
    (kind === "image" ? 4 : 0);

  const rFps = parseFraction(videoStream?.r_frame_rate);
  const avgFps = parseFraction(videoStream?.avg_frame_rate);
  const fps = avgFps ?? rFps ?? (kind === "video" ? 30 : undefined);
  const isVfr =
    kind === "video" &&
    rFps !== null &&
    avgFps !== null &&
    Math.abs(rFps - avgFps) > 0.5;

  return {
    id: assetId,
    name: displayName || path.basename(filePath),
    kind,
    durationTicks: secondsToTicks(kind === "image" ? 4 : Math.max(0.2, rawDurationSec)),
    width: videoStream?.width,
    height: videoStream?.height,
    fps: fps ? Number(fps.toFixed(2)) : undefined,
    isVfr,
    codec: videoStream?.codec_name ?? audioStream?.codec_name,
    hasAudio: Boolean(audioStream),
    sampleRate: audioStream?.sample_rate ? Number(audioStream.sample_rate) : undefined,
    sizeBytes: stat.size,
    hasProxy: false,
    proxyStatus: "none",
    createdAt: new Date().toISOString(),
  };
}
