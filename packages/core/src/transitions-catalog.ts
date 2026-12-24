import type { TransitionType } from "./schema.js";

export type TransitionCategory = "halus" | "gerak" | "wipe" | "slice" | "dinamis";

export interface TransitionCatalogItem {
  type: Exclude<TransitionType, "none">;
  name: string;
  category: TransitionCategory;
  defaultDurationSec: number;
  defaultSfxId: string;
}

/**
 * Full catalog of 57 native FFmpeg 9.1 xfade transitions, each mapped to a CC0 SFX
 * from wyzowl/sfx-kit (assets/sfx/manifest.json).
 */
export const TRANSITION_CATALOG: TransitionCatalogItem[] = [
  // Halus (7)
  { type: "fade", name: "Cross Fade", category: "halus", defaultDurationSec: 0.35, defaultSfxId: "appear-dissolve" },
  { type: "dissolve", name: "Dissolve", category: "halus", defaultDurationSec: 0.4, defaultSfxId: "appear-dissolve" },
  { type: "fadeblack", name: "Fade Black", category: "halus", defaultDurationSec: 0.4, defaultSfxId: "whoosh-slow-soft" },
  { type: "fadegrays", name: "Fade Abu-Abu", category: "halus", defaultDurationSec: 0.4, defaultSfxId: "whoosh-slow-soft" },
  { type: "fadefast", name: "Fade Cepat", category: "halus", defaultDurationSec: 0.25, defaultSfxId: "swish-soft" },
  { type: "fadeslow", name: "Fade Lambat", category: "halus", defaultDurationSec: 0.6, defaultSfxId: "shimmer-short-soft" },
  { type: "fadewhite", name: "Flash White", category: "halus", defaultDurationSec: 0.25, defaultSfxId: "shimmer-short-sparkle" },

  // Gerak / Push / Slide / Cover / Reveal (17)
  { type: "smoothleft", name: "Whip Push Kiri", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "whoosh-fast-medium" },
  { type: "smoothright", name: "Whip Push Kanan", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "whoosh-fast-medium" },
  { type: "smoothup", name: "Whip Push Atas", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "whoosh-fast-soft" },
  { type: "smoothdown", name: "Whip Push Bawah", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "whoosh-fast-soft" },
  { type: "hblur", name: "Whip Blur", category: "gerak", defaultDurationSec: 0.3, defaultSfxId: "whoosh-fast-hard" },
  { type: "slideleft", name: "Slide Kiri", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-firm" },
  { type: "slideright", name: "Slide Kanan", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-firm" },
  { type: "slideup", name: "Slide Atas", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-soft" },
  { type: "slidedown", name: "Slide Bawah", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-soft" },
  { type: "coverleft", name: "Cover Kiri", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swish-medium" },
  { type: "coverright", name: "Cover Kanan", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swish-medium" },
  { type: "coverup", name: "Cover Atas", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swish-soft" },
  { type: "coverdown", name: "Cover Bawah", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swish-soft" },
  { type: "revealleft", name: "Reveal Kiri", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swipe-medium-firm" },
  { type: "revealright", name: "Reveal Kanan", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swipe-medium-firm" },
  { type: "revealup", name: "Reveal Atas", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-soft" },
  { type: "revealdown", name: "Reveal Bawah", category: "gerak", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-soft" },

  // Wipe (8)
  { type: "wipeleft", name: "Wipe Kiri", category: "wipe", defaultDurationSec: 0.35, defaultSfxId: "writing-wipe" },
  { type: "wiperight", name: "Wipe Kanan", category: "wipe", defaultDurationSec: 0.35, defaultSfxId: "writing-wipe" },
  { type: "wipeup", name: "Wipe Atas", category: "wipe", defaultDurationSec: 0.35, defaultSfxId: "swish-medium" },
  { type: "wipedown", name: "Wipe Bawah", category: "wipe", defaultDurationSec: 0.35, defaultSfxId: "swish-medium" },
  { type: "wipetl", name: "Wipe Kiri-Atas", category: "wipe", defaultDurationSec: 0.35, defaultSfxId: "swish-soft" },
  { type: "wipetr", name: "Wipe Kanan-Atas", category: "wipe", defaultDurationSec: 0.35, defaultSfxId: "swish-soft" },
  { type: "wipebl", name: "Wipe Kiri-Bawah", category: "wipe", defaultDurationSec: 0.35, defaultSfxId: "swish-soft" },
  { type: "wipebr", name: "Wipe Kanan-Bawah", category: "wipe", defaultDurationSec: 0.35, defaultSfxId: "swish-soft" },

  // Slice / Wind / Diagonal (12)
  { type: "hlslice", name: "Slice Kiri", category: "slice", defaultDurationSec: 0.35, defaultSfxId: "swish-hard" },
  { type: "hrslice", name: "Slice Kanan", category: "slice", defaultDurationSec: 0.35, defaultSfxId: "swish-hard" },
  { type: "vuslice", name: "Slice Atas", category: "slice", defaultDurationSec: 0.35, defaultSfxId: "swish-medium" },
  { type: "vdslice", name: "Slice Bawah", category: "slice", defaultDurationSec: 0.35, defaultSfxId: "swish-medium" },
  { type: "hlwind", name: "Angin Kiri", category: "slice", defaultDurationSec: 0.4, defaultSfxId: "whoosh-medium-soft" },
  { type: "hrwind", name: "Angin Kanan", category: "slice", defaultDurationSec: 0.4, defaultSfxId: "whoosh-medium-soft" },
  { type: "vuwind", name: "Angin Atas", category: "slice", defaultDurationSec: 0.4, defaultSfxId: "whoosh-medium-soft" },
  { type: "vdwind", name: "Angin Bawah", category: "slice", defaultDurationSec: 0.4, defaultSfxId: "whoosh-medium-soft" },
  { type: "diagtl", name: "Diagonal TL", category: "slice", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-firm" },
  { type: "diagtr", name: "Diagonal TR", category: "slice", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-firm" },
  { type: "diagbl", name: "Diagonal BL", category: "slice", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-firm" },
  { type: "diagbr", name: "Diagonal BR", category: "slice", defaultDurationSec: 0.35, defaultSfxId: "swipe-fast-firm" },

  // Dinamis (13)
  { type: "zoomin", name: "Zoom Punch", category: "dinamis", defaultDurationSec: 0.3, defaultSfxId: "move-zoom-in" },
  { type: "squeezeh", name: "Squeeze Horizontal", category: "dinamis", defaultDurationSec: 0.32, defaultSfxId: "reverse-whoosh-short-strong" },
  { type: "squeezev", name: "Squeeze Vertikal", category: "dinamis", defaultDurationSec: 0.32, defaultSfxId: "reverse-whoosh-short-soft" },
  { type: "circleopen", name: "Circle Open", category: "dinamis", defaultDurationSec: 0.4, defaultSfxId: "pop-medium-in" },
  { type: "circleclose", name: "Circle Close", category: "dinamis", defaultDurationSec: 0.4, defaultSfxId: "impact-deep-soft" },
  { type: "circlecrop", name: "Circle Crop", category: "dinamis", defaultDurationSec: 0.38, defaultSfxId: "move-zoom-out" },
  { type: "rectcrop", name: "Rect Crop", category: "dinamis", defaultDurationSec: 0.35, defaultSfxId: "mechanical-shutter-heavy" },
  { type: "vertopen", name: "Vertical Open", category: "dinamis", defaultDurationSec: 0.35, defaultSfxId: "whoosh-fast-soft" },
  { type: "vertclose", name: "Vertical Close", category: "dinamis", defaultDurationSec: 0.35, defaultSfxId: "impact-deep-soft" },
  { type: "horzopen", name: "Horizontal Open", category: "dinamis", defaultDurationSec: 0.35, defaultSfxId: "whoosh-fast-soft" },
  { type: "horzclose", name: "Horizontal Close", category: "dinamis", defaultDurationSec: 0.35, defaultSfxId: "impact-deep-soft" },
  { type: "radial", name: "Radial Spin", category: "dinamis", defaultDurationSec: 0.38, defaultSfxId: "move-spin" },
  { type: "distance", name: "Distance Warp", category: "dinamis", defaultDurationSec: 0.35, defaultSfxId: "reverse-whoosh-short-strong" },
  { type: "pixelize", name: "Pixelize Glitch", category: "dinamis", defaultDurationSec: 0.3, defaultSfxId: "digital-corrupt" },
];

export interface SfxCatalogEntry {
  id: string;
  label: string;
  category: string;
  fileName: string;
  durationSec: number;
  syncAtSec: number;
  syncMeets: string;
  sizeBytes: number;
  license: string;
  source: string;
}

export function getDefaultSfxIdForTransition(type: TransitionType): string {
  if (type === "none") return "whoosh-fast-medium";
  return TRANSITION_CATALOG.find((t) => t.type === type)?.defaultSfxId ?? "whoosh-fast-medium";
}
