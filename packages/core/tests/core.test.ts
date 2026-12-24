import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  computeTimelineDurationTicks,
  createDefaultProject,
  createHistory,
  deleteClip,
  formatTimecode,
  getActiveClipsAtTick,
  MediaAsset,
  pushHistory,
  redoHistory,
  removeAssetFromProject,
  rippleTrimToPlayhead,
  secondsToTicks,
  setAssetTranscript,
  splitClipAtTick,
  TICKS_PER_SECOND,
  ticksPerFrame,
  ticksToSeconds,
  toggleClipLink,
  trimClipEdge,
  undoHistory,
  updateClipProperties,
  validateProject,
} from "../src/index.js";

function makeSampleVideoAsset(id = "asset-1", durSec = 6): MediaAsset {
  return {
    id,
    name: "Talking Head Sample",
    kind: "video",
    durationTicks: secondsToTicks(durSec),
    width: 720,
    height: 1280,
    fps: 30,
    isVfr: false,
    codec: "h264",
    hasAudio: true,
    sampleRate: 48000,
    sizeBytes: 1_200_000,
    hasProxy: false,
    proxyStatus: "none",
    createdAt: new Date().toISOString(),
  };
}

describe("@editah/core canonical engine", () => {
  it("uses exact integer 240,000 ticks/sec across all standard FPS and 48kHz audio", () => {
    expect(TICKS_PER_SECOND).toBe(240_000);
    expect(240_000 % 24).toBe(0);
    expect(240_000 % 25).toBe(0);
    expect(240_000 % 30).toBe(0);
    expect(240_000 % 60).toBe(0);
    expect(240_000 % 48_000).toBe(0);
    expect(ticksPerFrame(30)).toBe(8000);
    expect(formatTimecode(secondsToTicks(65.5), 30)).toBe("01:05:15");
  });

  it("adds linked video + dialogue audio clips and splits them synchronously", () => {
    const base = createDefaultProject("Test Split");
    const asset = makeSampleVideoAsset("v1", 6);
    const { project, createdClipIds } = addAssetToTimeline(base, asset);

    expect(createdClipIds).toHaveLength(2);
    const vTrack = project.tracks.find((t) => t.role === "main")!;
    const aTrack = project.tracks.find((t) => t.role === "dialogue")!;
    expect(vTrack.clips).toHaveLength(1);
    expect(aTrack.clips).toHaveLength(1);
    expect(vTrack.clips[0].linkGroupId).toBeTruthy();
    expect(vTrack.clips[0].linkGroupId).toBe(aTrack.clips[0].linkGroupId);

    const split = splitClipAtTick(project, vTrack.clips[0].id, secondsToTicks(2.5));
    expect(split.rightClipId).toBeTruthy();
    expect(split.project.tracks.find((t) => t.role === "main")!.clips).toHaveLength(2);
    expect(split.project.tracks.find((t) => t.role === "dialogue")!.clips).toHaveLength(2);
    expect(validateProject(split.project).valid).toBe(true);
  });

  it("supports Ctrl+L unlink and true J-Cut / L-Cut independent audio trimming", () => {
    const base = createDefaultProject("Test J-Cut");
    const asset = makeSampleVideoAsset("v1", 6);
    const { project } = addAssetToTimeline(base, asset);
    const vClip = project.tracks.find((t) => t.role === "main")!.clips[0];
    const aClip = project.tracks.find((t) => t.role === "dialogue")!.clips[0];

    const trimmedFirst = trimClipEdge(project, vClip.id, "start", secondsToTicks(1));
    const unlinked = toggleClipLink(trimmedFirst, aClip.id);
    expect(unlinked.linked).toBe(false);

    // Pull audio edge 0.5s earlier than video start -> classic J-Cut overhang
    const jCut = trimClipEdge(unlinked.project, aClip.id, "start", secondsToTicks(0.5));
    const updatedV = jCut.tracks.find((t) => t.role === "main")!.clips[0];
    const updatedA = jCut.tracks.find((t) => t.role === "dialogue")!.clips[0];

    expect(ticksToSeconds(updatedV.timelineStartTicks)).toBeCloseTo(1.0, 2);
    expect(ticksToSeconds(updatedA.timelineStartTicks)).toBeCloseTo(0.5, 2);
    expect(validateProject(jCut).valid).toBe(true);
  });

  it("supports Premiere Q/W ripple trim to playhead and speed scaling", () => {
    const base = createDefaultProject("Test Ripple");
    const asset = makeSampleVideoAsset("v1", 6);
    const added1 = addAssetToTimeline(base, asset);
    const added2 = addAssetToTimeline(added1.project, makeSampleVideoAsset("v2", 4));
    const firstClipId = added2.project.tracks.find((t) => t.role === "main")!.clips[0].id;

    // Trim right tail of clip 1 from 6s down to 3s and ripple clip 2 left to 3s
    const trimmed = rippleTrimToPlayhead(added2.project, firstClipId, "right", secondsToTicks(3));
    const clipsAfter = trimmed.tracks.find((t) => t.role === "main")!.clips;
    expect(ticksToSeconds(clipsAfter[0].durationTicks)).toBeCloseTo(3.0, 2);
    expect(ticksToSeconds(clipsAfter[1].timelineStartTicks)).toBeCloseTo(3.0, 2);

    // Speed up clip 2 to 2x -> 4s source becomes 2s timeline duration
    const sped = updateClipProperties(trimmed, clipsAfter[1].id, { speed: 2.0 });
    const spedClip = sped.tracks.find((t) => t.role === "main")!.clips[1];
    expect(ticksToSeconds(spedClip.durationTicks)).toBeCloseTo(2.0, 2);
    expect(ticksToSeconds(computeTimelineDurationTicks(sped))).toBeCloseTo(5.0, 2);
    expect(validateProject(sped).valid).toBe(true);
  });

  it("supports magnetic delete, active clip lookup, and undo/redo history", () => {
    const base = createDefaultProject("Test History");
    const added1 = addAssetToTimeline(base, makeSampleVideoAsset("v1", 4));
    const added2 = addAssetToTimeline(added1.project, makeSampleVideoAsset("v2", 3));
    const c1 = added2.project.tracks.find((t) => t.role === "main")!.clips[0];

    let hist = createHistory(added2.project);
    const deleted = deleteClip(added2.project, c1.id, { ripple: true });
    hist = pushHistory(hist, deleted);

    expect(ticksToSeconds(computeTimelineDurationTicks(hist.present))).toBeCloseTo(3.0, 2);
    expect(getActiveClipsAtTick(hist.present, secondsToTicks(1.0)).length).toBeGreaterThanOrEqual(1);

    hist = undoHistory(hist);
    expect(ticksToSeconds(computeTimelineDurationTicks(hist.present))).toBeCloseTo(7.0, 2);

    hist = redoHistory(hist);
    expect(ticksToSeconds(computeTimelineDurationTicks(hist.present))).toBeCloseTo(3.0, 2);
  });

  it("removes an imported asset, deletes its clips and transcript, and compacts magnetic main track", () => {
    const base = createDefaultProject("Test Delete Asset");
    const added1 = addAssetToTimeline(base, makeSampleVideoAsset("v1", 4));
    const added2 = addAssetToTimeline(added1.project, makeSampleVideoAsset("v2", 3));
    const withTranscript = setAssetTranscript(added2.project, {
      assetId: "v1",
      provider: "vad-sample",
      language: "id",
      updatedAt: new Date().toISOString(),
      segments: [
        {
          id: "s1",
          startTicks: 0,
          endTicks: secondsToTicks(1),
          energyScore: 0.9,
          kind: "speech",
        },
      ],
      words: [
        {
          id: "w1",
          text: "Halo",
          startTicks: 0,
          endTicks: secondsToTicks(0.5),
          confidence: 0.99,
          status: "keep",
          segmentId: "s1",
        },
      ],
    });

    const removed = removeAssetFromProject(withTranscript, "v1");
    expect(removed.removedClipCount).toBe(2); // linked V1 + A1
    expect(removed.project.assets.v1).toBeUndefined();
    expect(removed.project.transcripts.v1).toBeUndefined();
    expect(removed.project.assets.v2).toBeDefined();

    const mainClips = removed.project.tracks.find((t) => t.role === "main")!.clips;
    const dialClips = removed.project.tracks.find((t) => t.role === "dialogue")!.clips;
    expect(mainClips).toHaveLength(1);
    expect(mainClips[0].assetId).toBe("v2");
    expect(mainClips[0].timelineStartTicks).toBe(0);
    expect(dialClips).toHaveLength(1);
    expect(dialClips[0].assetId).toBe("v2");
    expect(validateProject(removed.project).valid).toBe(true);

    // Deleting a non-existent asset is a safe no-op
    const noop = removeAssetFromProject(removed.project, "missing-id");
    expect(noop.removedClipCount).toBe(0);
    expect(noop.project).toBe(removed.project);
  });
});
