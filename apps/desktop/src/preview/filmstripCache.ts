export const FILMSTRIP_FRAME_W = 80;
export const FILMSTRIP_FRAME_H = 45;

export interface FilmstripEntry {
  img: HTMLImageElement;
  frameCount: number;
}

interface InternalEntry {
  status: "loading" | "ready" | "error";
  img?: HTMLImageElement;
  frameCount: number;
  listeners: Set<() => void>;
}

/**
 * Lightweight lazy sprite cache for real video clip thumbnails on the timeline.
 */
class FilmstripCache {
  private entries = new Map<string, InternalEntry>();

  getStrip(assetId: string, onLoaded?: () => void): FilmstripEntry | null {
    const existing = this.entries.get(assetId);
    if (existing) {
      if (existing.status === "ready" && existing.img) {
        return { img: existing.img, frameCount: existing.frameCount };
      }
      if (existing.status === "loading" && onLoaded) {
        existing.listeners.add(onLoaded);
      }
      return null;
    }

    const entry: InternalEntry = {
      status: "loading",
      frameCount: 0,
      listeners: new Set(),
    };
    if (onLoaded) entry.listeners.add(onLoaded);
    this.entries.set(assetId, entry);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const count = Math.max(1, Math.round(img.naturalWidth / FILMSTRIP_FRAME_W));
      entry.status = "ready";
      entry.img = img;
      entry.frameCount = count;
      const cbs = [...entry.listeners];
      entry.listeners.clear();
      for (const cb of cbs) cb();
    };
    img.onerror = () => {
      entry.status = "error";
      entry.listeners.clear();
    };
    img.src = `/api/media/filmstrip/${encodeURIComponent(assetId)}`;
    return null;
  }

  evictAsset(assetId: string): void {
    this.entries.delete(assetId);
  }

  clearAll(): void {
    this.entries.clear();
  }
}

export const filmstripCache = new FilmstripCache();
