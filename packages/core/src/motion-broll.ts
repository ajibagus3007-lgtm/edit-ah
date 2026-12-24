import { buildActiveCaptionBeats } from "./captions.js";
import type {
  CaptionPosition,
  CaptionStyleId,
  ColorLookId,
  EditAhProject,
  TransitionType,
  VideoFxId,
} from "./schema.js";
import { secondsToTicks, ticksToSeconds } from "./timebase.js";

export type MotionBrollCategory =
  | "kinetic-quote"
  | "data-chart"
  | "ui-mockup"
  | "checklist-framework"
  | "callout-annotation"
  | "chapter-title"
  | "abstract-bg"
  | "podcast-aid"
  | "product-promo"
  | "viral-hook";

export type MotionBrollMotionStyle =
  | "slide-up"
  | "pop-spring"
  | "wipe-reveal"
  | "zoom-drift"
  | "glitch-snap"
  | "type-reveal";

export interface MotionBrollPalette {
  bg: string;
  bg2: string;
  surface: string;
  primary: string;
  accent: string;
  text: string;
  muted: string;
}

export interface MotionBrollTemplate {
  id: string;
  name: string;
  category: MotionBrollCategory;
  layoutVariant: number; // 0..11
  motionStyle: MotionBrollMotionStyle;
  palette: MotionBrollPalette;
  defaultDurationSec: number;
  defaultHeadline: string;
  defaultSubtext: string;
  defaultMetric: string;
  defaultItems: string[];
  keywords: string[];
}

export interface MotionBrollCategoryMeta {
  id: MotionBrollCategory;
  label: string;
}

export const MOTION_BROLL_CATEGORIES: MotionBrollCategoryMeta[] = [
  { id: "kinetic-quote", label: "Quote" },
  { id: "data-chart", label: "Data" },
  { id: "ui-mockup", label: "UI" },
  { id: "checklist-framework", label: "List" },
  { id: "callout-annotation", label: "Callout" },
  { id: "chapter-title", label: "Chapter" },
  { id: "abstract-bg", label: "Abstrak" },
  { id: "podcast-aid", label: "Podcast" },
  { id: "product-promo", label: "Promo" },
  { id: "viral-hook", label: "Hook" },
];

const PALETTES: MotionBrollPalette[] = [
  // 0: EditAh Tangerine Obsidian
  { bg: "#111318", bg2: "#1C1F2A", surface: "#1E222E", primary: "#FF6B1A", accent: "#FFB703", text: "#FFFDF9", muted: "#A1A1AA" },
  // 1: Cyber Cyan Night
  { bg: "#08121E", bg2: "#0F2940", surface: "#102438", primary: "#22D3EE", accent: "#38BDF8", text: "#F0F9FF", muted: "#94A3B8" },
  // 2: Emerald Finance
  { bg: "#061A14", bg2: "#0B2E22", surface: "#0E2920", primary: "#22C55E", accent: "#A3E635", text: "#F0FDF4", muted: "#86EFAC" },
  // 3: Editorial Cream
  { bg: "#FFFDF9", bg2: "#F4EFE6", surface: "#FFFFFF", primary: "#FF6B1A", accent: "#111318", text: "#111318", muted: "#52525B" },
  // 4: Story Violet
  { bg: "#140B29", bg2: "#26124A", surface: "#1E1438", primary: "#A78BFA", accent: "#F472B6", text: "#F5F3FF", muted: "#C4B5FD" },
  // 5: Crimson Alert
  { bg: "#1F090B", bg2: "#3B1115", surface: "#2B1014", primary: "#EF4444", accent: "#FACC15", text: "#FEF2F2", muted: "#FCA5A5" },
  // 6: Espresso Warm
  { bg: "#1C1612", bg2: "#2E221A", surface: "#292019", primary: "#F59E0B", accent: "#FDE68A", text: "#FFFBEB", muted: "#D6C5B3" },
  // 7: Cobalt Studio
  { bg: "#0B1530", bg2: "#162A5A", surface: "#122147", primary: "#60A5FA", accent: "#FBBF24", text: "#EFF6FF", muted: "#93C5FD" },
  // 8: Sunset Coral
  { bg: "#240D19", bg2: "#42182B", surface: "#301422", primary: "#FB7185", accent: "#FDBA74", text: "#FFF1F2", muted: "#FECDD3" },
  // 9: Minimal Slate
  { bg: "#0F172A", bg2: "#1E293B", surface: "#182235", primary: "#E2E8F0", accent: "#FF6B1A", text: "#F8FAFC", muted: "#94A3B8" },
  // 10: Acid Gaming
  { bg: "#0B0E0A", bg2: "#182214", surface: "#141D11", primary: "#A3E635", accent: "#22D3EE", text: "#F7FEE7", muted: "#BEF264" },
  // 11: Paper Mint
  { bg: "#F2FBF7", bg2: "#E1F4EC", surface: "#FFFFFF", primary: "#0D9488", accent: "#111318", text: "#0F172A", muted: "#475569" },
];

