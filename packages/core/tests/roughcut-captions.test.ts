import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  alignScriptToSpeechSegments,
  analyzeTranscriptForRoughCut,
  applyRoughCutToTimeline,
  applySmartStorytellingCut,
  buildActiveCaptionBeats,
  createDefaultProject,
  createHistory,
  cssHexToAssBgr,
  EditAhProject,
  generateAssFromBeats,
  generateSrtFromBeats,
  getActiveCaptionBeatAtTick,
  MediaAsset,
  normalizeProject,
  parseSrtToTranscript,
  pushHistory,
  secondsToTicks,
  setAssetTranscript,
  summarizeRoughCut,
  toggleTranscriptWord,
  undoHistory,
  updateCaptionConfig,
  updateRoughCutConfig,
  validateProject,
} from "../src/index.js";

function makeTalkingAsset(): MediaAsset {
  return {
    id: "talk-1",
    name: "talking.mp4",
    kind: "video",
    durationTicks: secondsToTicks(8),
    width: 720,
    height: 1280,
    fps: 30,
    isVfr: false,
    hasAudio: true,
    sampleRate: 48000,
    sizeBytes: 1_200_000,
    hasProxy: false,
    proxyStatus: "none",
    createdAt: new Date().toISOString(),
  };
}

describe("@editah/core Auto Rough Cut & Per-Word Captions (M3)", () => {
  it("normalizes legacy M2 projects cleanly with M3 defaults", () => {
    const base = createDefaultProject("Legacy M2");
    const legacy = {
      schemaVersion: base.schemaVersion,
      id: base.id,
      title: base.title,
      createdAt: base.createdAt,
      updatedAt: base.updatedAt,
      settings: base.settings,
      assets: base.assets,
      tracks: base.tracks,
    } as unknown as EditAhProject;

    const upgraded = normalizeProject(legacy);
    expect(upgraded.roughCut.pacing).toBe("youtube-crisp");
    expect(upgraded.captions.enabled).toBe(false);
    expect(upgraded.transcripts).toEqual({});
    expect(upgraded.customFonts).toEqual([]);
    expect(validateProject(upgraded)).toEqual({ valid: true, errors: [] });
  });

  it("detects fillers, duplicates, retakes, and applies non-destructive rough cut with punch-in", () => {
    const asset = makeTalkingAsset();
    const segments = [
      { id: "s1", startTicks: secondsToTicks(0.2), endTicks: secondsToTicks(1.5), energyScore: 0.8, kind: "speech" as const },
      { id: "s2", startTicks: secondsToTicks(1.5), endTicks: secondsToTicks(2.5), energyScore: 0.05, kind: "silence" as const },
      { id: "s3", startTicks: secondsToTicks(2.5), endTicks: secondsToTicks(4.4), energyScore: 0.9, kind: "speech" as const },
      { id: "s4", startTicks: secondsToTicks(4.4), endTicks: secondsToTicks(5.2), energyScore: 0.05, kind: "silence" as const },
      { id: "s5", startTicks: secondsToTicks(5.2), endTicks: secondsToTicks(7.2), energyScore: 0.85, kind: "speech" as const },
    ];
    const script = [
      "eee hari ini kita mau",
      "hari ini kita mau bahas edit jadi jadi cepat",
      "langsung coba sekarang!",
    ].join("\n");

    const aligned = alignScriptToSpeechSegments(script, segments, asset.id, "vad-sample");
    let project = addAssetToTimeline(createDefaultProject("RC"), asset).project;
    project = updateRoughCutConfig(project, { pacing: "reels-rapid" });
    const analyzed = analyzeTranscriptForRoughCut(aligned, project.roughCut);

    expect(analyzed.words.find((w) => w.text === "eee")?.status).toBe("cut-filler");
    expect(analyzed.words.filter((w) => w.text === "jadi").map((w) => w.status)).toEqual([
      "keep",
      "cut-filler",
    ]);
    // Segment 1 is false-start retake of Segment 3
    expect(analyzed.words.find((w) => w.text === "mau" && w.segmentId === "s1")?.status).toBe(
      "cut-retake"
    );
    expect(analyzed.words.find((w) => w.text === "cepat")?.status).toBe("keep");

    const story = applySmartStorytellingCut(analyzed);
    expect(story.segments.find((s) => s.id === "s3")?.section).toBe("hook");

    project = setAssetTranscript(project, story);
    const summary = summarizeRoughCut(project.transcripts[asset.id], project.roughCut, asset.durationTicks);
    expect(summary.savedDurationTicks).toBeGreaterThan(secondsToTicks(2));
    expect(summary.fillerCutCount).toBeGreaterThanOrEqual(2);
    expect(summary.retakeCutCount).toBeGreaterThanOrEqual(1);

    const history = createHistory(project);
    const applied = applyRoughCutToTimeline(project, asset.id);
    expect(applied.sliceCount).toBe(2);
    expect(applied.savedTicks).toBeGreaterThan(secondsToTicks(2));
    const vClips = applied.project.tracks.find((t) => t.role === "main")!.clips;
    expect(vClips[0].transform.scale).toBe(1);
    expect(vClips[1].transform.scale).toBeCloseTo(1.08, 2);
    expect(applied.project.tracks.find((t) => t.role === "dialogue")!.clips[0].audio.autoDeClickMs).toBe(10);

    // Undo restores full untouched clip
    const nextHist = pushHistory(history, applied.project);
    const undone = undoHistory(nextHist);
    expect(undone.present.tracks.find((t) => t.role === "main")!.clips).toHaveLength(1);

    // Manual restore toggle works on any cut word
    const cutWordId = story.words.find((w) => w.status === "cut-filler")!.id;
    const restored = toggleTranscriptWord(project, asset.id, cutWordId);
    expect(restored.transcripts[asset.id].words.find((w) => w.id === cutWordId)?.status).toBe("keep");
  });

  it("maps per-word captions to rough-cut timeline and exports valid SRT & ASS", () => {
    const asset = makeTalkingAsset();
    const srt = `1
00:00:00,200 --> 00:00:01,800
Halo semua ini Edit Ah!

2
00:00:03,000 --> 00:00:04,600
Bikin video makin cepat.`;
    const tr = parseSrtToTranscript(srt, asset.id);
    expect(tr.words.length).toBeGreaterThanOrEqual(8);

    let project = addAssetToTimeline(createDefaultProject("Cap"), asset).project;
    project = setAssetTranscript(project, tr);
    project = updateCaptionConfig(project, {
      enabled: true,
      styleId: "capcut-pop",
      wordsPerBeat: 3,
    });

    const beats = buildActiveCaptionBeats(project);
    expect(beats.length).toBeGreaterThanOrEqual(3);
    const hit = getActiveCaptionBeatAtTick(beats, beats[0].words[0].startTicks + 5000);
    expect(hit).not.toBeNull();
    expect(hit?.activeWordIndex).toBe(0);

    expect(cssHexToAssBgr("#FF7A18")).toBe("&H00187AFF");
    const srtOut = generateSrtFromBeats(beats);
    expect(srtOut).toContain("-->");
    expect(srtOut).toContain("Halo semua ini");

    const assOut = generateAssFromBeats(beats, project.captions, 720, 1280);
    expect(assOut).toContain("[V4+ Styles]");
    expect(assOut).toContain("Dialogue: 0,");
    expect(assOut).toContain("{\\c&H0003B7FF\\fscx114\\fscy114\\t(0,90,\\fscx106\\fscy106)}");
  });
});
