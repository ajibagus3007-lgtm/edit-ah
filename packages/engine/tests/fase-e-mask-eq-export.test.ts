import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  applyMasterEqPreset,
  createDefaultProject,
  createPresetPolygonMask,
  MediaAsset,
  secondsToTicks,
  setClipPolygonMask,
  setClipVideoFx,
} from "@editah/core";
import { buildFfmpegExportArgs, exportProjectToMp4 } from "../src/exporter.js";
import { probeMediaFile } from "../src/media-probe.js";
import { generateSampleTalkingClip } from "../src/sample-generator.js";

describe("@editah/engine Fase E — polygon mask alphamerge, 12-band EQ & beat FX export", () => {
  let tmpDir = "";
  let samplePath = "";
  let sampleAsset!: MediaAsset;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-fase-e-"));
    samplePath = path.join(tmpDir, "sample.mp4");
    await generateSampleTalkingClip(samplePath, "libx264", 2);
    sampleAsset = await probeMediaFile(samplePath, "vid-fe", "sample.mp4");
  }, 30000);

  afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("exports real MP4 with diamond polygon mask, beat-glow FX, and 12-band Bass Boost EQ", async () => {
    let proj = createDefaultProject("Fase E Render");
    proj = { ...proj, settings: { ...proj.settings, aspectRatio: "16:9", width: 1280, height: 720 } };
    proj = addAssetToTimeline(proj, sampleAsset).project;
    const clipId = proj.tracks.find((t) => t.role === "main")!.clips[0].id;

    proj = setClipPolygonMask(proj, clipId, {
      ...createPresetPolygonMask("diamond"),
      featherPx: 6,
      inverted: false,
    });
    proj = setClipVideoFx(proj, clipId, { presetId: "beat-glow", intensity: 0.7 });
    proj = applyMasterEqPreset(proj, "bass-boost");

    const outPath = path.join(tmpDir, "fase-e-out.mp4");
    const res = await exportProjectToMp4({
      project: proj,
      request: { resolution: "720p", fps: 24, format: "mp4" },
      assetPaths: { [sampleAsset.id]: samplePath },
      outputPath: outPath,
      encoder: "libx264",
    });

    expect(res.verified).toBe(true);
    expect(res.audioCodec).toBe("aac");
    expect(res.sizeBytes).toBeGreaterThan(5000);

    const files = await fs.readdir(tmpDir);
    expect(files.some((f) => f.includes(".tmp.") || f.includes(".mask-"))).toBe(false);
  }, 45000);

  it("embeds exact beat timestamps into hue, vignette:eval=frame, and scale:eval=frame and exports cleanly", async () => {
    const beatTicks = [secondsToTicks(0.5), secondsToTicks(1.0), secondsToTicks(1.5)];

    for (const fxId of ["beat-glow", "beat-side-blur", "beat-shockwave"] as const) {
      let proj = createDefaultProject(`Beat Sync ${fxId}`);
      proj = {
        ...proj,
        settings: {
          ...proj.settings,
          aspectRatio: "16:9",
          width: 1280,
          height: 720,
          beatTicks,
          beatBpm: 120,
        },
      };
      proj = addAssetToTimeline(proj, sampleAsset).project;
      const clipId = proj.tracks.find((t) => t.role === "main")!.clips[0].id;
      proj = setClipVideoFx(proj, clipId, { presetId: fxId, intensity: 0.75 });

      const built = buildFfmpegExportArgs({
        project: proj,
        request: { resolution: "720p", fps: 24, format: "mp4" },
        assetPaths: { [sampleAsset.id]: samplePath },
        outputPath: path.join(tmpDir, `${fxId}.mp4`),
        encoder: "libx264",
      });
      const graph = built.args.join(" ");
      expect(graph).toContain("0.500");
      expect(graph).toContain("1.000");
      expect(graph).toContain("1.500");
      if (fxId === "beat-side-blur") expect(graph).toContain("eval=frame");
      if (fxId === "beat-shockwave") expect(graph).toContain("scale=w=");

      const res = await exportProjectToMp4({
        project: proj,
        request: { resolution: "720p", fps: 24, format: "mp4" },
        assetPaths: { [sampleAsset.id]: samplePath },
        outputPath: path.join(tmpDir, `${fxId}.mp4`),
        encoder: "libx264",
      });
      expect(res.verified).toBe(true);
      expect(res.sizeBytes).toBeGreaterThan(5000);
    }

    const files = await fs.readdir(tmpDir);
    expect(files.some((f) => f.includes(".tmp."))).toBe(false);
  }, 60000);
});
