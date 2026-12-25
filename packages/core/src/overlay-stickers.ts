import type {
  GraphicOverlayItem,
  OverlayInOutAnimation,
  OverlayLoopAnimation,
} from "./schema.js";

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export const OVERLAY_IN_OUT_ANIMATIONS: Array<{ id: OverlayInOutAnimation; label: string }> = [
  { id: "none", label: "Tidak Ada" },
  { id: "fade", label: "Soft Fade" },
  { id: "pop-bounce", label: "Pop Bounce" },
  { id: "elastic", label: "Elastic Snap" },
  { id: "heavy-drop", label: "Heavy Drop" },
  { id: "slide-left", label: "Slide Kiri" },
  { id: "slide-right", label: "Slide Kanan" },
  { id: "slide-up", label: "Slide Naik" },
  { id: "slide-down", label: "Slide Turun" },
  { id: "zoom-in", label: "Zoom In" },
  { id: "zoom-out", label: "Zoom Out" },
  { id: "slam", label: "Slam Impact" },
  { id: "typewriter", label: "Typewriter" },
  { id: "blur-focus", label: "Blur Focus" },
  { id: "glitch-snap", label: "Glitch Snap" },
  { id: "flip-3d", label: "3D Flip" },
  { id: "wipe-linear", label: "Linear Wipe" },
  { id: "word-pop", label: "Word Pop" },
];

export const OVERLAY_LOOP_ANIMATIONS: Array<{ id: OverlayLoopAnimation; label: string }> = [
  { id: "static", label: "Static" },
  { id: "pulse", label: "Pulse" },
  { id: "float", label: "Float" },
  { id: "wave", label: "Wave" },
  { id: "beat", label: "Beat" },
  { id: "shimmer", label: "Shimmer" },
  { id: "glow", label: "Glow" },
  { id: "shake", label: "Shake" },
  { id: "swing", label: "Swing" },
  { id: "flicker", label: "Flicker" },
  { id: "chroma", label: "Chroma" },
  { id: "rgb", label: "RGB Cycle" },
];

export type StickerCategory = "social" | "engage" | "badge" | "creator" | "arrow" | "motion";

export interface StickerPreset {
  id: string;
  name: string;
  category: StickerCategory;
  defaultText: string;
  glyph: string;
  shape: "pill" | "badge" | "ring" | "arrow" | "star" | "eq";
  bgColor: string;
  accentColor: string;
  textColor: string;
  defaultIn: OverlayInOutAnimation;
  defaultLoop: OverlayLoopAnimation;
  widthPct: number;
}

