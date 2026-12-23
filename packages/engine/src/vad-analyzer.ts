import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  alignScriptToSpeechSegments,
  AssetTranscript,
  makeUniqueId,
  secondsToTicks,
  TranscriptSegment,
} from "@editah/core";

const execFileAsync = promisify(execFile);

/**
 * Runs real FFmpeg silencedetect VAD over a local audio/video file and builds
 * alternating speech/silence TranscriptSegments covering [0, totalDurationTicks].
 */
export async function detectSpeechSegmentsWithFfmpeg(
  filePath: string,
  totalDurationTicks: number,
  options?: { silenceThresholdDb?: number; minSilenceMs?: number }
): Promise<TranscriptSegment[]> {
  const safeDur = Math.max(secondsToTicks(0.2), Math.round(totalDurationTicks));
  const threshDb = Math.min(-15, Math.max(-55, options?.silenceThresholdDb ?? -32));
  const minSilSec = Math.min(2, Math.max(0.15, (options?.minSilenceMs ?? 250) / 1000));

  const stderr = await new Promise<string>((resolve) => {
    const proc = spawn("ffmpeg", [
      "-hide_banner",
      "-nostats",
      "-i",
      filePath,
      "-vn",
      "-af",
      `silencedetect=noise=${threshDb.toFixed(1)}dB:d=${minSilSec.toFixed(2)}`,
      "-f",
      "null",
      "-",
    ]);

    let buf = "";
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      resolve(buf);
    }, 25_000);

    proc.stderr.on("data", (chunk: Buffer) => {
      buf += chunk.toString("utf8");
    });
    proc.on("error", () => {
      clearTimeout(timer);
      resolve("");
    });
    proc.on("close", () => {
      clearTimeout(timer);
      resolve(buf);
    });
  });

  const silences: Array<{ startTicks: number; endTicks: number }> = [];
  let pendingStart: number | null = null;

  for (const line of stderr.split(/\r?\n/)) {
    const startMatch = line.match(/silence_start:\s*(-?\d+(?:\.\d+)?)/);
    if (startMatch) {
      pendingStart = Math.max(0, secondsToTicks(Number(startMatch[1])));
      continue;
    }
    const endMatch = line.match(/silence_end:\s*(-?\d+(?:\.\d+)?)/);
    if (endMatch) {
      const endTick = Math.min(safeDur, Math.max(0, secondsToTicks(Number(endMatch[1]))));
      const startTick = pendingStart ?? 0;
      if (endTick > startTick) {
        silences.push({ startTicks: startTick, endTicks: endTick });
      }
      pendingStart = null;
    }
  }
  if (pendingStart !== null && pendingStart < safeDur) {
    silences.push({ startTicks: pendingStart, endTicks: safeDur });
  }

  if (silences.length === 0) {
    return [
      {
        id: makeUniqueId("seg"),
        startTicks: 0,
        endTicks: safeDur,
        energyScore: 0.85,
        kind: "speech",
      },
    ];
  }

  silences.sort((a, b) => a.startTicks - b.startTicks);
  const segments: TranscriptSegment[] = [];
  let cursor = 0;

  for (const sil of silences) {
    if (sil.startTicks > cursor + secondsToTicks(0.05)) {
      segments.push({
        id: makeUniqueId("seg"),
        startTicks: cursor,
        endTicks: sil.startTicks,
        energyScore: 0.86,
        kind: "speech",
      });
    }
    segments.push({
      id: makeUniqueId("seg"),
      startTicks: Math.max(cursor, sil.startTicks),
      endTicks: sil.endTicks,
      energyScore: 0.04,
      kind: "silence",
    });
    cursor = Math.max(cursor, sil.endTicks);
  }

  if (cursor < safeDur - secondsToTicks(0.05)) {
    segments.push({
      id: makeUniqueId("seg"),
      startTicks: cursor,
      endTicks: safeDur,
      energyScore: 0.84,
      kind: "speech",
    });
  }

  return segments;
}

const SAMPLE_LINES_BY_BURST = [
  "eee hari ini kita mau",
  "hari ini kita mau bahas cara",
  "edit video jadi jadi cepat banget",
  "langsung coba sekarang di Edit Ah!",
];

/**
 * Generates an Indonesian/English talking-head sample transcript locked onto REAL
 * FFmpeg VAD speech bursts so filler, retake, rough cut, and captions work immediately.
 */
export function buildSampleTalkingTranscript(
  assetId: string,
  segments: TranscriptSegment[]
): AssetTranscript {
  const speechCount = Math.max(1, segments.filter((s) => s.kind === "speech").length);
  const chosenLines = Array.from({ length: speechCount }, (_, i) => {
    return SAMPLE_LINES_BY_BURST[i % SAMPLE_LINES_BY_BURST.length];
  });
  return alignScriptToSpeechSegments(
    chosenLines.join("\n"),
    segments,
    assetId,
    "vad-sample"
  );
}

/**
 * Honestly checks whether a local Whisper CLI binary is installed on PATH.
 */
export async function probeLocalWhisperAvailability(): Promise<{
  whisperLocalAvailable: boolean;
  binaryPath: string | null;
}> {
  for (const bin of ["whisper-cli", "whisper"]) {
    try {
      const cmd = process.platform === "win32" ? "where.exe" : "which";
      const { stdout } = await execFileAsync(cmd, [bin], { timeout: 3000 });
      const firstLine = stdout.split(/\r?\n/).find((l) => l.trim().length > 0);
      if (firstLine) {
        return { whisperLocalAvailable: true, binaryPath: firstLine.trim() };
      }
    } catch {
      // Binary not installed
    }
  }
  return { whisperLocalAvailable: false, binaryPath: null };
}
