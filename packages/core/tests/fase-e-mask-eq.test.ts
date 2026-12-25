import { describe, expect, it } from "vitest";
import {
  applyMasterEqPreset,
  createDefaultProject,
  createPresetPolygonMask,
  evaluateBeatPulseAtSec,
  MASTER_EQ_PRESETS,
  normalizeProject,
  setClipPolygonMask,
  updateProjectMasterEq,
  VIDEO_FX_CATALOG,
  addAssetToTimeline,
  secondsToTicks,
} from "../src/index.js";

describe("Fase E polygon masking, 12-band master EQ & beat FX", () => {
  it("exposes 16 unique 12-band Master EQ presets and beat-reactive video FX", () => {
    expect(MASTER_EQ_PRESETS.length).toBe(16);
    expect(new Set(MASTER_EQ_PRESETS.map((p) => p.id)).size).toBe(16);
    for (const p of MASTER_EQ_PRESETS) {
      expect(p.bandsDb.length).toBe(12);
      for (const b of p.bandsDb) {
        expect(b).toBeGreaterThanOrEqual(-12);
        expect(b).toBeLessThanOrEqual(12);
      }
    }

    const fxIds = VIDEO_FX_CATALOG.map((f) => f.id);
    expect(fxIds).toContain("beat-glow");
    expect(fxIds).toContain("beat-side-blur");
    expect(fxIds).toContain("beat-shockwave");
  });

  it("clamps and normalizes 12-band Master EQ and presets cleanly", () => {
    let proj = createDefaultProject("EQ Test");
    expect(proj.settings.masterEq?.enabled).toBe(false);

    proj = applyMasterEqPreset(proj, "bass-boost");
    expect(proj.settings.masterEq?.enabled).toBe(true);
    expect(proj.settings.masterEq?.activePresetId).toBe("bass-boost");
    expect(proj.settings.masterEq?.bandsDb[0]).toBe(6);

    proj = updateProjectMasterEq(proj, {
      preAmpDb: 20, // clamped to 12
      bandsDb: [99, -99, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    });
    const norm = normalizeProject(proj);
    expect(norm.settings.masterEq?.preAmpDb).toBe(12);
    expect(norm.settings.masterEq?.bandsDb[0]).toBe(12);
    expect(norm.settings.masterEq?.bandsDb[1]).toBe(-12);
  });

  it("manages clip polygon masks with clamping and clean removal", () => {
    let proj = createDefaultProject("Mask Test");
    proj = addAssetToTimeline(proj, {
      id: "v1",
      name: "v1.mp4",
      kind: "video",
      durationTicks: secondsToTicks(4),
      width: 1280,
      height: 720,
      fps: 30,
      hasAudio: true,
      sizeBytes: 1024,
    }).project;
    const clipId = proj.tracks.find((t) => t.role === "main")!.clips[0].id;

    const diamond = createPresetPolygonMask("diamond");
    proj = setClipPolygonMask(proj, clipId, {
      ...diamond,
      featherPx: 80, // clamped to 40
      points: [
        { x: -0.5, y: 0.5 }, // clamped to 0
        { x: 1.5, y: 0.5 },  // clamped to 1
        { x: 0.5, y: 0.9 },
      ],
    });
    const norm = normalizeProject(proj);
    const mask = norm.tracks.find((t) => t.role === "main")!.clips[0].polygonMask!;
    expect(mask.enabled).toBe(true);
    expect(mask.featherPx).toBe(40);
    expect(mask.points[0].x).toBe(0);
    expect(mask.points[1].x).toBe(1);

    const cleared = setClipPolygonMask(norm, clipId, null);
    expect(cleared.tracks.find((t) => t.role === "main")!.clips[0].polygonMask).toBeUndefined();
  });

  it("evaluates shared beat pulse at exact beat timestamps and normalizes beatTicks", () => {
    const beats = [0.5, 1.2];
    expect(evaluateBeatPulseAtSec(0.5, beats, 0.14)).toBeCloseTo(1, 5);
    expect(evaluateBeatPulseAtSec(1.2, beats, 0.14)).toBeCloseTo(1, 5);
    expect(evaluateBeatPulseAtSec(0.85, beats, 0.14)).toBe(0);

    const mid = evaluateBeatPulseAtSec(0.57, beats, 0.14);
    expect(mid).toBeCloseTo(0.25, 2);

    const base = createDefaultProject("Beats Norm");
    const norm = normalizeProject({
      ...base,
      settings: {
        ...base.settings,
        beatTicks: [240000, -500, 120000, Number.NaN],
        beatBpm: 120,
      },
    });
    expect(norm.settings.beatTicks).toEqual([120000, 240000]);
    expect(norm.settings.beatBpm).toBe(120);
  });
});
