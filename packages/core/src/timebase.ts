/**
 * Integer timebase shared across Desktop V1 and Mobile V2.
 * 240,000 ticks/sec divides cleanly by 24, 25, 30, 48, 50, 60, and 120 fps,
 * as well as 48,000 Hz audio (exactly 5 ticks per audio sample).
 */
export const TICKS_PER_SECOND = 240_000;
export const TICKS_PER_AUDIO_SAMPLE_48K = 5;
export const MIN_CLIP_DURATION_TICKS = TICKS_PER_SECOND / 5; // 0.2s

export function secondsToTicks(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.round(seconds * TICKS_PER_SECOND);
}

export function ticksToSeconds(ticks: number): number {
  if (!Number.isFinite(ticks) || ticks <= 0) return 0;
  return ticks / TICKS_PER_SECOND;
}

export function ticksPerFrame(fps: number): number {
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
  return Math.round(TICKS_PER_SECOND / safeFps);
}

export function framesToTicks(frames: number, fps: number): number {
  if (!Number.isFinite(frames) || frames <= 0) return 0;
  return Math.round(frames) * ticksPerFrame(fps);
}

export function ticksToFrames(ticks: number, fps: number): number {
  if (!Number.isFinite(ticks) || ticks <= 0) return 0;
  return Math.floor(ticks / ticksPerFrame(fps));
}

export function snapTicksToGrid(
  targetTicks: number,
  candidates: number[],
  thresholdTicks: number
): number {
  const clamped = Math.max(0, Math.round(targetTicks));
  let best = clamped;
  let bestDelta = Math.max(0, thresholdTicks);

  for (const candidate of candidates) {
    const delta = Math.abs(clamped - candidate);
    if (delta <= bestDelta) {
      bestDelta = delta;
      best = Math.max(0, Math.round(candidate));
    }
  }
  return best;
}

export function formatTimecode(ticks: number, fps: number): string {
  const safeTicks = Math.max(0, Math.round(Number.isFinite(ticks) ? ticks : 0));
  const safeFps = Math.max(1, Math.round(Number.isFinite(fps) && fps > 0 ? fps : 30));
  const totalFrames = Math.floor(safeTicks / ticksPerFrame(safeFps));
  const frames = totalFrames % safeFps;
  const totalSeconds = Math.floor(totalFrames / safeFps);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
}

export function formatDurationShort(ticks: number): string {
  const sec = ticksToSeconds(ticks);
  if (sec < 60) return `${sec.toFixed(1)}d`;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}m ${String(s).padStart(2, "0")}d`;
}