const MOTION_STYLES: MotionBrollMotionStyle[] = [
  "slide-up",
  "pop-spring",
  "wipe-reveal",
  "zoom-drift",
  "glitch-snap",
  "type-reveal",
];

interface CategorySeed {
  category: MotionBrollCategory;
  prefix: string;
  names: string[];
  defaultDurationSec: number;
  defaultHeadline: string;
  defaultSubtext: string;
  defaultMetric: string;
  defaultItems: string[];
  keywords: string[];
  paletteOffset: number;
}

const CATEGORY_SEEDS: CategorySeed[] = [
  {
    category: "kinetic-quote",
    prefix: "kq",
    names: [
      "Tangerine Highlight",
      "Quote Editorial Krem",
      "Sorot Neon Cyan",
      "Kutipan Emas Malam",
      "Pita Violet Ekspresif",
      "Minimal Garis Tegas",
      "Poster Merah Bold",
      "Kopi Hangat Podcast",
      "Monokrom Studio",
      "Coral Estetik Vlog",
      "Split Kotak Kontras",
      "Mint Bersih Edukasi",
    ],
    defaultDurationSec: 3.0,
    defaultHeadline: "Konsisten ngalahkan bakat tiap hari.",
    defaultSubtext: "Catatan Kunci Kreator",
    defaultMetric: "\"01\"",
    defaultItems: ["Fokus pada proses", "Eksekusi cepat", "Evaluasi rutin"],
    keywords: ["rahasia", "penting", "kunci", "ingat", "prinsip", "quote", "kutipan", "katanya"],
    paletteOffset: 0,
  },
  {
    category: "data-chart",
    prefix: "dc",
    names: [
      "Bar Naik Emerald",
      "Counter Besar Tangerine",
      "Donut Progress Cyan",
      "Versus Sebelum Sesudah",
      "Statistik Saham Gelap",
      "Kartu Angka Krem",
      "Metrik Pertumbuhan Violet",
      "Grafik Cepat Merah",
      "Ring Persentase Emas",
      "KPI Tech Cobalt",
      "Perbandingan Coral",
      "Data Bersih Mint",
    ],
    defaultDurationSec: 3.2,
    defaultHeadline: "Pertumbuhan Penonton",
    defaultSubtext: "Perbandingan 30 hari terakhir",
    defaultMetric: "+320%",
    defaultItems: ["Bulan 1", "Bulan 2", "Bulan 3", "Bulan 4"],
    keywords: ["%", "persen", "juta", "ribu", "miliar", "kali", "rp", "$", "naik", "turun", "data", "angka", "statistik", "profit", "omzet"],
    paletteOffset: 2,
  },
  {
    category: "ui-mockup",
    prefix: "ui",
    names: [
      "Chat Bubble Modern",
      "Notifikasi Kaca Gelap",
      "Search Bar Ketik",
      "Kartu Komentar Viral",
      "DM Masuk Tangerine",
      "Pop-Up Tanya Jawab",
      "Thread Sosial Krem",
      "Alert Browser Tech",
      "Pesan Masuk Emerald",
      "Prompt AI Minimal",
      "Card Ulasan Bintang",
      "Poll Interaktif Violet",
    ],
    defaultDurationSec: 3.2,
    defaultHeadline: "Gimana cara mulai dari nol?",
    defaultSubtext: "Pertanyaan paling sering masuk",
    defaultMetric: "12.4K",
    defaultItems: ["Ada tips cepet?", "Mulai dari satu niche dulu", "Konsisten 30 hari!"],
    keywords: ["?", "kenapa", "gimana", "bagaimana", "pertanyaan", "tanya", "komen", "komentar", "chat", "dm", "cari", "search", "google"],
    paletteOffset: 1,
  },
  {
    category: "checklist-framework",
    prefix: "cl",
    names: [
      "Checklist 3 Langkah",
      "Pro vs Kontra Split",
      "Roadmap Bertingkat",
      "Poin Hijau Centang",
      "Kartu Langkah Krem",
      "Blueprint Tech Biru",
      "Daftar Cepat Tangerine",
      "Do & Don't Kontras",
      "Timeline Mini Violet",
      "Framework Bisnis Emas",
      "Urutan Eksekusi Coral",
      "Ringkasan Mint Rapi",
    ],
    defaultDurationSec: 3.5,
    defaultHeadline: "3 Langkah Eksekusi Cepat",
    defaultSubtext: "Checklist siap pakai hari ini",
    defaultMetric: "3 STEP",
    defaultItems: ["Tentukan topik utama", "Potong jeda & hook", "Tambah caption & SFX"],
    keywords: ["pertama", "kedua", "ketiga", "langkah", "tips", "cara", "step", "daftar", "list", "poin", "urutan", "tahap"],
    paletteOffset: 3,
  },
  {
    category: "callout-annotation",
    prefix: "ca",
    names: [
      "Stamp Tangerine Miring",
      "Kotak Fokus Panah",
      "Strip Peringatan Merah",
      "Catatan Insight Krem",
      "Highlight Kuning Tegas",
      "Sorot Neon Cyan",
      "Lencana Bukti Emerald",
      "Callout Sudut Cobalt",
      "Tag Rahasia Violet",
      "Garis Tunjuk Espresso",
      "Badge Coral Cepat",
      "Pin Informasi Mint",
    ],
    defaultDurationSec: 2.6,
    defaultHeadline: "Perhatikan Bagian Ini!",
    defaultSubtext: "Poin penting yang sering terlewat",
    defaultMetric: "FOKUS",
    defaultItems: ["Cek ulang ritme", "Jaga kontras teks"],
    keywords: ["perhatikan", "lihat", "hati-hati", "awas", "note", "catatan", "wajib", "highlight", "bukti", "detail"],
    paletteOffset: 5,
  },
  {
    category: "chapter-title",
    prefix: "ch",
    names: [
      "Letterbox Sinematik",
      "Angka Outline Besar",
      "Slash Diagonal Cepat",
      "REC Kamera VHS",
      "Bab Editorial Krem",
      "Judul Neon Tech",
      "Pita Bagian Tangerine",
      "Minimal Slate Title",
      "Frame Violet Drama",
      "Header Emas Dokumenter",
      "Pembuka Coral Vlog",
      "Card Segmen Mint",
    ],
    defaultDurationSec: 2.5,
    defaultHeadline: "Bagian 01: Pembuka",
    defaultSubtext: "Framework Lengkap Kreator",
    defaultMetric: "BAB 01",
    defaultItems: ["Intro", "Inti", "Penutup"],
    keywords: ["bagian", "chapter", "bab", "mulai", "intro", "pendahuluan", "lanjutan", "next", "berikutnya"],
    paletteOffset: 9,
  },
  {
    category: "abstract-bg",
    prefix: "ab",
    names: [
      "Gelombang Geometris",
      "Equalizer Studio",
      "Grid Perspektif Synth",
      "Cincin Pulse Tangerine",
      "Kartu Mengambang Krem",
      "Aura Violet Lembut",
      "Radar Cobalt Tech",
      "Garis Energi Acid",
      "Blob Coral Hangat",
      "Orbit Emas Espresso",
      "Minimal Noise Slate",
      "Spectrum Mint Modern",
    ],
    defaultDurationSec: 3.5,
    defaultHeadline: "Fokus Penuh",
    defaultSubtext: "Visual latar dinamis",
    defaultMetric: "LIVE",
    defaultItems: ["60 FPS", "CLEAN", "SMOOTH"],
    keywords: ["energi", "suasana", "vibe", "musik", "latar", "background", "fokus", "flow", "ritme"],
    paletteOffset: 4,
  },
  {
    category: "podcast-aid",
    prefix: "pc",
    names: [
      "Waveform Lower-Third",
      "Kartu Takeaway Tamu",
      "Timer Topik Ring",
      "Klip Hangat Espresso",
      "Banner Pembicara Tangerine",
      "Highlight Obrolan Krem",
      "Indikator Audio Cyan",
      "Segmen Diskusi Violet",
      "Poin Utama Slate",
      "Ringkasan Emas Studio",
      "Cue Host Cobalt",
      "Kutipan Obrolan Mint",
    ],
    defaultDurationSec: 3.4,
    defaultHeadline: "Inti Obrolan Episode",
    defaultSubtext: "Host & Tamu Spesial",
    defaultMetric: "EP. 12",
    defaultItems: ["Sudut pandang baru", "Pelajaran praktis"],
    keywords: ["podcast", "episode", "ngobrol", "obrolan", "cerita", "pengalaman", "tamu", "speaker", "host"],
    paletteOffset: 6,
  },
  {
    category: "product-promo",
    prefix: "pr",
    names: [
      "Rating 5 Bintang",
      "Flash Sale Pita",
      "Grid Fitur Produk",
      "Harga Diskon Tangerine",
      "Kartu Launch Krem",
      "Highlight Tech Cobalt",
      "Promo Akhir Pekan Merah",
      "Badge Terlaris Emas",
      "Showcase Violet Mewah",
      "Diskon Cepat Acid",
      "Review Coral Jujur",
      "Paket Hemat Mint",
    ],
    defaultDurationSec: 3.0,
    defaultHeadline: "Fitur Unggulan",
    defaultSubtext: "Siap pakai dalam hitungan detik",
    defaultMetric: "5.0 ★",
    defaultItems: ["Cepat & ringan", "Tanpa watermark", "Offline lokal"],
    keywords: ["produk", "diskon", "promo", "harga", "beli", "fitur", "review", "rating", "gratis", "hemat", "bonus", "cta"],
    paletteOffset: 8,
  },
  {
    category: "viral-hook",
    prefix: "vh",
    names: [
      "Breaking Ticker Merah",
      "Mitos vs Fakta Split",
      "Hook Slam Tangerine",
      "Jangan Lakukan Ini!",
      "Rahasia 3 Detik Violet",
      "Alarm Plot Twist Kuning",
      "Perbandingan Ekstrem Cyan",
      "Fakta Cepat Acid",
      "Stop Scroll Obsidian",
      "Kartu Debat Krem",
      "Headline Panas Coral",
      "Trik Praktis Emerald",
    ],
    defaultDurationSec: 2.6,
    defaultHeadline: "STOP! Jangan Lakukan Ini",
    defaultSubtext: "90% pemula masih terjebak",
    defaultMetric: "MITOS",
    defaultItems: ["Mitos: harus mahal", "Fakta: konsisten dulu"],
    keywords: ["vs", "daripada", "jangan", "mending", "mitos", "fakta", "stop", "salah", "kesalahan", "twist", "ternyata", "kaget"],
    paletteOffset: 5,
  },
];

