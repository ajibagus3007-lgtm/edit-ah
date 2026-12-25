import type { RamPerformanceProfile } from "../api/engineClient";

export type PlaybackResolution = "auto" | "full" | "half" | "quarter";

export interface RamProfileLimits {
  profile: RamPerformanceProfile;
  label: string;
  description: string;
  budgetBytes: number;
  budgetMb: number;
  maxDecks: number;
  scrubGridFps: number;
}

export const RAM_PROFILE_CONFIGS: Record<RamPerformanceProfile, RamProfileLimits> = {
  saver: {
    profile: "saver",
    label: "Hemat (~1 GB)",
    description: "Cocok saat banyak aplikasi lain terbuka (cache frame 256 MB, 4 decoder).",
    budgetBytes: 256 * 1024 * 1024,
    budgetMb: 256,
    maxDecks: 4,
    scrubGridFps: 5,
  },
  balanced: {
    profile: "balanced",
    label: "Seimbang (~3 GB)",
    description: "Rekomendasi harian untuk laptop 8–16 GB RAM (cache 1.5 GB, 6 decoder).",
    budgetBytes: 1536 * 1024 * 1024,
    budgetMb: 1536,
    maxDecks: 6,
    scrubGridFps: 12,
  },
  max: {
    profile: "max",
    label: "Maksimal (6–8 GB)",
    description: "Performa scrub & multi-layer tercepat saat aplikasi lain ditutup (cache 4 GB, 10 decoder).",
    budgetBytes: 4096 * 1024 * 1024,
    budgetMb: 4096,
    maxDecks: 10,
    scrubGridFps: 20,
  },
};

export type CachedFrameSource = ImageBitmap | HTMLCanvasElement;

interface CacheEntry {
  key: string;
  assetId: string;
  source: CachedFrameSource;
  byteSize: number;
  lastUsedMs: number;
}

function estimateBytes(w: number, h: number): number {
  return Math.max(4096, w * h * 4);
}

function releaseSource(src: CachedFrameSource): void {
  if (typeof ImageBitmap !== "undefined" && src instanceof ImageBitmap) {
    try {
      src.close();
    } catch {
      // ignore already closed bitmap
    }
  }
}

/**
 * Bounded LRU frame cache keeping scrub frames and last-valid frames in RAM
 * so cuts, seeks, and deck warm-ups never flash black.
 */
class RamFrameCache {
  private profile: RamPerformanceProfile = "balanced";
  private playbackResolution: PlaybackResolution = "auto";
  private entries = new Map<string, CacheEntry>();
  private usedBytes = 0;
  private lastValidByAsset = new Map<string, HTMLCanvasElement>();
  private lastCaptureMsByAsset = new Map<string, number>();

  setProfile(profile: RamPerformanceProfile): void {
    this.profile = profile;
    this.evictIfNeeded();
  }

  getProfile(): RamPerformanceProfile {
    return this.profile;
  }

  setPlaybackResolution(res: PlaybackResolution): void {
    this.playbackResolution = res;
  }

  getPlaybackResolution(): PlaybackResolution {
    return this.playbackResolution;
  }

  getLimits(): RamProfileLimits {
    return RAM_PROFILE_CONFIGS[this.profile];
  }

  private bucketKey(assetId: string, timeSec: number): string {
    const fps = this.getLimits().scrubGridFps;
    const bucket = Math.max(0, Math.round(timeSec * fps));
    return `${assetId}@${bucket}`;
  }

  getFrame(assetId: string, timeSec: number): CachedFrameSource | null {
    const key = this.bucketKey(assetId, timeSec);
    const hit = this.entries.get(key);
    if (!hit) return null;
    hit.lastUsedMs = performance.now();
    // Refresh insertion order for O(1) LRU eviction
    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit.source;
  }

  getLastValidFrame(assetId: string): HTMLCanvasElement | null {
    return this.lastValidByAsset.get(assetId) ?? null;
  }