export const STICKER_CATALOG: StickerPreset[] = [
  {
    id: "sub-btn",
    name: "Subscribe",
    category: "social",
    defaultText: "SUBSCRIBE",
    glyph: "SUB",
    shape: "pill",
    bgColor: "#DC2626",
    accentColor: "#FFFDF9",
    textColor: "#FFFDF9",
    defaultIn: "pop-bounce",
    defaultLoop: "pulse",
    widthPct: 36,
  },
  {
    id: "sub-bell",
    name: "Subscribe + Bell",
    category: "social",
    defaultText: "SUBSCRIBE",
    glyph: "BELL",
    shape: "pill",
    bgColor: "#B91C1C",
    accentColor: "#FBBF24",
    textColor: "#FFFDF9",
    defaultIn: "elastic",
    defaultLoop: "swing",
    widthPct: 38,
  },
  {
    id: "yt-play",
    name: "YouTube Play",
    category: "social",
    defaultText: "PLAY",
    glyph: "PLAY",
    shape: "badge",
    bgColor: "#EF4444",
    accentColor: "#FFFFFF",
    textColor: "#FFFFFF",
    defaultIn: "zoom-in",
    defaultLoop: "beat",
    widthPct: 26,
  },
  {
    id: "follow-cta",
    name: "+ Follow",
    category: "social",
    defaultText: "+ FOLLOW",
    glyph: "ADD",
    shape: "pill",
    bgColor: "#FF6B1A",
    accentColor: "#111318",
    textColor: "#111318",
    defaultIn: "slide-up",
    defaultLoop: "pulse",
    widthPct: 32,
  },
  {
    id: "like-thumb",
    name: "Like",
    category: "engage",
    defaultText: "LIKE",
    glyph: "UP",
    shape: "pill",
    bgColor: "#2563EB",
    accentColor: "#FFFFFF",
    textColor: "#FFFFFF",
    defaultIn: "pop-bounce",
    defaultLoop: "float",
    widthPct: 28,
  },
  {
    id: "heart-burst",
    name: "Heart Burst",
    category: "engage",
    defaultText: "LOVE",
    glyph: "HEART",
    shape: "badge",
    bgColor: "#E11D48",
    accentColor: "#FFF1F2",
    textColor: "#FFF1F2",
    defaultIn: "elastic",
    defaultLoop: "beat",
    widthPct: 26,
  },
  {
    id: "share-arrow",
    name: "Share",
    category: "engage",
    defaultText: "SHARE",
    glyph: "SHARE",
    shape: "pill",
    bgColor: "#0D9488",
    accentColor: "#FFFFFF",
    textColor: "#FFFFFF",
    defaultIn: "slide-right",
    defaultLoop: "wave",
    widthPct: 28,
  },
  {
    id: "comment-bubble",
    name: "Comment",
    category: "engage",
    defaultText: "KOMEN",
    glyph: "MSG",
    shape: "pill",
    bgColor: "#4F46E5",
    accentColor: "#FFFFFF",
    textColor: "#FFFFFF",
    defaultIn: "pop-bounce",
    defaultLoop: "float",
    widthPct: 30,
  },
  {
    id: "bookmark-save",
    name: "Save",
    category: "engage",
    defaultText: "SIMPAN",
    glyph: "SAVE",
    shape: "pill",
    bgColor: "#D97706",
    accentColor: "#111318",
    textColor: "#111318",
    defaultIn: "slide-up",
    defaultLoop: "pulse",
    widthPct: 28,
  },
  {
    id: "live-badge",
    name: "LIVE",
    category: "badge",
    defaultText: "LIVE",
    glyph: "DOT",
    shape: "pill",
    bgColor: "#DC2626",
    accentColor: "#FFFFFF",
    textColor: "#FFFFFF",
    defaultIn: "fade",
    defaultLoop: "flicker",
    widthPct: 22,
  },
  {
    id: "breaking-tag",
    name: "BREAKING",
    category: "badge",
    defaultText: "BREAKING",
    glyph: "WARN",
    shape: "badge",
    bgColor: "#991B1B",
    accentColor: "#FEF08A",
    textColor: "#FEF08A",
    defaultIn: "slam",
    defaultLoop: "shimmer",
    widthPct: 36,
  },
  {
    id: "new-badge",
    name: "NEW",
    category: "badge",
    defaultText: "NEW",
    glyph: "NEW",
    shape: "badge",
    bgColor: "#16A34A",
    accentColor: "#052E16",
    textColor: "#052E16",
    defaultIn: "pop-bounce",
    defaultLoop: "pulse",
    widthPct: 22,
  },
  {
    id: "verified-check",
    name: "Verified",
    category: "badge",
    defaultText: "VERIFIED",
    glyph: "CHECK",
    shape: "pill",
    bgColor: "#0284C7",
    accentColor: "#FFFFFF",
    textColor: "#FFFFFF",
    defaultIn: "zoom-in",
    defaultLoop: "glow",
    widthPct: 30,
  },
  {
    id: "rec-dot",
    name: "REC",
    category: "badge",
    defaultText: "REC",
    glyph: "REC",
    shape: "pill",
    bgColor: "#18181B",
    accentColor: "#EF4444",
    textColor: "#EF4444",
    defaultIn: "fade",
    defaultLoop: "flicker",
    widthPct: 20,
  },
  {
    id: "trending-1",
    name: "TRENDING #1",
    category: "creator",
    defaultText: "TRENDING #1",
    glyph: "TOP",
    shape: "pill",
    bgColor: "#CA8A04",
    accentColor: "#111318",
    textColor: "#111318",
    defaultIn: "slide-left",
    defaultLoop: "shimmer",
    widthPct: 40,
  },
  {
    id: "discount-50",
    name: "50% OFF",
    category: "creator",
    defaultText: "50% OFF",
    glyph: "TAG",
    shape: "badge",
    bgColor: "#EA580C",
    accentColor: "#FFFDF9",
    textColor: "#FFFDF9",
    defaultIn: "slam",
    defaultLoop: "shake",
    widthPct: 30,
  },
  {
    id: "fact-check",
    name: "FACT CHECK",
    category: "creator",
    defaultText: "FACT CHECK",
    glyph: "OK",
    shape: "badge",
    bgColor: "#047857",
    accentColor: "#ECFDF5",
    textColor: "#ECFDF5",
    defaultIn: "slide-up",
    defaultLoop: "static",
    widthPct: 36,
  },
  {
    id: "pro-tip",
    name: "PRO TIP",
    category: "creator",
    defaultText: "PRO TIP",
    glyph: "TIP",
    shape: "pill",
    bgColor: "#6D28D9",
    accentColor: "#F5F3FF",
    textColor: "#F5F3FF",
    defaultIn: "pop-bounce",
    defaultLoop: "float",
    widthPct: 30,
  },
  {
    id: "part-01",
    name: "PART 01",
    category: "creator",
    defaultText: "PART 01",
    glyph: "PART",
    shape: "badge",
    bgColor: "#111318",
    accentColor: "#FFB703",
    textColor: "#FFB703",
    defaultIn: "wipe-linear",
    defaultLoop: "static",
    widthPct: 28,
  },
  {
    id: "red-circle",
    name: "Lingkaran Fokus",
    category: "arrow",
    defaultText: "",
    glyph: "RING",
    shape: "ring",
    bgColor: "transparent",
    accentColor: "#EF4444",
    textColor: "#EF4444",
    defaultIn: "zoom-in",
    defaultLoop: "pulse",
    widthPct: 28,
  },
  {
    id: "arrow-right",
    name: "Panah Kanan",
    category: "arrow",
    defaultText: "",
    glyph: "ARROW",
    shape: "arrow",
    bgColor: "transparent",
    accentColor: "#FFB703",
    textColor: "#FFB703",
    defaultIn: "slide-left",
    defaultLoop: "wave",
    widthPct: 26,
  },
  {
    id: "sparkles-fx",
    name: "Sparkles",
    category: "motion",
    defaultText: "",
    glyph: "STAR",
    shape: "star",
    bgColor: "transparent",
    accentColor: "#FDE047",
    textColor: "#FDE047",
    defaultIn: "pop-bounce",
    defaultLoop: "shimmer",
    widthPct: 22,
  },
  {
    id: "countdown-321",
    name: "3-2-1 GO!",
    category: "motion",
    defaultText: "3-2-1 GO!",
    glyph: "GO",
    shape: "badge",
    bgColor: "#0F172A",
    accentColor: "#38BDF8",
    textColor: "#38BDF8",
    defaultIn: "slam",
    defaultLoop: "beat",
    widthPct: 32,
  },
  {
    id: "mini-eq",
    name: "Mini EQ",
    category: "motion",
    defaultText: "",
    glyph: "EQ",
    shape: "eq",
    bgColor: "#111318",
    accentColor: "#22C55E",
    textColor: "#22C55E",
    defaultIn: "fade",
    defaultLoop: "beat",
    widthPct: 28,
  },
];

