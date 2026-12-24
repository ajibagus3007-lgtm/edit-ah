import { describe, expect, it } from "vitest";
import {
  CAPTION_STYLE_LIST,
  CAPTION_STYLE_PRESETS,
  createDefaultCaptionConfig,
  cssHexToAssBgr,
  FREE_GOOGLE_FONT_CATALOG,
  generateAssFromBeats,
  secondsToTicks,
} from "../src/index.js";

describe("@editah/core Fase 3 — 30 viral caption templates & kinetic ASS engine", () => {
  it("exposes 30 unique caption templates across 6 categories and preserves original 5 IDs", () => {
    expect(CAPTION_STYLE_LIST.length).toBe(30);
    const ids = new Set(CAPTION_STYLE_LIST.map((p) => p.id));
    expect(ids.size).toBe(30);
    for (const orig of ["capcut-pop", "karaoke-box", "clean-minimal", "bounce-bold", "glow-creator"]) {
      expect(ids.has(orig as keyof typeof CAPTION_STYLE_PRESETS)).toBe(true);
    }
    const cats = new Set(CAPTION_STYLE_LIST.map((p) => p.category));
    expect(cats.size).toBe(6);
  });

  it("converts rgba() CSS colors into inverted-alpha ASS &HAABBGGRR format", () => {
    const ass = cssHexToAssBgr("rgba(255, 253, 249, 0.92)");
    // 1 - 0.92 = 0.08 -> ~20 = 0x14; BGR = F9FDFF
    expect(ass).toBe("&H14F9FDFF");
  });

  it("emits kinetic ASS tags for slam, bounce, sweep, and fade animations", () => {
    const beats = [
      {
        id: "b1",
        startTicks: 0,
        endTicks: secondsToTicks(1.2),
        words: [
          { id: "w1", text: "Halo", startTicks: 0, endTicks: secondsToTicks(0.5) },
          { id: "w2", text: "Kreator", startTicks: secondsToTicks(0.5), endTicks: secondsToTicks(1.2) },
        ],
      },
    ];
    const base = createDefaultCaptionConfig();

    const sweep = generateAssFromBeats(beats, { ...base, ...CAPTION_STYLE_PRESETS["karaoke-sweep"], styleId: "karaoke-sweep" }, 1080, 1920);
    expect(sweep).toContain("\\kf50");

    const slam = generateAssFromBeats(beats, { ...base, ...CAPTION_STYLE_PRESETS["one-word-slam"], styleId: "one-word-slam" }, 1080, 1920);
    expect(slam).toContain("\\fscx132\\fscy132");

    const bounce = generateAssFromBeats(beats, { ...base, ...CAPTION_STYLE_PRESETS["hormozi-green"], styleId: "hormozi-green" }, 1080, 1920);
    expect(bounce).toContain("\\fscx92\\fscy120");

    const fade = generateAssFromBeats(beats, { ...base, ...CAPTION_STYLE_PRESETS["whisper-fade"], styleId: "whisper-fade" }, 1080, 1920);
    expect(fade).toContain("\\fad(85,55)");

    const cream = generateAssFromBeats(beats, { ...base, ...CAPTION_STYLE_PRESETS["ali-soft-card"], styleId: "ali-soft-card" }, 1080, 1920);
    expect(cream).toContain("&H14F9FDFF");
  });

  it("exposes 6 free OFL-1.1 Google Fonts with raw static TTF URLs", () => {
    expect(FREE_GOOGLE_FONT_CATALOG.length).toBe(6);
    for (const f of FREE_GOOGLE_FONT_CATALOG) {
      expect(f.license).toBe("OFL-1.1");
      expect(f.url.startsWith("https://raw.githubusercontent.com/google/fonts/")).toBe(true);
      expect(f.fileName.endsWith(".ttf")).toBe(true);
    }
  });
});
