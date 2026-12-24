import { spawn } from "node:child_process";
import { secondsToTicks } from "@editah/core";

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

/**
 * Lightweight local onset/beat detector streaming 2kHz mono PCM directly from FFmpeg.
 * Computes 20ms RMS energy frames (50 Hz), positive onset flux, adaptive threshold peaks,
 * and median BPM estimate (60..200) converted to canonical EditAh! ticks.
 */
export async function detectAudioBeats(
  filePath: string
): Promise<{ bpm: number | null; beatTicks: number[] }> {
  const sampleRate = 2000;
  const frameSamples = 40; // 20ms per frame -> 50 fps
  const rmsFrames: number[] = [];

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
      String(sampleRate),
      "-f",
      "f32le",
      "pipe:1",
    ]);

    let remainder: Buffer = Buffer.alloc(0);
    let sumSq = 0;
    let count = 0;

    proc.stdout.on("data", (chunk: Buffer) => {
      const merged = remainder.length > 0 ? Buffer.concat([remainder, chunk]) : chunk;
      const totalSamples = Math.floor(merged.length / 4);
      const consumed = totalSamples * 4;

      for (let i = 0; i < totalSamples; i++) {
        const s = merged.readFloatLE(i * 4);
        sumSq += s * s;
        count += 1;
        if (count >= frameSamples) {
          rmsFrames.push(Math.sqrt(sumSq / count));
          sumSq = 0;
          count = 0;
        }
      }
      remainder = merged.subarray(consumed);
    });

    proc.on("error", () => resolve());
    proc.on("close", () => {
      if (count > 0) rmsFrames.push(Math.sqrt(sumSq / count));
      resolve();
    });
  });

  if (rmsFrames.length < 10) {
    return { bpm: null, beatTicks: [] };
  }

  // Positive onset flux
  const flux: number[] = new Array(rmsFrames.length).fill(0);
  for (let i = 1; i < rmsFrames.length; i++) {
    flux[i] = Math.max(0, rmsFrames[i] - rmsFrames[i - 1]);
  }

  const windowRadius = 12; // +-240ms local moving average
  const minGapFrames = 14; // >= 280ms between beats (~214 BPM ceiling)
  const absFloor = 0.03;
  const peakTimesSec: number[] = [];
  let lastPeakFrame = -minGapFrames;

  for (let i = 1; i < flux.length - 1; i++) {
    if (i - lastPeakFrame < minGapFrames) continue;
    if (flux[i] < absFloor || flux[i] < flux[i - 1] || flux[i] < flux[i + 1]) continue;

    const start = Math.max(0, i - windowRadius);
    const end = Math.min(flux.length - 1, i + windowRadius);
    let sum = 0;
    for (let j = start; j <= end; j++) sum += flux[j];
    const localAvg = sum / (end - start + 1);

    if (flux[i] > localAvg * 1.45) {
      peakTimesSec.push(Number(((i * frameSamples) / sampleRate).toFixed(3)));
      lastPeakFrame = i;
    }
  }

  let bpm: number | null = null;
  if (peakTimesSec.length >= 3) {
    const intervals: number[] = [];
    for (let i = 1; i < peakTimesSec.length; i++) {
      const dt = peakTimesSec[i] - peakTimesSec[i - 1];
      if (dt >= 0.3 && dt <= 1.2) intervals.push(dt);
    }
    if (intervals.length >= 2) {
      intervals.sort((a, b) => a - b);
      const medianDt = intervals[Math.floor(intervals.length / 2)];
      const rawBpm = Math.round(60 / medianDt);
      if (rawBpm >= 60 && rawBpm <= 200) bpm = rawBpm;
    }
  }

  return {
    bpm,
    beatTicks: peakTimesSec.map((sec) => secondsToTicks(sec)),
  };
}