export function getStickerPresetById(id?: string): StickerPreset | undefined {
  if (!id) return undefined;
  return STICKER_CATALOG.find((s) => s.id === id);
}

export interface EvaluatedOverlayAnim {
  txPct: number;
  tyPct: number;
  scale: number;
  rotationDeg: number;
  opacity: number;
  blurPx: number;
  hueShiftDeg: number;
  revealRatio: number;
  flipYDeg: number;
}

function easeOutCubic(p: number): number {
  return 1 - Math.pow(1 - p, 3);
}

function easeOutBack(p: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
}

function easeOutElastic(p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  return Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
}

function applySingleTransition(
  mode: OverlayInOutAnimation,
  p: number, // 0 = hidden/start, 1 = resting/fully visible
  state: EvaluatedOverlayAnim
): void {
  if (mode === "none" || p >= 1) return;
  const inv = 1 - p;
  const ease = easeOutCubic(p);

  switch (mode) {
    case "fade":
      state.opacity *= ease;
      break;
    case "pop-bounce":
      state.scale *= Math.max(0.05, easeOutBack(p));
      state.opacity *= Math.min(1, p * 2.5);
      break;
    case "elastic":
      state.scale *= Math.max(0.05, easeOutElastic(p));
      state.opacity *= Math.min(1, p * 2.8);
      break;
    case "heavy-drop":
      state.tyPct -= 40 * Math.pow(inv, 2);
      state.scale *= 1 + 0.12 * inv;
      state.opacity *= Math.min(1, p * 2.2);
      break;
    case "slide-left":
      state.txPct += 35 * (1 - ease);
      state.opacity *= Math.min(1, p * 1.8);
      break;
    case "slide-right":
      state.txPct -= 35 * (1 - ease);
      state.opacity *= Math.min(1, p * 1.8);
      break;
    case "slide-up":
      state.tyPct += 35 * (1 - ease);
      state.opacity *= Math.min(1, p * 1.8);
      break;
    case "slide-down":
      state.tyPct -= 35 * (1 - ease);
      state.opacity *= Math.min(1, p * 1.8);
      break;
    case "zoom-in":
      state.scale *= 0.45 + 0.55 * ease;
      state.opacity *= ease;
      break;
    case "zoom-out":
      state.scale *= 1.55 - 0.55 * ease;
      state.opacity *= ease;
      break;
    case "slam":
      state.scale *= 1 + 0.8 * Math.pow(inv, 2);
      state.opacity *= Math.min(1, p * 3.0);
      break;
    case "typewriter":
      state.revealRatio = Math.min(state.revealRatio, Math.max(0.05, p));
      break;
    case "blur-focus":
      state.blurPx = Math.max(state.blurPx, 10 * (1 - ease));
      state.opacity *= Math.min(1, p * 1.6);
      break;
    case "glitch-snap": {
      const step = Math.floor(p * 6);
      const jitter = step % 2 === 0 ? 1 : -1;
      state.txPct += jitter * 6 * (1 - p);
      state.hueShiftDeg += jitter * 45 * (1 - p);
      state.opacity *= p < 0.1 ? 0.25 : 1;
      break;
    }
    case "flip-3d":
      state.flipYDeg += 90 * (1 - ease);
      state.opacity *= Math.min(1, p * 2);
      break;
    case "wipe-linear":
      state.revealRatio = Math.min(state.revealRatio, ease);
      break;
    case "word-pop":
      state.scale *= 0.7 + 0.3 * easeOutBack(p);
      state.tyPct += 8 * (1 - ease);
      state.opacity *= Math.min(1, p * 2.4);
      break;
  }
}