export const MOTION_BROLL_CATALOG: MotionBrollTemplate[] = CATEGORY_SEEDS.flatMap((seed) =>
  seed.names.map((name, idx) => {
    const palette = PALETTES[(seed.paletteOffset + idx) % PALETTES.length];
    const motionStyle = MOTION_STYLES[idx % MOTION_STYLES.length];
    return {
      id: `${seed.prefix}-${String(idx + 1).padStart(2, "0")}`,
      name,
      category: seed.category,
      layoutVariant: idx,
      motionStyle,
      palette,
      defaultDurationSec: seed.defaultDurationSec,
      defaultHeadline: seed.defaultHeadline,
      defaultSubtext: seed.defaultSubtext,
      defaultMetric: seed.defaultMetric,
      defaultItems: [...seed.defaultItems],
      keywords: [...seed.keywords],
    };
  })
);

export function getMotionBrollTemplateById(id: string): MotionBrollTemplate | undefined {
  return MOTION_BROLL_CATALOG.find((t) => t.id === id);
}

export interface MotionBrollSuggestion {
  id: string;
  templateId: string;
  templateName: string;
  category: MotionBrollCategory;
  startTicks: number;
  durationTicks: number;
  headline: string;
  subtext: string;
  metric: string;
  items: string[];
  reason: string;
}

