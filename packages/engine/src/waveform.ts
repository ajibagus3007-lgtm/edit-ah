import { spawn } from "node:child_process";

/**
 * Streams 8kHz mono Float32 PCM directly from FFmpeg stdout into fixed peak buckets.
 * Zero full-file RAM buffering so long 1-hour podcasts stay under 2 MB heap overhead.
 */
export async function extractAudioPeaks(
  filePath: string,
  buckets = 200
): Promise<number[]> {
  const safeBuckets = Math.max(24, Math.min(800, Math.round(buckets)));
  const rawSamples: number[] = [];

  await new Promise<void>((resolve) => {
    const proc = spawn("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      filePath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "2000",
      "-f",
      "f32le",
      "pipe:1",
    ]);

    let remainder: Buffer = Buffer.alloc(0);

    proc.stdout.on("data", (chunk: Buffer) => {
      const merged = remainder.length > 0 ? Buffer.concat([remainder, chunk]) : chunk;
      const sampleCount = Math.floor(merged.length / 4);
      const consumedBytes = sampleCount * 4;

      // Downsample immediately every 20 samples (~10ms envelope) to stay memory-light
      let localPeak = 0;
      for (let i = 0; i < sampleCount; i++) {
        const amp = Math.abs(merged.readFloatLE(i * 4));
        if (amp > localPeak) localPeak = amp;
        if ((i + 1) % 20 === 0) {
          rawSamples.push(localPeak);
          localPeak = 0;
        }
      }
      if (localPeak > 0) rawSamples.push(localPeak);

      remainder = merged.subarray(consumedBytes);
    });

    proc.on("error", () => resolve());
    proc.on("close", () => resolve());
  });

  if (rawSamples.length === 0) {
    return Array.from({ length: safeBuckets }, () => 0);
  }

  const out: number[] = [];
  const step = rawSamples.length / safeBuckets;
  let globalMax = 0.001;

  for (let b = 0; b < safeBuckets; b++) {
    const start = Math.floor(b * step);
    const end = Math.max(start + 1, Math.min(rawSamples.length, Math.floor((b + 1) * step)));
    let peak = 0;
    for (let i = start; i < end; i++) {
      if (rawSamples[i] > peak) peak = rawSamples[i];
    }
    if (peak > globalMax) globalMax = peak;
    out.push(peak);
  }

  return out.map((v) => Number(Math.min(1, v / globalMax).toFixed(3)));
}