  captureFromVideo(assetId: string, timeSec: number, video: HTMLVideoElement): void {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw <= 0 || vh <= 0 || video.readyState < 2) return;

    const now = performance.now();
    // Always keep lightweight last-valid-frame canvas per asset capped by playbackResolution
    const maxW =
      this.playbackResolution === "full"
        ? 1280
        : this.playbackResolution === "half"
          ? 640
          : this.playbackResolution === "quarter"
            ? 360
            : this.profile === "max"
              ? 960
              : this.profile === "balanced"
                ? 720
                : 480;
    const scale = vw > maxW ? maxW / vw : 1;
    const cw = Math.max(2, Math.round(vw * scale));
    const ch = Math.max(2, Math.round(vh * scale));

    let lastCanvas = this.lastValidByAsset.get(assetId);
    if (!lastCanvas || lastCanvas.width !== cw || lastCanvas.height !== ch) {
      lastCanvas = document.createElement("canvas");
      lastCanvas.width = cw;
      lastCanvas.height = ch;
      this.lastValidByAsset.set(assetId, lastCanvas);
    }
    const lctx = lastCanvas.getContext("2d");
    if (lctx) {
      try {
        lctx.drawImage(video, 0, 0, cw, ch);
      } catch {
        return;
      }
    }

    // Throttle LRU scrub frame captures slightly so playback stays silky 60fps
    const minIntervalMs = this.profile === "max" ? 38 : this.profile === "balanced" ? 65 : 140;
    const lastCap = this.lastCaptureMsByAsset.get(assetId) ?? 0;
    if (now - lastCap < minIntervalMs) return;
    this.lastCaptureMsByAsset.set(assetId, now);

    const key = this.bucketKey(assetId, timeSec);
    if (this.entries.has(key)) {
      const existing = this.entries.get(key)!;
      existing.lastUsedMs = now;
      return;
    }

    const byteSize = estimateBytes(cw, ch);
    if (byteSize > this.getLimits().budgetBytes * 0.25) return;

    const snap = document.createElement("canvas");
    snap.width = cw;
    snap.height = ch;
    const sctx = snap.getContext("2d");
    if (!sctx) return;
    try {
      sctx.drawImage(lastCanvas, 0, 0, cw, ch);
    } catch {
      return;
    }

    this.entries.set(key, {
      key,
      assetId,
      source: snap,
      byteSize,
      lastUsedMs: now,
    });
    this.usedBytes += byteSize;
    this.evictIfNeeded();
  }

  private evictIfNeeded(): void {
    const budget = this.getLimits().budgetBytes;
    while (this.usedBytes > budget && this.entries.size > 0) {
      const firstKey = this.entries.keys().next().value;
      if (!firstKey) break;
      const entry = this.entries.get(firstKey);
      this.entries.delete(firstKey);
      if (entry) {
        this.usedBytes = Math.max(0, this.usedBytes - entry.byteSize);
        releaseSource(entry.source);
      }
    }
  }

  getStats(): { usedMb: number; budgetMb: number; frameCount: number; assetsWarm: number } {
    return {
      usedMb: Math.round(this.usedBytes / (1024 * 1024)),
      budgetMb: this.getLimits().budgetMb,
      frameCount: this.entries.size,
      assetsWarm: this.lastValidByAsset.size,
    };
  }

  evictAsset(assetId: string): void {
    for (const [key, entry] of this.entries.entries()) {
      if (entry.assetId === assetId) {
        this.entries.delete(key);
        this.usedBytes = Math.max(0, this.usedBytes - entry.byteSize);
        releaseSource(entry.source);
      }
    }
    this.lastValidByAsset.delete(assetId);
    this.lastCaptureMsByAsset.delete(assetId);
  }

  clearAll(): void {
    for (const entry of this.entries.values()) {
      releaseSource(entry.source);
    }
    this.entries.clear();
    this.usedBytes = 0;
    this.lastValidByAsset.clear();
    this.lastCaptureMsByAsset.clear();
  }
}

export const ramFrameCache = new RamFrameCache();
