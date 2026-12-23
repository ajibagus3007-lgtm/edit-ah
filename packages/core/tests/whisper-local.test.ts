import { describe, expect, it } from "vitest";
import {
  mergeManualTranscriptEdits,
  parseWhisperCppJsonToTranscript,
} from "../src/rough-cut.js";
import { secondsToTicks } from "../src/timebase.js";

describe("@editah/core whisper.cpp parser & manual edit merge", () => {
  it("parses whisper-cli -ojf JSON, strips special tokens, merges subwords, and keeps monotonic ticks", () => {
    const raw = {
      transcription: [
        {
          offsets: { from: 0, to: 1800 },
          text: " Halo EditAh!",
          tokens: [
            { text: "[_BEG_]", offsets: { from: 0, to: 0 }, p: 0.99 },
            { text: " Ha", offsets: { from: 100, to: 300 }, p: 0.92 },
            { text: "lo", offsets: { from: 300, to: 520 }, p: 0.96 },
            { text: " Edit", offsets: { from: 600, to: 1000 }, p: 0.88 },
            { text: "Ah", offsets: { from: 1000, to: 1300 }, p: 0.91 },
            { text: "!", offsets: { from: 1300, to: 1450 }, p: 0.95 },
            { text: "[_TT_90]", offsets: { from: 1800, to: 1800 }, p: 0.99 },
          ],
        },
        {
          offsets: { from: 2500, to: 3500 },
          text: " [BLANK_AUDIO]",
          tokens: [{ text: "[BLANK_AUDIO]", offsets: { from: 2500, to: 3500 }, p: 0.99 }],
        },
        {
          offsets: { from: 4000, to: 5200 },
          text: " video cepat",
          tokens: [],
        },
      ],
    };

    const tr = parseWhisperCppJsonToTranscript(raw, "asset-1", "id");
    expect(tr.provider).toBe("whisper-local");
    expect(tr.language).toBe("id");
    expect(tr.words.map((w) => w.text)).toEqual(["Halo", "EditAh!", "video", "cepat"]);

    // Verify strictly monotonic timestamps
    for (let i = 0; i < tr.words.length; i++) {
      expect(tr.words[i].endTicks).toBeGreaterThan(tr.words[i].startTicks);
      if (i > 0) {
        expect(tr.words[i].startTicks).toBeGreaterThanOrEqual(tr.words[i - 1].endTicks);
      }
    }

    // Leading silence + speech + middle silence + speech
    expect(tr.segments.some((s) => s.kind === "silence")).toBe(true);
    expect(tr.segments.filter((s) => s.kind === "speech")).toHaveLength(2);
  });

  it("preserves manually edited word text and cut-manual status across re-transcription", () => {
    const previous = {
      assetId: "asset-1",
      language: "id" as const,
      provider: "whisper-local" as const,
      updatedAt: "2026-12-23T00:00:00.000Z",
      segments: [],
      words: [
        {
          id: "old-1",
          text: "EditAh!",
          startTicks: secondsToTicks(0.5),
          endTicks: secondsToTicks(1.1),
          confidence: 0.9,
          status: "keep" as const,
          segmentId: "s1",
          manuallyEdited: true,
        },
        {
          id: "old-2",
          text: "eee",
          startTicks: secondsToTicks(1.2),
          endTicks: secondsToTicks(1.6),
          confidence: 0.8,
          status: "cut-manual" as const,
          reason: "Dipotong manual",
          segmentId: "s1",
        },
      ],
    };

    const fresh = {
      assetId: "asset-1",
      language: "id" as const,
      provider: "whisper-local" as const,
      updatedAt: "2026-12-23T01:00:00.000Z",
      segments: [],
      words: [
        {
          id: "new-1",
          text: "edit ah",
          startTicks: secondsToTicks(0.55),
          endTicks: secondsToTicks(1.12),
          confidence: 0.85,
          status: "keep" as const,
          segmentId: "ns1",
        },
        {
          id: "new-2",
          text: "eh",
          startTicks: secondsToTicks(1.25),
          endTicks: secondsToTicks(1.65),
          confidence: 0.72,
          status: "keep" as const,
          segmentId: "ns1",
        },
        {
          id: "new-3",
          text: "mantap",
          startTicks: secondsToTicks(2.4),
          endTicks: secondsToTicks(2.9),
          confidence: 0.95,
          status: "keep" as const,
          segmentId: "ns1",
        },
      ],
    };

    const merged = mergeManualTranscriptEdits(previous, fresh);
    expect(merged.words[0].text).toBe("EditAh!");
    expect(merged.words[0].manuallyEdited).toBe(true);
    expect(merged.words[1].status).toBe("cut-manual");
    expect(merged.words[1].reason).toBe("Dipotong manual");
    expect(merged.words[2].text).toBe("mantap");
    expect(merged.words[2].status).toBe("keep");
  });
});