function extractMetricToken(text: string): string | null {
  const match = text.match(/(\+?-?\s*(?:rp\.?\s*|\$)?\d+(?:[.,]\d+)?\s*(?:%|juta|ribu|miliar|k|x|kali)?)/i);
  if (!match) return null;
  return match[1].trim().toUpperCase().slice(0, 12);
}

function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(" ");
  return `${words.slice(0, maxWords).join(" ")}...`;
}

/**
 * Analyzes timeline captions/transcript to suggest non-overlapping parametric Motion B-Roll clips.
 */
export function suggestMotionBrollFromTranscript(
  project: EditAhProject,
  maxSuggestions = 4
): MotionBrollSuggestion[] {
  const beats = buildActiveCaptionBeats(project);
  const minGapTicks = secondsToTicks(3.5);
  const results: MotionBrollSuggestion[] = [];

  if (beats.length > 0) {
    // Group beats into ~3.0s semantic windows
    const windows: Array<{ startTicks: number; endTicks: number; text: string }> = [];
    let curStart = beats[0].startTicks;
    let curEnd = beats[0].endTicks;
    let curWords: string[] = beats[0].words.map((w) => w.text);

    for (let i = 1; i < beats.length; i++) {
      const b = beats[i];
      if (ticksToSeconds(b.endTicks - curStart) <= 3.2 && curWords.length < 14) {
        curEnd = b.endTicks;
        curWords.push(...b.words.map((w) => w.text));
      } else {
        windows.push({ startTicks: curStart, endTicks: curEnd, text: curWords.join(" ") });
        curStart = b.startTicks;
        curEnd = b.endTicks;
        curWords = b.words.map((w) => w.text);
      }
    }
    windows.push({ startTicks: curStart, endTicks: curEnd, text: curWords.join(" ") });

    let lastEndTicks = -minGapTicks;
    let pickCounter = 0;

    for (const win of windows) {
      if (results.length >= maxSuggestions) break;
      if (win.startTicks < lastEndTicks + minGapTicks && results.length > 0) continue;

      const lower = win.text.toLowerCase();
      let category: MotionBrollCategory | null = null;
      let reason = "";
      let metric = "";

      const foundMetric = extractMetricToken(win.text);
      if (
        foundMetric &&
        (/\d+%|\bjuta\b|\bribu\b|\bmiliar\b|\bkali\b|\brp\b|\$|\bnaik\b|\bturun\b|\bdata\b|\bangka\b/i.test(
          lower
        ) ||
          /\d{2,}/.test(foundMetric))
      ) {
        category = "data-chart";
        metric = foundMetric;
        reason = `Menyebut angka/metrik (${foundMetric})`;
      } else if (/\b(pertama|kedua|ketiga|langkah|tips|cara|step|poin|urutan)\b/i.test(lower)) {
        category = "checklist-framework";
        reason = "Pola daftar / langkah";
      } else if (/\b(vs|daripada|jangan|mending|mitos|fakta|stop|salah|ternyata)\b/i.test(lower)) {
        category = "viral-hook";
        reason = "Kontras / hook perhatian";
      } else if (win.text.includes("?") || /\b(kenapa|gimana|bagaimana)\b/i.test(lower)) {
        category = "ui-mockup";
        reason = "Pertanyaan / interaksi UI";
      } else if (/\b(produk|diskon|promo|harga|beli|gratis|fitur|review|hemat)\b/i.test(lower)) {
        category = "product-promo";
        reason = "Sorotan produk / promo";
      } else if (/\b(rahasia|penting|kunci|ingat|prinsip)\b/i.test(lower)) {
        category = "kinetic-quote";
        reason = "Kalimat penekanan utama";
      } else if (win.startTicks < secondsToTicks(2.0) && results.length === 0) {
        category = "chapter-title";
        reason = "Pembuka video (0-2 detik)";
      }

      if (!category) continue;

      const candidates = MOTION_BROLL_CATALOG.filter((t) => t.category === category);
      const tpl = candidates[pickCounter % candidates.length] ?? MOTION_BROLL_CATALOG[0];
      pickCounter += 1;

      const durTicks = Math.max(
        secondsToTicks(2.4),
        Math.min(secondsToTicks(4.0), secondsToTicks(tpl.defaultDurationSec))
      );

      results.push({
        id: `sug-${results.length}-${win.startTicks}`,
        templateId: tpl.id,
        templateName: tpl.name,
        category: tpl.category,
        startTicks: win.startTicks,
        durationTicks: durTicks,
        headline: truncateWords(win.text, 7),
        subtext: reason,
        metric: metric || tpl.defaultMetric,
        items: tpl.defaultItems,
        reason,
      });
      lastEndTicks = win.startTicks + durTicks;
    }
  }

  // Fallback when no transcript exists yet: propose intro hook card at V1 start
  if (results.length === 0) {
    const mainTrack = project.tracks.find((t) => t.role === "main");
    const firstClip = mainTrack?.clips[0];
    if (firstClip) {
      const tpl = MOTION_BROLL_CATALOG.find((t) => t.id === "ch-01") ?? MOTION_BROLL_CATALOG[0];
      results.push({
        id: `sug-intro-0`,
        templateId: tpl.id,
        templateName: tpl.name,
        category: tpl.category,
        startTicks: firstClip.timelineStartTicks,
        durationTicks: Math.min(firstClip.durationTicks, secondsToTicks(2.5)),
        headline: project.title || tpl.defaultHeadline,
        subtext: "Judul pembuka otomatis",
        metric: tpl.defaultMetric,
        items: tpl.defaultItems,
        reason: "Belum ada transkrip, saran pembuka otomatis",
      });
    }
  }

  return results;
}

