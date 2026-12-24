import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  BUILT_IN_CREATOR_STYLES,
  CAPTION_STYLE_PRESETS,
  COLOR_LOOK_PRESETS,
  createDefaultProject,
  MOTION_BROLL_CATALOG,
  MOTION_BROLL_CATEGORIES,
  secondsToTicks,
  setAssetTranscript,
  suggestMotionBrollFromTranscript,
  TRANSITION_CATALOG,
} from "../src/index.js";

describe("@editah/core Fase 4 — 120-style Motion B-Roll, transcript auto-suggest & creator presets", () => {
  it("contains exactly 120 unique motion B-roll templates (12 per category across 10 categories)", () => {
    expect(MOTION_BROLL_CATALOG).toHaveLength(120);
    expect(MOTION_BROLL_CATEGORIES).toHaveLength(10);

    const uniqueIds = new Set(MOTION_BROLL_CATALOG.map((t) => t.id));
    expect(uniqueIds.size).toBe(120);

    for (const cat of MOTION_BROLL_CATEGORIES) {
      const count = MOTION_BROLL_CATALOG.filter((t) => t.category === cat.id).length;
      expect(count).toBe(12);
    }
  });

  it("extracts real transcript cues into non-overlapping data-chart and checklist suggestions", () => {
    let project = createDefaultProject("B-Roll Test");
    const asset = {
      id: "vid-br",
      name: "talk.mp4",
      kind: "video" as const,
      durationTicks: secondsToTicks(16),
      width: 1080,
      height: 1920,
      fps: 30,
      isVfr: false,
      hasAudio: true,
      sizeBytes: 1000,
      hasProxy: false,
      proxyStatus: "none" as const,
      createdAt: new Date().toISOString(),
    };
    project = addAssetToTimeline(project, asset).project;

    const words = [
      { id: "w1", text: "Omzet", startTicks: secondsToTicks(0.2), endTicks: secondsToTicks(0.6), confidence: 0.99, status: "keep" as const, segmentId: "s1" },
      { id: "w2", text: "naik", startTicks: secondsToTicks(0.6), endTicks: secondsToTicks(0.9), confidence: 0.99, status: "keep" as const, segmentId: "s1" },
      { id: "w3", text: "300%", startTicks: secondsToTicks(0.9), endTicks: secondsToTicks(1.4), confidence: 0.99, status: "keep" as const, segmentId: "s1" },
      { id: "w4", text: "Langkah", startTicks: secondsToTicks(8.0), endTicks: secondsToTicks(8.5), confidence: 0.99, status: "keep" as const, segmentId: "s2" },
      { id: "w5", text: "pertama", startTicks: secondsToTicks(8.5), endTicks: secondsToTicks(9.0), confidence: 0.99, status: "keep" as const, segmentId: "s2" },
      { id: "w6", text: "mulai", startTicks: secondsToTicks(9.0), endTicks: secondsToTicks(9.5), confidence: 0.99, status: "keep" as const, segmentId: "s2" },
    ];

    project = setAssetTranscript(project, {
      assetId: asset.id,
      language: "id",
      provider: "whisper-local",
      updatedAt: new Date().toISOString(),
      segments: [
        { id: "s1", startTicks: secondsToTicks(0.2), endTicks: secondsToTicks(1.5), energyScore: 0.9, kind: "speech" },
        { id: "s2", startTicks: secondsToTicks(8.0), endTicks: secondsToTicks(9.6), energyScore: 0.9, kind: "speech" },
      ],
      words,
    });

    const suggestions = suggestMotionBrollFromTranscript(project, 4);
    expect(suggestions.length).toBeGreaterThanOrEqual(2);
    expect(suggestions[0].category).toBe("data-chart");
    expect(suggestions[0].metric).toContain("300%");
    expect(suggestions[1].category).toBe("checklist-framework");
    expect(suggestions[1].startTicks).toBeGreaterThan(suggestions[0].startTicks + suggestions[0].durationTicks);
  });

  it("validates built-in creator presets against registered caption, transition, and color catalogs", () => {
    const trSet = new Set(TRANSITION_CATALOG.map((t) => t.type));
    for (const style of BUILT_IN_CREATOR_STYLES) {
      expect(CAPTION_STYLE_PRESETS[style.captionStyleId]).toBeDefined();
      expect(trSet.has(style.transitionType)).toBe(true);
      expect(COLOR_LOOK_PRESETS[style.colorLookId]).toBeDefined();
    }
  });
});
