import { describe, expect, it } from "vitest";
import {
  addGraphicOverlay,
  evaluateTransformAtOffset,
  getActiveOverlaysAtTick,
  removeClipTransformKeyframe,
  removeGraphicOverlay,
  updateGraphicOverlay,
  upsertClipTransformKeyframe,
} from "../src/motion-keyframes.js";
import { createDefaultProject, normalizeProject } from "../src/schema.js";
import { secondsToTicks } from "../src/timebase.js";
import { addAssetToTimeline } from "../src/timeline-ops.js";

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
});
