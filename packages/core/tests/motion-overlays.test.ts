import { describe, expect, it } from "vitest";
import {
  addGraphicOverlay,
  evaluateTransformAtOffset,
  getActiveOverlaysAtTick,
  pasteClipTransformKeyframes,
  removeClipTransformKeyframe,
  removeGraphicOverlay,
  updateGraphicOverlay,
  upsertClipTransformKeyframe,
} from "../src/motion-keyframes.js";
import { createDefaultProject, normalizeProject } from "../src/schema.js";
import { secondsToTicks } from "../src/timebase.js";
import { addAssetToTimeline, updateClipProperties } from "../src/timeline-ops.js";

describe("@editah/core Task 1C — transform keyframes & graphic overlays", () => {
  it("evaluates linear and ease-out transform keyframes with boundary clamping", () => {
    const base = {
      scale: 1,
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 1,
      keyframes: [
        { id: "k1", offsetTicks: 0, x: -0.5, y: 0, scale: 1, rotation: 0, opacity: 0.2, easing: "linear" as const },
        { id: "k2", offsetTicks: secondsToTicks(2), x: 0.5, y: 0.4, scale: 1.5, rotation: 10, opacity: 1, easing: "linear" as const },
      ],
    };

    expect(evaluateTransformAtOffset(base, -100).x).toBeCloseTo(-0.5, 4);
    expect(evaluateTransformAtOffset(base, secondsToTicks(1)).x).toBeCloseTo(0, 4);
    expect(evaluateTransformAtOffset(base, secondsToTicks(1)).scale).toBeCloseTo(1.25, 4);
    expect(evaluateTransformAtOffset(base, secondsToTicks(3)).x).toBeCloseTo(0.5, 4);

    // Cubic ease-out at 50% -> 1 - 0.5^3 = 0.875
    const easeBase = {
      ...base,
      keyframes: [
        base.keyframes[0],
        { ...base.keyframes[1], easing: "ease-out" as const },
      ],
    };
    const mid = evaluateTransformAtOffset(easeBase, secondsToTicks(1));
    expect(mid.x).toBeCloseTo(-0.5 + 1.0 * 0.875, 4);
    expect(mid.opacity).toBeCloseTo(0.2 + 0.8 * 0.875, 4);
  });

  it("supports transform keyframe CRUD and overlay CRUD with normalizeProject round-trip", () => {
    let project = createDefaultProject("Motion Test");
    project = addAssetToTimeline(project, {
      id: "a1",
      name: "clip.mp4",
      kind: "video",
      durationTicks: secondsToTicks(6),
      isVfr: false,
      hasAudio: true,
      sizeBytes: 1000,
      hasProxy: false,
      proxyStatus: "none",
      createdAt: "2026-12-23T00:00:00.000Z",
    }).project;

    const clipId = project.tracks.find((t) => t.role === "main")!.clips[0].id;
    project = upsertClipTransformKeyframe(project, clipId, 0, { x: -0.2 }, "linear");
    project = upsertClipTransformKeyframe(project, clipId, secondsToTicks(3), { x: 0.2 }, "ease-out");
    expect(project.tracks.find((t) => t.role === "main")!.clips[0].transform.keyframes).toHaveLength(2);

    const added1 = addGraphicOverlay(project, {
      kind: "text",
      label: "Judul Utama",
      text: "Tips Editing Cepat",
      startTicks: secondsToTicks(0.5),
      durationTicks: secondsToTicks(3),
      x: 0,
      y: -0.35,
      widthPct: 76,
      fontSizePx: 44,
      color: "#FFFDF9",
      bgColor: "#111318",
      opacity: 0.95,
    });
    project = added1.project;

    const added2 = addGraphicOverlay(project, {
      kind: "shape",
      label: "Badge",
      text: "BARU",
      shapeType: "badge",
      startTicks: secondsToTicks(1),
      durationTicks: secondsToTicks(2),
      x: 0.3,
      y: -0.5,
      widthPct: 24,
      fontSizePx: 26,
      color: "#111318",
      bgColor: "#FF6B1A",
      opacity: 1,
    });
    project = added2.project;

    expect(getActiveOverlaysAtTick(project, secondsToTicks(1.5))).toHaveLength(2);
    expect(getActiveOverlaysAtTick(project, secondsToTicks(4))).toHaveLength(0);

    project = updateGraphicOverlay(project, added1.overlayId, { text: "Edit Lebih Cepat" });
    const roundTripped = normalizeProject(JSON.parse(JSON.stringify(project)));
    expect(roundTripped.overlays).toHaveLength(2);
    expect(roundTripped.overlays![0].text).toBe("Edit Lebih Cepat");
    expect(
      roundTripped.tracks.find((t) => t.role === "main")!.clips[0].transform.keyframes
    ).toHaveLength(2);

    const kfId = roundTripped.tracks.find((t) => t.role === "main")!.clips[0].transform.keyframes![0].id;
    const afterKfDel = removeClipTransformKeyframe(roundTripped, clipId, kfId);
    expect(afterKfDel.tracks.find((t) => t.role === "main")!.clips[0].transform.keyframes).toHaveLength(1);

    const afterOvlDel = removeGraphicOverlay(afterKfDel, added2.overlayId);
    expect(afterOvlDel.overlays).toHaveLength(1);
  });

  it("supports all 4 easings, keyframe copy/paste modes, fitMode, and flipH/flipV", () => {
    const mk = (easing: "linear" | "ease-in" | "ease-out" | "ease-in-out") => ({
      scale: 1,
      x: 0,
      y: 0,
      rotation: 0,
      opacity: 1,
      keyframes: [
        { id: "a", offsetTicks: 0, x: 0, y: 0, scale: 0.6, rotation: 0, opacity: 0.4, easing: "linear" as const },
        { id: "b", offsetTicks: secondsToTicks(2), x: 1, y: 0, scale: 1.4, rotation: 20, opacity: 1, easing },
      ],
    });

    const tQuarter = secondsToTicks(0.5);
    expect(evaluateTransformAtOffset(mk("linear"), tQuarter).x).toBeCloseTo(0.25, 4);
    expect(evaluateTransformAtOffset(mk("ease-in"), tQuarter).x).toBeCloseTo(0.015625, 4);
    expect(evaluateTransformAtOffset(mk("ease-out"), tQuarter).x).toBeCloseTo(1 - 0.75 ** 3, 4);
    expect(evaluateTransformAtOffset(mk("ease-in-out"), tQuarter).x).toBeCloseTo(
      0.5 - 0.5 * Math.cos(Math.PI * 0.25),
      4
    );

    let project = createDefaultProject("Transform Parity Test");
    project = addAssetToTimeline(project, {
      id: "a2",
      name: "clip2.mp4",
      kind: "video",
      durationTicks: secondsToTicks(5),
      isVfr: false,
      hasAudio: false,
      sizeBytes: 1000,
      hasProxy: false,
      proxyStatus: "none",
      createdAt: "2026-12-25T00:00:00.000Z",
    }).project;

    const clipId = project.tracks.find((t) => t.role === "main")!.clips[0].id;
    project = updateClipProperties(project, clipId, {
      transform: { fitMode: "blur-bg", flipH: true, flipV: true },
    });
    const clip = project.tracks.find((t) => t.role === "main")!.clips[0];
    expect(clip.transform.fitMode).toBe("blur-bg");
    expect(clip.transform.flipH).toBe(true);
    expect(clip.transform.flipV).toBe(true);

    const srcKfs = mk("ease-in-out").keyframes;
    const pastedStart = pasteClipTransformKeyframes(project, clipId, srcKfs, "from-start", 0);
    const startKfs = pastedStart.tracks.find((t) => t.role === "main")!.clips[0].transform.keyframes!;
    expect(startKfs).toHaveLength(2);
    expect(startKfs[0].offsetTicks).toBe(0);
    expect(startKfs[1].offsetTicks).toBe(secondsToTicks(2));

    const pastedAtPlayhead = pasteClipTransformKeyframes(
      project,
      clipId,
      srcKfs,
      "at-playhead",
      secondsToTicks(4)
    );
    const phKfs = pastedAtPlayhead.tracks.find((t) => t.role === "main")!.clips[0].transform.keyframes!;
    expect(phKfs[0].offsetTicks).toBe(secondsToTicks(4));
    expect(phKfs[1].offsetTicks).toBe(secondsToTicks(5)); // clamped to clip duration
  });
});
