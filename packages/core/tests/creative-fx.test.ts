import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  applyTransitionToAllScenes,
  buildPreviewCssFilter,
  COLOR_LOOK_PRESETS,
  createDefaultProject,
  EditAhProject,
  evaluateMotionTransformAtProgress,
  MediaAsset,
  normalizeProject,
  secondsToTicks,
  setClipChromaKey,
  setClipColorGrade,
  setClipMotion,
  setClipTransition,
  setClipVideoFx,
  splitClipAtTick,
  TRANSITION_CATALOG,
  VIDEO_FX_CATALOG,
} from "../src/index.js";

function makeVideoAsset(): MediaAsset {
  return {
    id: "vid-fx",
    name: "clip.mp4",
    kind: "video",
    durationTicks: secondsToTicks(6),
    width: 720,
    height: 1280,
    fps: 30,
    isVfr: false,
    hasAudio: true,
    sampleRate: 48000,
    sizeBytes: 1_000_000,
    hasProxy: false,
    proxyStatus: "none",
    createdAt: new Date().toISOString(),
  };
}

describe("@editah/core CapCut Creative Suite (M4)", () => {
  it("exposes 15 transitions, 10 Video FX, and upgrades M3 projects safely", () => {
    expect(TRANSITION_CATALOG).toHaveLength(15);
    expect(VIDEO_FX_CATALOG).toHaveLength(10);
    expect(Object.keys(COLOR_LOOK_PRESETS)).toHaveLength(5);

    const base = createDefaultProject("Legacy M3");
    const legacy = { ...base } as Partial<EditAhProject>;
    delete legacy.customLuts;
    const upgraded = normalizeProject(legacy as EditAhProject);
    expect(upgraded.customLuts).toEqual([]);
  });

  it("applies scene transitions to every non-first clip on V1 Utama", () => {
    let project = addAssetToTimeline(createDefaultProject("Trans"), makeVideoAsset()).project;
    const c0 = project.tracks.find((t) => t.role === "main")!.clips[0].id;
    const s1 = splitClipAtTick(project, c0, secondsToTicks(2));
    project = s1.project;
    const s2 = splitClipAtTick(project, s1.rightClipId!, secondsToTicks(4));
    project = s2.project;

    const applied = applyTransitionToAllScenes(project, {
      type: "smoothleft",
      durationSec: 2.5, // should clamp to 1.2
    });
    expect(applied.appliedCount).toBe(2);
    const clips = applied.project.tracks.find((t) => t.role === "main")!.clips;
    expect(clips[0].transitionIn).toBeUndefined();
    expect(clips[1].transitionIn).toEqual({ type: "smoothleft", durationSec: 1.2 });
    expect(clips[2].transitionIn).toEqual({ type: "smoothleft", durationSec: 1.2 });

    const cleared = setClipTransition(applied.project, clips[1].id, {
      type: "none",
      durationSec: 0.35,
    });
    expect(cleared.tracks.find((t) => t.role === "main")!.clips[1].transitionIn).toBeUndefined();
  });

  it("updates FX, Color Grade, Motion, Chroma Key and evaluates preview transforms", () => {
    let project = addAssetToTimeline(createDefaultProject("FX"), makeVideoAsset()).project;
    const clipId = project.tracks.find((t) => t.role === "main")!.clips[0].id;

    project = setClipVideoFx(project, clipId, { presetId: "bw-noir", intensity: 0.8 });
    project = setClipColorGrade(project, clipId, { lookId: "cinematic-teal" });
    project = setClipMotion(project, clipId, { presetId: "ken-burns-in", intensity: 0.7 });
    project = setClipChromaKey(project, clipId, { enabled: true, similarity: 0.22 });

    const clip = project.tracks.find((t) => t.role === "main")!.clips[0];
    expect(clip.videoFx).toEqual({ presetId: "bw-noir", intensity: 0.8 });
    expect(clip.colorGrade?.lookId).toBe("cinematic-teal");
    expect(clip.colorGrade?.contrast).toBeCloseTo(1.18, 2);
    expect(clip.chromaKey?.enabled).toBe(true);

    const cssFilter = buildPreviewCssFilter(clip.colorGrade, clip.videoFx);
    expect(cssFilter).toContain("contrast(");
    expect(cssFilter).toContain("grayscale(0.80)");

    const startTf = evaluateMotionTransformAtProgress(1, clip.motion, 0);
    const endTf = evaluateMotionTransformAtProgress(1, clip.motion, 1);
    expect(endTf.scale).toBeGreaterThan(startTf.scale);
  });
});
