import { describe, expect, it } from "vitest";
import {
  addGraphicOverlay,
  createDefaultProject,
  evaluateOverlayAnimationAtTime,
  normalizeProject,
  OVERLAY_IN_OUT_ANIMATIONS,
  OVERLAY_LOOP_ANIMATIONS,
  secondsToTicks,
  STICKER_CATALOG,
  updateGraphicOverlay,
} from "../src/index.js";

describe("Fase C animated stickers & text/overlay animations", () => {
  it("exposes 24 unique stickers, 18 in/out animations, and 12 loop animations", () => {
    expect(STICKER_CATALOG.length).toBe(24);
    expect(new Set(STICKER_CATALOG.map((s) => s.id)).size).toBe(24);
    expect(new Set(STICKER_CATALOG.map((s) => s.category)).size).toBe(6);

    expect(OVERLAY_IN_OUT_ANIMATIONS.length).toBe(18);
    expect(new Set(OVERLAY_IN_OUT_ANIMATIONS.map((a) => a.id)).size).toBe(18);

    expect(OVERLAY_LOOP_ANIMATIONS.length).toBe(12);
    expect(new Set(OVERLAY_LOOP_ANIMATIONS.map((a) => a.id)).size).toBe(12);
  });

  it("evaluates in/out and loop overlay animations deterministically", () => {
    const base = {
      id: "ov1",
      kind: "text" as const,
      label: "Test",
      text: "Hello World",
      startTicks: 0,
      durationTicks: secondsToTicks(3),
      x: 0,
      y: 0,
      widthPct: 50,
      fontSizePx: 36,
      color: "#FFFFFF",
      bgColor: "#111318",
      opacity: 1,
      animDurationSec: 0.5,
    };

    const fadeStart = evaluateOverlayAnimationAtTime({ ...base, inAnimation: "fade" }, 0, 3);
    expect(fadeStart.opacity).toBe(0);
    const fadeMid = evaluateOverlayAnimationAtTime({ ...base, inAnimation: "fade" }, 1.5, 3);
    expect(fadeMid.opacity).toBe(1);

    const slideStart = evaluateOverlayAnimationAtTime({ ...base, inAnimation: "slide-left" }, 0, 3);
    expect(slideStart.txPct).toBeGreaterThan(20);

    const typeStart = evaluateOverlayAnimationAtTime({ ...base, inAnimation: "typewriter" }, 0.1, 3);
    expect(typeStart.revealRatio).toBeLessThan(0.5);

    const blurStart = evaluateOverlayAnimationAtTime({ ...base, inAnimation: "blur-focus" }, 0, 3);
    expect(blurStart.blurPx).toBeGreaterThan(5);

    const flipStart = evaluateOverlayAnimationAtTime({ ...base, inAnimation: "flip-3d" }, 0, 3);
    expect(flipStart.flipYDeg).toBeCloseTo(90, 0);

    const swingMid = evaluateOverlayAnimationAtTime({ ...base, loopAnimation: "swing" }, 0.7, 3);
    expect(Math.abs(swingMid.rotationDeg)).toBeGreaterThan(0);

    const rgbMid = evaluateOverlayAnimationAtTime({ ...base, loopAnimation: "rgb" }, 1.0, 3);
    expect(rgbMid.hueShiftDeg).toBeCloseTo(90, 0);
  });

  it("clamps and preserves sticker and animation fields across CRUD & normalizeProject", () => {
    let proj = createDefaultProject("Sticker Test");
    const added = addGraphicOverlay(proj, {
      kind: "sticker",
      stickerPresetId: "sub-btn",
      label: "Subscribe",
      text: "SUBSCRIBE",
      startTicks: secondsToTicks(1),
      durationTicks: secondsToTicks(2),
      x: 0,
      y: 0,
      widthPct: 36,
      fontSizePx: 28,
      color: "#FFFFFF",
      bgColor: "#DC2626",
      opacity: 1,
      inAnimation: "pop-bounce",
      outAnimation: "fade",
      loopAnimation: "pulse",
      animDurationSec: 5, // clamped to 1.5
      rotationDeg: 270,   // clamped to 180
      outlineWidth: 12,   // clamped to 8
      shadowBlur: 40,     // clamped to 24
      gradientColors: ["#DC2626", "#F59E0B"],
    });
    proj = added.project;
    const ov = proj.overlays![0];
    expect(ov.animDurationSec).toBe(1.5);
    expect(ov.rotationDeg).toBe(180);
    expect(ov.outlineWidth).toBe(8);
    expect(ov.shadowBlur).toBe(24);
    expect(ov.gradientColors).toEqual(["#DC2626", "#F59E0B"]);

    const updated = updateGraphicOverlay(proj, added.overlayId, { rotationDeg: -15 });
    const norm = normalizeProject(updated);
    expect(norm.overlays![0].rotationDeg).toBe(-15);
    expect(norm.overlays![0].stickerPresetId).toBe("sub-btn");
    expect(norm.overlays![0].gradientColors).toEqual(["#DC2626", "#F59E0B"]);
  });
});
