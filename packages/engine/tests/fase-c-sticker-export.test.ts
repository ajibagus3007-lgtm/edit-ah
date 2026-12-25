import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  addGraphicOverlay,
  createDefaultProject,
  MediaAsset,
  secondsToTicks,
} from "@editah/core";
import { exportProjectToMp4 } from "../src/exporter.js";
import { probeMediaFile } from "../src/media-probe.js";
import { generateSampleTalkingClip } from "../src/sample-generator.js";

const execFileAsync = promisify(execFile);

describe("@editah/engine Fase C — animated overlays & PNG sticker export", () => {
  let tmpDir = "";
  let samplePath = "";
  let stickerPath = "";
  let sampleAsset!: MediaAsset;
  let stickerAsset!: MediaAsset;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-fase-c-"));
    samplePath = path.join(tmpDir, "sample.mp4");
    stickerPath = path.join(tmpDir, "sticker.png");
    await generateSampleTalkingClip(samplePath, "libx264", 2);
    sampleAsset = await probeMediaFile(samplePath, "vid-fc", "sample.mp4");

    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=red@0.85:s=64x64:d=0.1,format=rgba",
        "-frames:v",
        "1",
        stickerPath,
      ],
      { timeout: 15000 }
    );
    stickerAsset = await probeMediaFile(stickerPath, "stk-png", "sticker.png");
  }, 30000);

  afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("exports animated text overlay, preset sticker, and uploaded PNG sticker cleanly", async () => {
    let proj = createDefaultProject("Fase C Render");
    proj = { ...proj, settings: { ...proj.settings, aspectRatio: "16:9", width: 1280, height: 720 } };
    proj = addAssetToTimeline(proj, sampleAsset).project;
    proj.assets[stickerAsset.id] = stickerAsset;

    // 1. Animated text card (slide-up + float + outline + shadow + rotation)
    proj = addGraphicOverlay(proj, {
      kind: "text",
      label: "Judul Animasi",
      text: "HALO FASE C",
      shapeType: "rect",
      startTicks: secondsToTicks(0.1),
      durationTicks: secondsToTicks(1.8),
      x: 0,
      y: -0.45,
      widthPct: 60,
      fontSizePx: 36,
      color: "#FFFDF9",
      bgColor: "#111318",
      opacity: 0.92,
      inAnimation: "slide-up",
      outAnimation: "fade",
      loopAnimation: "float",
      animDurationSec: 0.35,
      rotationDeg: 5,
      outlineWidth: 2,
      outlineColor: "#000000",
      shadowBlur: 6,
    }).project;

    // 2. Built-in preset sticker
    proj = addGraphicOverlay(proj, {
      kind: "sticker",
      stickerPresetId: "sub-btn",
      label: "Subscribe",
      text: "SUBSCRIBE",
      shapeType: "pill",
      startTicks: secondsToTicks(0.2),
      durationTicks: secondsToTicks(1.6),
      x: 0.35,
      y: 0.45,
      widthPct: 30,
      fontSizePx: 26,
      color: "#FFFFFF",
      bgColor: "#DC2626",
      opacity: 1,
      inAnimation: "pop-bounce",
      outAnimation: "fade",
      loopAnimation: "pulse",
    }).project;

    // 3. Uploaded transparent PNG sticker with float motion
    proj = addGraphicOverlay(proj, {
      kind: "sticker",
      stickerAssetId: stickerAsset.id,
      label: "Custom PNG",
      text: "",
      startTicks: secondsToTicks(0.1),
      durationTicks: secondsToTicks(1.8),
      x: -0.45,
      y: 0.35,
      widthPct: 16,
      fontSizePx: 24,
      color: "#FFFFFF",
      bgColor: "transparent",
      opacity: 0.9,
      loopAnimation: "float",
    }).project;

    const outPath = path.join(tmpDir, "fase-c-out.mp4");
    const res = await exportProjectToMp4({
      project: proj,
      request: { resolution: "720p", fps: 24, format: "mp4" },
      assetPaths: {
        [sampleAsset.id]: samplePath,
        [stickerAsset.id]: stickerPath,
      },
      outputPath: outPath,
      encoder: "libx264",
    });

    expect(res.verified).toBe(true);
    expect(res.overlaysRenderedCount).toBe(3);
    expect(res.sizeBytes).toBeGreaterThan(5000);

    const files = await fs.readdir(tmpDir);
    expect(files.some((f) => f.includes(".tmp."))).toBe(false);
  }, 45000);
});
