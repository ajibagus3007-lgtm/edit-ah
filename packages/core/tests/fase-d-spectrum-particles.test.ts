import { describe, expect, it } from "vitest";
import {
  addParticleLayer,
  addSpectrumLayer,
  computeParticlesAtTime,
  createDefaultProject,
  normalizeProject,
  PARTICLE_PRESET_CATALOG,
  removeParticleLayer,
  removeSpectrumLayer,
  secondsToTicks,
  SPECTRUM_PRESET_CATALOG,
  updateParticleLayer,
  updateSpectrumLayer,
} from "../src/index.js";

describe("Fase D audio spectrum & particle catalogs", () => {
  it("exposes 16 unique spectrum presets (>= 5 logo-capable) and 20 unique particle presets", () => {
    expect(SPECTRUM_PRESET_CATALOG.length).toBe(16);
    expect(new Set(SPECTRUM_PRESET_CATALOG.map((p) => p.id)).size).toBe(16);
    expect(SPECTRUM_PRESET_CATALOG.filter((p) => p.supportsLogo).length).toBeGreaterThanOrEqual(5);

    expect(PARTICLE_PRESET_CATALOG.length).toBe(20);
    expect(new Set(PARTICLE_PRESET_CATALOG.map((p) => p.id)).size).toBe(20);
  });

  it("evaluates deterministic seamlessly periodic particles", () => {
    const layer = {
      id: "pt1",
      presetId: "snowfall",
      label: "Snowfall",
      startTicks: 0,
      durationTicks: secondsToTicks(5),
      density: 1,
      speed: 1,
      size: 1,
      opacity: 0.9,
    };

    const t0 = computeParticlesAtTime(layer, 0, 2.5);
    const tLoop = computeParticlesAtTime(layer, 2.5, 2.5);
    expect(t0.length).toBe(tLoop.length);
    expect(t0.length).toBeGreaterThan(10);

    for (let i = 0; i < t0.length; i++) {
      expect(t0[i].x01).toBeCloseTo(tLoop[i].x01, 5);
      expect(t0[i].y01).toBeCloseTo(tLoop[i].y01, 5);
      expect(t0[i].alpha).toBeCloseTo(tLoop[i].alpha, 5);
    }
  });

  it("supports spectrum and particle CRUD + clamping + normalizeProject", () => {
    let proj = createDefaultProject("Viz Test");

    const sp = addSpectrumLayer(proj, {
      presetId: "radial-ring",
      label: "Radial Ring",
      startTicks: 0,
      durationTicks: secondsToTicks(6),
      x: 0,
      y: 0,
      widthPct: 54,
      heightPct: 42,
      primaryColor: "#38BDF8",
      secondaryColor: "#A855F7",
      opacity: 1.5,     // clamped to 1
      sensitivity: 4.0, // clamped to 2.5
      barCount: 99,     // clamped to 64
    });
    proj = sp.project;
    expect(proj.spectrumLayers![0].opacity).toBe(1);
    expect(proj.spectrumLayers![0].sensitivity).toBe(2.5);
    expect(proj.spectrumLayers![0].barCount).toBe(64);

    proj = updateSpectrumLayer(proj, sp.layerId, { y: 0.25 });
    expect(proj.spectrumLayers![0].y).toBe(0.25);

    const pt = addParticleLayer(proj, {
      presetId: "golden-dust",
      label: "Golden Dust",
      startTicks: 0,
      durationTicks: secondsToTicks(5),
      density: 3.0, // clamped to 2.0
      speed: 0.1,   // clamped to 0.3
      size: 1.0,
      opacity: 0.8,
    });
    proj = pt.project;
    expect(proj.particleLayers![0].density).toBe(2.0);
    expect(proj.particleLayers![0].speed).toBe(0.3);

    proj = updateParticleLayer(proj, pt.layerId, { colorOverride: "#FDE047" });
    const norm = normalizeProject(proj);
    expect(norm.spectrumLayers!.length).toBe(1);
    expect(norm.particleLayers![0].colorOverride).toBe("#FDE047");

    proj = removeSpectrumLayer(proj, sp.layerId);
    proj = removeParticleLayer(proj, pt.layerId);
    expect(proj.spectrumLayers!.length).toBe(0);
    expect(proj.particleLayers!.length).toBe(0);
  });
});