export interface CreatorStylePreset {
  id: string;
  name: string;
  builtIn?: boolean;
  captionStyleId: CaptionStyleId;
  captionFontFamily: string;
  captionPosition: CaptionPosition;
  transitionType: Exclude<TransitionType, "none">;
  transitionDurationSec: number;
  autoSfx: boolean;
  colorLookId: Exclude<ColorLookId, "custom">;
  videoFxId: VideoFxId;
  preferredBrollCategory: MotionBrollCategory;
}

export const BUILT_IN_CREATOR_STYLES: CreatorStylePreset[] = [
  {
    id: "builtin-viral-hormozi",
    name: "Reels Viral Hormozi",
    builtIn: true,
    captionStyleId: "hormozi-yellow",
    captionFontFamily: "Arial",
    captionPosition: "bottom-safe",
    transitionType: "smoothleft",
    transitionDurationSec: 0.3,
    autoSfx: true,
    colorLookId: "crisp-tech",
    videoFxId: "sharpen",
    preferredBrollCategory: "viral-hook",
  },
  {
    id: "builtin-edukasi-rapi",
    name: "Edukasi Rapi",
    builtIn: true,
    captionStyleId: "ali-soft-card",
    captionFontFamily: "Arial",
    captionPosition: "bottom-safe",
    transitionType: "fade",
    transitionDurationSec: 0.35,
    autoSfx: true,
    colorLookId: "natural",
    videoFxId: "none",
    preferredBrollCategory: "checklist-framework",
  },
  {
    id: "builtin-podcast-hangat",
    name: "Podcast Hangat",
    builtIn: true,
    captionStyleId: "podcast-warm",
    captionFontFamily: "Arial",
    captionPosition: "bottom-safe",
    transitionType: "dissolve",
    transitionDurationSec: 0.4,
    autoSfx: true,
    colorLookId: "warm-vlog",
    videoFxId: "film-grain",
    preferredBrollCategory: "podcast-aid",
  },
];
