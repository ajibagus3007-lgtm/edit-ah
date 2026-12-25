import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  createDefaultProject,
  duplicateClip,
  insertFreezeFrameClip,
  matchEndAllTracksToPlayhead,
  MediaAsset,
  normalizeProject,
  pasteClipAtPlayhead,
  secondsToTicks,
} from "../src/index.js";

function makeVideoAsset(id = "vid1", durationSec = 6): MediaAsset {
  return {
    id,
    name: `${id}.mp4`,
    kind: "video",
    durationTicks: secondsToTicks(durationSec),
    width: 1280,
    height: 720,
    fps: 30,
    hasAudio: true,
    sizeBytes: 1024,
  };
}

describe("Fase A timeline helpers & canvas settings", () => {
  it("normalizes canvasBgMode and validates canvasBgColor hex", () => {
    const base = createDefaultProject("Canvas Test", "16:9");
    expect(base.settings.canvasBgMode).toBe("black");
    expect(base.settings.canvasBgColor).toBe("#000000");

    const custom = normalizeProject({
      ...base,
      settings: {
        ...base.settings,
        canvasBgMode: "color",
        canvasBgColor: "#1E293B",
      },
    });
    expect(custom.settings.canvasBgMode).toBe("color");
    expect(custom.settings.canvasBgColor).toBe("#1E293B");

    const invalid = normalizeProject({
      ...base,
      settings: {
        ...base.settings,
        canvasBgMode: "color",
        canvasBgColor: "not-a-hex",
      },
    });
    expect(invalid.settings.canvasBgColor).toBe("#000000");
  });

  it("duplicates and pastes clips preserving transform and keyframes", () => {
    let proj = createDefaultProject("Dup Paste", "9:16");
    const asset = makeVideoAsset("a1", 6);
    proj = addAssetToTimeline(proj, asset).project;
    const origClip = proj.tracks.find((t) => t.role === "main")!.clips[0];
    origClip.transform.scale = 1.4;
    origClip.transform.rotation = 15;
    origClip.transform.keyframes = [
      { id: "k1", offsetTicks: 0, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, easing: "linear" },
    ];

    const dup = duplicateClip(proj, origClip.id);
    expect(dup.newClipId).toBeTruthy();
    const mainClips = dup.project.tracks.find((t) => t.role === "main")!.clips;
    expect(mainClips.length).toBe(2);
    expect(mainClips[1].timelineStartTicks).toBe(origClip.durationTicks);
    expect(mainClips[1].transform.scale).toBe(1.4);
    expect(mainClips[1].transform.keyframes?.[0].id).not.toBe("k1");

    const pasted = pasteClipAtPlayhead(dup.project, mainClips[0], secondsToTicks(2));
    expect(pasted.newClipId).toBeTruthy();
    const overlayClips = pasted.project.tracks.find((t) => t.role === "overlay")!.clips;
    expect(overlayClips.length).toBe(1);
    expect(overlayClips[0].timelineStartTicks).toBe(secondsToTicks(2));
    expect(overlayClips[0].transform.rotation).toBe(15);
  });

  it("matches end across unlocked tracks and inserts freeze frame at playhead", () => {
    let proj = createDefaultProject("Freeze Match", "16:9");
    proj = addAssetToTimeline(proj, makeVideoAsset("v1", 6)).project;
    const mainTrack = proj.tracks.find((t) => t.role === "main")!;

    const freezeAsset: MediaAsset = {
      id: "frz1",
      name: "Freeze v1",
      kind: "image",
      durationTicks: secondsToTicks(2),
      width: 1280,
      height: 720,
      hasAudio: false,
      sizeBytes: 2048,
    };
    const frz = insertFreezeFrameClip(proj, freezeAsset, mainTrack.id, secondsToTicks(3), 2);
    expect(frz.newClipId).toBeTruthy();
    const frzClips = frz.project.tracks.find((t) => t.role === "main")!.clips;
    expect(frzClips.length).toBe(3); // left 3s, freeze 2s, right 3s
    expect(frzClips[1].kind).toBe("image");
    expect(frzClips[1].timelineStartTicks).toBe(secondsToTicks(3));
    expect(frzClips[2].timelineStartTicks).toBe(secondsToTicks(5));

    const matched = matchEndAllTracksToPlayhead(frz.project, secondsToTicks(4));
    expect(matched.affectedCount).toBeGreaterThanOrEqual(2);
    const trimmed = matched.project.tracks.find((t) => t.role === "main")!.clips;
    expect(trimmed.length).toBe(2);
    expect(trimmed[1].durationTicks).toBe(secondsToTicks(1));
  });
});
