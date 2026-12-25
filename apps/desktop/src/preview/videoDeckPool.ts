export interface VideoDeck {
  key: string;
  assetId: string;
  src: string;
  isProxy: boolean;
  video: HTMLVideoElement;
  pendingSeekSec: number | null;
  lastSeekMs: number;
  lastPlayAttemptMs: number;
  lastUsedMs: number;
  lastError: string | null;
  ready: boolean;
}

/**
 * Persistent off-DOM <video> decoder pool.
 * Keeps active & upcoming clips warm across cuts so playback never unmounts/flashes black,
 * and handles deferred seeks on `loadedmetadata` / `canplay` cleanly.
 */
class VideoDeckPool {
  private decks = new Map<string, VideoDeck>();
  private images = new Map<string, { img: HTMLImageElement; src: string; lastUsedMs: number }>();

  getDeck(assetId: string, src: string, isProxy: boolean): VideoDeck {
    const existing = this.decks.get(assetId);
    if (existing && existing.src === src) {
      existing.lastUsedMs = performance.now();
      return existing;
    }

    // If an active orig deck exists and a new GOP-8 proxy just became ready,
    // warm the proxy under a staging key so playback stays seamless until readyState >= 2!
    if (existing && isProxy && !existing.isProxy) {
      const stageKey = `${assetId}::proxy-stage`;
      let staging = this.decks.get(stageKey);
      if (!staging || staging.src !== src) {
        if (staging) this.disposeDeck(stageKey);
        staging = this.createDeck(stageKey, assetId, src, true);
        this.decks.set(stageKey, staging);
      }
      staging.lastUsedMs = performance.now();
      if (staging.video.readyState >= 2 && !staging.lastError) {
        // Atomic deck promotion once decoded frames are ready
        try {
          staging.video.currentTime = existing.video.currentTime;
        } catch {
          // ignore
        }
        this.disposeDeck(assetId);
        this.decks.delete(stageKey);
        staging.key = assetId;
        this.decks.set(assetId, staging);
        return staging;
      }
      existing.lastUsedMs = performance.now();
      return existing;
    }

    if (existing) {
      this.disposeDeck(assetId);
    }
    const created = this.createDeck(assetId, assetId, src, isProxy);
    this.decks.set(assetId, created);
    return created;
  }

  private createDeck(key: string, assetId: string, src: string, isProxy: boolean): VideoDeck {
    const video = document.createElement("video");
    video.preload = "auto";
    video.playsInline = true;
    video.muted = true; // Audio strictly handled by Web Audio DSP engine
    video.crossOrigin = "anonymous";
    video.src = src;

    const deck: VideoDeck = {
      key,
      assetId,
      src,
      isProxy,
      video,
      pendingSeekSec: null,
      lastSeekMs: 0,
      lastPlayAttemptMs: 0,
      lastUsedMs: performance.now(),
      lastError: null,
      ready: false,
    };

    const flushPendingSeek = () => {
      deck.ready = video.readyState >= 2;
      if (deck.pendingSeekSec !== null && video.readyState >= 1) {
        const target = Math.max(
          0,
          Number.isFinite(video.duration) && video.duration > 0
            ? Math.min(video.duration - 0.01, deck.pendingSeekSec)
            : deck.pendingSeekSec
        );
        deck.pendingSeekSec = null;
        if (Math.abs(video.currentTime - target) > 0.02) {
          try {
            video.currentTime = target;
            deck.lastSeekMs = performance.now();
          } catch {
            deck.pendingSeekSec = target;
          }
        }
      }
    };

    video.addEventListener("loadedmetadata", flushPendingSeek);
    video.addEventListener("loadeddata", flushPendingSeek);
    video.addEventListener("canplay", flushPendingSeek);
    video.addEventListener("error", () => {
      const code = video.error?.code ?? 0;
      deck.lastError =
        code === 3 || code === 4
          ? "Codec video belum siap diputar di browser; menunggu proxy H.264."
          : "Gagal memuat stream video.";
    });

    return deck;
  }

  syncDeck(
    deck: VideoDeck,
    targetSec: number,
    isPlaying: boolean,
    effectiveRate: number
  ): void {
    const v = deck.video;
    const nowMs = performance.now();
    deck.lastUsedMs = nowMs;
    const safeTarget = Math.max(
      0,
      Number.isFinite(v.duration) && v.duration > 0
        ? Math.min(v.duration - 0.01, targetSec)
        : targetSec
    );

    if (v.readyState < 1) {
      deck.pendingSeekSec = safeTarget;
    } else if (!v.seeking) {
      const drift = Math.abs(v.currentTime - safeTarget);
      const shouldSeek = isPlaying
        ? drift > 0.38 && nowMs - deck.lastSeekMs > 700
        : drift > 0.03;
      if (shouldSeek) {
        try {
          v.currentTime = safeTarget;
          deck.lastSeekMs = nowMs;
        } catch {
          deck.pendingSeekSec = safeTarget;
        }
      }
    }

    const clampedRate = Math.min(4, Math.max(0.25, Math.abs(effectiveRate)));
    if (Math.abs(v.playbackRate - clampedRate) > 0.01) {
      v.playbackRate = clampedRate;
    }
    v.muted = true;

    if (isPlaying && effectiveRate > 0) {
      if (v.paused && v.readyState >= 2 && nowMs - deck.lastPlayAttemptMs > 350) {
        deck.lastPlayAttemptMs = nowMs;
        v.play().catch(() => undefined);
      }
    } else if (!v.paused) {
      v.pause();
    }
  }

  pauseInactive(activeAssetIds: Set<string>): void {
    for (const deck of this.decks.values()) {
      if (!activeAssetIds.has(deck.assetId) && !deck.video.paused) {
        deck.video.pause();
      }
    }
  }

  preloadUpcoming(items: Array<{ assetId: string; src: string; isProxy: boolean; startSec: number }>): void {
    for (const item of items) {
      const deck = this.getDeck(item.assetId, item.src, item.isProxy);
      if (deck.video.readyState < 1) {
        deck.pendingSeekSec = item.startSec;
      }
    }
  }

  prune(keepAssetIds: Set<string>, maxDecks: number): void {
    if (this.decks.size <= maxDecks) return;
    const candidates = [...this.decks.values()]
      .filter((d) => !keepAssetIds.has(d.assetId))
      .sort((a, b) => a.lastUsedMs - b.lastUsedMs);

    while (this.decks.size > maxDecks && candidates.length > 0) {
      const victim = candidates.shift()!;
      this.disposeDeck(victim.key);
    }
  }

  getImage(assetId: string, src: string): HTMLImageElement {
    const existing = this.images.get(assetId);
    if (existing && existing.src === src) {
      existing.lastUsedMs = performance.now();
      return existing.img;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    this.images.set(assetId, { img, src, lastUsedMs: performance.now() });
    return img;
  }

  getActiveDeckCount(): number {
    return this.decks.size;
  }

  private disposeDeck(key: string): void {
    const deck = this.decks.get(key);
    if (!deck) return;
    this.decks.delete(key);
    try {
      deck.video.pause();
      deck.video.removeAttribute("src");
      deck.video.load();
    } catch {
      // ignore teardown errors
    }
  }

  disposeAsset(assetId: string): void {
    for (const [key, deck] of [...this.decks.entries()]) {
      if (deck.assetId === assetId) {
        this.disposeDeck(key);
      }
    }
    this.images.delete(assetId);
  }

  disposeAll(): void {
    for (const key of [...this.decks.keys()]) {
      this.disposeDeck(key);
    }
    this.images.clear();
  }
}

export const videoDeckPool = new VideoDeckPool();