export function evaluateOverlayAnimationAtTime(
  ov: GraphicOverlayItem,
  localSec: number,
  durSec: number
): EvaluatedOverlayAnim {
  const safeDur = Math.max(0.1, durSec);
  const safeLocal = clamp(localSec, 0, safeDur);
  const animDur = Math.min(safeDur * 0.45, clamp(ov.animDurationSec ?? 0.45, 0.15, 1.5));

  const state: EvaluatedOverlayAnim = {
    txPct: 0,
    tyPct: 0,
    scale: 1,
    rotationDeg: ov.rotationDeg ?? 0,
    opacity: clamp(ov.opacity ?? 1, 0, 1),
    blurPx: 0,
    hueShiftDeg: 0,
    revealRatio: 1,
    flipYDeg: 0,
  };

  const inMode = ov.inAnimation ?? "none";
  const outMode = ov.outAnimation ?? "none";
  const loopMode = ov.loopAnimation ?? "static";

  if (inMode !== "none" && safeLocal < animDur) {
    applySingleTransition(inMode, clamp(safeLocal / animDur, 0, 1), state);
  }
  if (outMode !== "none" && safeLocal > safeDur - animDur) {
    applySingleTransition(outMode, clamp((safeDur - safeLocal) / animDur, 0, 1), state);
  }

  const t = safeLocal;
  switch (loopMode) {
    case "pulse":
      state.scale *= 1 + 0.06 * Math.sin(t * Math.PI * 2.5);
      break;
    case "float":
      state.tyPct += Math.sin(t * Math.PI * 1.4) * 3.2;
      break;
    case "wave":
      state.txPct += Math.sin(t * Math.PI * 2) * 2.8;
      state.tyPct += Math.cos(t * Math.PI * 2) * 1.6;
      break;
    case "beat": {
      const pulse = Math.pow(Math.abs(Math.sin(t * Math.PI * 2)), 4);
      state.scale *= 1 + 0.1 * pulse;
      break;
    }
    case "shimmer":
      state.opacity *= 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(t * Math.PI * 4));
      break;
    case "glow":
      state.scale *= 1 + 0.03 * Math.sin(t * Math.PI * 2);
      state.opacity *= 0.9 + 0.1 * Math.sin(t * Math.PI * 3);
      break;
    case "shake":
      state.txPct += Math.sin(t * 28) * 1.4;
      state.tyPct += Math.cos(t * 24) * 0.9;
      break;
    case "swing":
      state.rotationDeg += Math.sin(t * Math.PI * 2.2) * 6;
      break;
    case "flicker":
      state.opacity *= Math.sin(t * 17) > -0.65 ? 1 : 0.45;
      break;
    case "chroma":
      state.hueShiftDeg += Math.sin(t * Math.PI * 2) * 24;
      break;
    case "rgb":
      state.hueShiftDeg += (t * 90) % 360;
      break;
    case "static":
    default:
      break;
  }

  state.opacity = clamp(state.opacity, 0, 1);
  return state;
}
