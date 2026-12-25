import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addAssetToTimeline, createDefaultProject, MediaAsset } from "@editah/core";
import { buildFfmpegExportArgs, exportProjectToMp4 } from "../src/exporter.js";
import { probeMediaFile } from "../src/media-probe.js";
import { generateSampleTalkingClip } from "../src/sample-generator.js";

describe("@editah/engine Fase B — 1440p, 4K, MP3, and WebM export", () => {
  let tmpDir = "";
  let samplePath = "";
  let sampleAsset!: MediaAsset;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-fase-b-"));
    samplePath = path.join(tmpDir, "sample.mp4");
    await generateSampleTalkingClip(samplePath, "libx264", 2);
    sampleAsset = await probeMediaFile(samplePath, "sample-fb", "sample.mp4");
  }, 30000);

  afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("builds 1440p and 4k dimensions cleanly for 16:9 exports", () => {
    let proj = createDefaultProject("Res Check");
    proj = { ...proj, settings: { ...proj.settings, aspectRatio: "16:9", width: 1920, height: 1080 } };
    proj = addAssetToTimeline(proj, sampleAsset).project;

    const qhd = buildFfmpegExportArgs({
      project: proj,
      request: { resolution: "1440p", fps: 30, format: "mp4" },
      assetPaths: { [sampleAsset.id]: samplePath },
      outputPath: path.join(tmpDir, "qhd.mp4"),
      encoder: "libx264",
    });
    expect(qhd.width).toBe(2560);
    expect(qhd.height).toBe(1440);
    expect(qhd.args.join(" ")).toContain("2560x1440");

    const uhd = buildFfmpegExportArgs({
      project: proj,
      request: { resolution: "4k", fps: 30, format: "mp4" },
      assetPaths: { [sampleAsset.id]: samplePath },
      outputPath: path.join(tmpDir, "uhd.mp4"),
      encoder: "libx264",
    });
    expect(uhd.width).toBe(3840);
    expect(uhd.height).toBe(2160);
    expect(uhd.args.join(" ")).toContain("3840x2160");
  });

  it("exports real MP3 audio-only via libmp3lame without leaving temp files", async () => {
    let proj = createDefaultProject("MP3 Export");
    proj = addAssetToTimeline(proj, sampleAsset).project;
    const outPath = path.join(tmpDir, "out.mp3");

    const res = await exportProjectToMp4({
      project: proj,
      request: { resolution: "720p", fps: 30, format: "mp3" },
      assetPaths: { [sampleAsset.id]: samplePath },
      outputPath: outPath,
      encoder: "libx264",
    });

    expect(res.videoCodec).toBe("none");
    expect(res.audioCodec).toBe("mp3");
    expect(res.encoderUsed).toBe("libmp3lame");
    expect(res.sizeBytes).toBeGreaterThan(1000);
    expect(res.verified).toBe(true);

    const files = await fs.readdir(tmpDir);
    expect(files.some((f) => f.includes(".tmp."))).toBe(false);
  }, 30000);

  it("exports real WebM (VP9 + Opus) with valid EBML header and no temp leftovers", async () => {
    let proj = createDefaultProject("WebM Export");
    proj = { ...proj, settings: { ...proj.settings, aspectRatio: "16:9", width: 1280, height: 720 } };
    proj = addAssetToTimeline(proj, sampleAsset).project;
    const outPath = path.join(tmpDir, "out.webm");

    const res = await exportProjectToMp4({
      project: proj,
      request: { resolution: "720p", fps: 24, format: "webm" },
      assetPaths: { [sampleAsset.id]: samplePath },
      outputPath: outPath,
      encoder: "libx264",
    });

    expect(res.sizeBytes).toBeGreaterThan(1000);
    expect(res.encoderUsed).toBe("libvpx-vp9");
    expect(res.audioCodec).toBe("opus");
    expect(res.verified).toBe(true);

    const buf = await fs.readFile(outPath);
    // WebM EBML header magic bytes: 1A 45 DF A3
    expect(buf[0]).toBe(0x1a);
    expect(buf[1]).toBe(0x45);
    expect(buf[2]).toBe(0xdf);
    expect(buf[3]).toBe(0xa3);

    const files = await fs.readdir(tmpDir);
    expect(files.some((f) => f.includes(".tmp."))).toBe(false);
  }, 45000);
});
