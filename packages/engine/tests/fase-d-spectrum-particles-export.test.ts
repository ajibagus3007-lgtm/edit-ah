import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  addParticleLayer,
  addSpectrumLayer,
  createDefaultProject,
  MediaAsset,
  secondsToTicks,
} from "@editah/core";
import { exportProjectToMp4 } from "../src/exporter.js";
import { probeMediaFile } from "../src/media-probe.js";
import { generateSampleTalkingClip } from "../src/sample-generator.js";

describe("@editah/engine Fase D — audio spectrum & particle overlay export", () => {
  let tmpDir = "";
  let samplePath = "";
  let sampleAsset!: MediaAsset;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-fase-d-"));
    samplePath = path.join(tmpDir, "sample.mp4");
    await generateSampleTalkingClip(samplePath, "libx264", 2);
    sampleAsset = await probeMediaFile(samplePath, "vid-fd", "sample.mp4");
  }, 30000);

  afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("exports real MP4 with audio-reactive showfreqs spectrum and seamless-loop snowfall particles", async () => {
    let proj = createDefaultProject("Fase D Render");
    proj = { ...proj, settings: { ...proj.settings, aspectRatio: "16:9", width: 1280, height: 720 } };
    proj = addAssetToTimeline(proj, sampleAsset).project;

    proj = addSpectrumLayer(proj, {
      presetId: "classic-eq",
      label: "Classic EQ",
      startTicks: 0,
      durationTicks: secondsToTicks(2),
      x: 0,
      y: 0.4,
      widthPct: 70,
      heightPct: 24,
      primaryColor: "#2DD4BF",
      secondaryColor: "#38BDF8",
      opacity: 0.9,
      sensitivity: 1.0,
      barCount: 32,
    }).project;

    proj = addParticleLayer(proj, {
      presetId: "snowfall",
      label: "Snowfall",
      startTicks: 0,
      durationTicks: secondsToTicks(2),
      density: 0.8,
      speed: 1.0,
      size: 1.0,
      opacity: 0.85,
    }).project;

    const outPath = path.join(tmpDir, "fase-d-out.mp4");
    const res = await exportProjectToMp4({
      project: proj,
      request: { resolution: "720p", fps: 24, format: "mp4" },
      assetPaths: { [sampleAsset.id]: samplePath },
      outputPath: outPath,
      encoder: "libx264",
    });

    expect(res.verified).toBe(true);
    expect(res.sizeBytes).toBeGreaterThan(5000);
    expect(res.audioCodec).toBe("aac");

    const files = await fs.readdir(tmpDir);
    expect(files.some((f) => f.includes(".tmp.") || f.includes(".ptcl-"))).toBe(false);
  }, 45000);
});
