import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  buildActiveCaptionBeats,
  cleanBracketedNotesInTranscript,
  createDefaultProject,
  getDimensionsForAspectRatio,
  MediaAsset,
  parseLrcToTranscript,
  secondsToTicks,
  setAssetTranscript,
  stripBracketedNotes,
  updateCaptionConfig,
} from "../src/index.js";

function makeAudioAsset(id = "aud1", durationSec = 45): MediaAsset {
  return {
    id,
    name: `${id}.mp3`,
    kind: "audio",
    durationTicks: secondsToTicks(durationSec),
    hasAudio: true,
    sizeBytes: 4096,
  };
}

describe("Fase B resolutions, .LRC parser & bracket note cleaner", () => {
  it("computes exact even dimensions for 720p, 1080p, 1440p, and 4k", () => {
    expect(getDimensionsForAspectRatio("16:9", "720p")).toEqual({ width: 1280, height: 720 });
    expect(getDimensionsForAspectRatio("16:9", "1080p")).toEqual({ width: 1920, height: 1080 });
    expect(getDimensionsForAspectRatio("16:9", "1440p")).toEqual({ width: 2560, height: 1440 });
    expect(getDimensionsForAspectRatio("16:9", "4k")).toEqual({ width: 3840, height: 2160 });

    expect(getDimensionsForAspectRatio("9:16", "1440p")).toEqual({ width: 1440, height: 2560 });
    expect(getDimensionsForAspectRatio("9:16", "4k")).toEqual({ width: 2160, height: 3840 });

    expect(getDimensionsForAspectRatio("4:5", "1440p")).toEqual({ width: 1440, height: 1800 });
    expect(getDimensionsForAspectRatio("4:5", "4k")).toEqual({ width: 2160, height: 2700 });

    expect(getDimensionsForAspectRatio("1:1", "4k")).toEqual({ width: 2160, height: 2160 });
  });

  it("parses .LRC with metadata ignored and multi-timestamp lines expanded chronologically", () => {
    const lrc = [
      "[ar:EditAh Artist]",
      "[ti:Lagu Test]",
      "[al:Album Demo]",
      "[00:05.00]Baris pertama [Chorus]",
      "[00:01.20][00:10.50]Halo dunia (musik)",
    ].join("\n");

    const tr = parseLrcToTranscript(lrc, "aud1");
    expect(tr.provider).toBe("lrc-import");
    expect(tr.segments.length).toBe(3);
    expect(tr.segments[0].startTicks).toBe(secondsToTicks(1.2));
    expect(tr.segments[1].startTicks).toBe(secondsToTicks(5.0));
    expect(tr.segments[2].startTicks).toBe(secondsToTicks(10.5));

    // Monotonic word timings
    for (let i = 1; i < tr.words.length; i++) {
      expect(tr.words[i].startTicks).toBeGreaterThanOrEqual(tr.words[i - 1].startTicks);
      expect(tr.words[i].endTicks).toBeGreaterThan(tr.words[i].startTicks);
    }
    expect(stripBracketedNotes("Halo [Verse 1] dunia (backing vocal)")).toBe("Halo dunia");
  });

  it("hides and permanently cleans single and multi-word bracketed notes", () => {
    const asset = makeAudioAsset("aud1", 30);
    let proj = createDefaultProject("LRC Clean Test");
    proj = addAssetToTimeline(proj, asset, { trackId: "a1-dialogue" }).project;

    const lrc = "[00:01.00][Chorus] Nyanyi bersama [Verse 1] (back vocal) sekarang";
    const tr = parseLrcToTranscript(lrc, asset.id);
    proj = setAssetTranscript(proj, tr);

    // Default: hideBracketedNotes is false, all tokens visible
    const rawWords = buildActiveCaptionBeats(proj).flatMap((b) => b.words.map((w) => w.text));
    expect(rawWords).toContain("[Chorus]");
    expect(rawWords).toContain("[Verse");

    // Toggle hideBracketedNotes on: omits [Chorus], [Verse 1], (back vocal)
    const hiddenProj = updateCaptionConfig(proj, { hideBracketedNotes: true });
    const filteredWords = buildActiveCaptionBeats(hiddenProj).flatMap((b) => b.words.map((w) => w.text));
    expect(filteredWords).toEqual(["Nyanyi", "bersama", "sekarang"]);

    // Clean permanently without mutating original project
    const cleaned = cleanBracketedNotesInTranscript(proj, asset.id);
    expect(cleaned.removedCount).toBe(5);
    expect(cleaned.project.transcripts[asset.id].words.map((w) => w.text)).toEqual([
      "Nyanyi",
      "bersama",
      "sekarang",
    ]);
    expect(proj.transcripts[asset.id].words.map((w) => w.text)).toContain("[Chorus]");
  });
});
