import { execFile } from "node:child_process";
import os from "node:os";
import { promisify } from "node:util";
import type { HardwareProbeResult } from "@editah/core";

const execFileAsync = promisify(execFile);

let cachedProbe: HardwareProbeResult | null = null;

const ENCODER_LABELS: Record<HardwareProbeResult["bestEncoder"], string> = {
  h264_qsv: "Intel Quick Sync (QSV)",
  h264_nvenc: "NVIDIA NVENC",
  h264_amf: "AMD AMF",
  h264_mf: "Windows MediaFoundation",
  libx264: "CPU x264 Fallback",
};

async function testEncoder(encoder: HardwareProbeResult["bestEncoder"]): Promise<boolean> {
  try {
    await execFileAsync(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=320x240:d=0.2",
        "-frames:v",
        "4",
        "-pix_fmt",
        encoder === "h264_qsv" || encoder === "h264_mf" ? "nv12" : "yuv420p",
        "-c:v",
        encoder,
        "-f",
        "null",
        "-",
      ],
      { timeout: 6000 }
    );
    return true;
  } catch {
    return false;
  }
}

export async function probeHardwareCapabilities(
  forceRefresh = false
): Promise<HardwareProbeResult> {
  if (cachedProbe && !forceRefresh) return cachedProbe;

  let ffmpegVersion = "unknown";
  try {
    const { stdout } = await execFileAsync("ffmpeg", ["-version"], { timeout: 4000 });
    const firstLine = stdout.split(/\r?\n/)[0] ?? "";
    const match = firstLine.match(/ffmpeg version (\S+)/i);
    if (match) ffmpegVersion = match[1];
  } catch {
    ffmpegVersion = "unavailable";
  }

  let hwaccels: string[] = [];
  try {
    const { stdout } = await execFileAsync("ffmpeg", ["-hide_banner", "-hwaccels"], {
      timeout: 4000,
    });
    hwaccels = stdout
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    hwaccels = [];
  }

  const candidates: HardwareProbeResult["bestEncoder"][] = [
    "h264_qsv",
    "h264_nvenc",
    "h264_amf",
    "h264_mf",
    "libx264",
  ];
  const availableEncoders: string[] = [];
  for (const enc of candidates) {
    if (await testEncoder(enc)) {
      availableEncoders.push(enc);
    }
  }

  const bestEncoder =
    (availableEncoders[0] as HardwareProbeResult["bestEncoder"] | undefined) ?? "libx264";
  const cpus = os.cpus();

  cachedProbe = {
    cpuModel: cpus[0]?.model?.trim() || "Unknown CPU",
    cpuCores: cpus.length,
    totalRamGb: Number((os.totalmem() / (1024 * 1024 * 1024)).toFixed(1)),
    platform: `${os.platform()} ${os.release()}`,
    ffmpegVersion,
    bestEncoder,
    bestEncoderLabel: ENCODER_LABELS[bestEncoder],
    hwaccels,
    availableEncoders,
  };
  return cachedProbe;
}
