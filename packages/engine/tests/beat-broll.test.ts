import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  applyTransitionToAllScenes,
  createDefaultProject,
  secondsToTicks,
  setAssetTranscript,
  splitClipAtTick,
  updateCaptionConfig,
} from "@editah/core";
import {
  bakeMjpegBufferToMp4,
  detectAudioBeats,
  exportProjectToMp4,
  generateSampleTalkingClip,
  probeHardwareCapabilities,
  probeMediaFile,
} from "../src/index.js";

const execFileAsync = promisify(execFile);

describe("@editah/engine Fase 4 — beat onset detection & MJPEG-to-MP4 Motion B-Roll baker", () => {
  it("detects beats and plausible BPM on a deterministic 120 BPM pulse track", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-beat-test-"));
    try {
      const wavPath = path.join(tmpDir, "pulse120.wav");
      // Generate 4s track with crisp 60ms beep bursts every 0.50s (120 BPM)
      await execFileAsync("ffmpeg", [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "aevalsrc=0.8*sin(2*PI*220*t)*lt(mod(t\\,0.5)\\,0.06):s=48000:d=4",
        "-c:a",
        "pcm_s16le",
        wavPath,
      ]);

      const res = await detectAudioBeats(wavPath);
      expect(res.beatTicks.length).toBeGreaterThanOrEqual(5);
      expect(res.bpm).not.toBeNull();
      expect(res.bpm!).toBeGreaterThanOrEqual(105);
      expect(res.bpm!).toBeLessThanOrEqual(135);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 20_000);

  it("bakes concatenated JPEG frames into an atomic H.264 MP4 with zero .tmp.mp4 leftovers", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-broll-bake-"));
    try {
      const hw = await probeHardwareCapabilities();
      const mjpegPath = path.join(tmpDir, "frames.mjpeg");
      const outPath = path.join(tmpDir, "broll.mp4");

      await execFileAsync("ffmpeg", [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=#FF6B1A:s=360x640:r=30:d=0.5",
        "-f",
        "mjpeg",
        "-q:v",
        "5",
        mjpegPath,
      ]);

      const mjpegBuf = await fs.readFile(mjpegPath);
      await bakeMjpegBufferToMp4({
        mjpegBuffer: mjpegBuf,
        outputPath: outPath,
        fps: 30,
        encoder: hw.bestEncoder,
      });

      const files = await fs.readdir(tmpDir);
      expect(files.some((f) => f.endsWith(".tmp.mp4"))).toBe(false);

      const asset = await probeMediaFile(outPath, "broll-test", "Test B-Roll");
      expect(asset.kind).toBe("video");
      expect(asset.width).toBe(360);
      expect(asset.height).toBe(640);
      expect(asset.codec).toBe("h264");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 25_000);

  it("exports combined Fase 1-4 MP4 (hblur xfade + CC0 A3 SFX + V2 Motion B-Roll + hormozi-yellow ASS captions)", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-f14-e2e-"));
    try {
      const hw = await probeHardwareCapabilities();
      const vidPath = path.join(tmpDir, "talk.mp4");
      const mjpegPath = path.join(tmpDir, "broll.mjpeg");
      const brollPath = path.join(tmpDir, "broll.mp4");
      const sfxSrc = path.resolve(__dirname, "../../../assets/sfx/move-zoom-in.m4a");
      const outPath = path.join(tmpDir, "final-f14.mp4");

      await generateSampleTalkingClip(vidPath, hw.bestEncoder, 6);
      const vidAsset = await probeMediaFile(vidPath, "v1", "talk.mp4");
      const sfxAsset = await probeMediaFile(sfxSrc, "sfx-zoom", "SFX: Zoom In Punch");

      await execFileAsync("ffmpeg", [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=#FF6B1A:s=540x960:r=30:d=1.5",
        "-f",
        "mjpeg",
        "-q:v",
        "5",
        mjpegPath,
      ]);
      await bakeMjpegBufferToMp4({
        mjpegBuffer: await fs.readFile(mjpegPath),
        outputPath: brollPath,
        fps: 30,
        encoder: hw.bestEncoder,
      });
      const brollAsset = await probeMediaFile(brollPath, "broll-1", "B-Roll: Test");

      let proj = createDefaultProject("Audit E2E Fase 1-4");
      proj = addAssetToTimeline(proj, vidAsset).project;
      const c0 = proj.tracks.find((t) => t.role === "main")!.clips[0].id;
      proj = splitClipAtTick(proj, c0, secondsToTicks(3)).project;
      proj = applyTransitionToAllScenes(proj, { type: "hblur", durationSec: 0.35 }).project;
      proj = addAssetToTimeline(proj, sfxAsset, { trackId: "a3-sfx", startTicks: secondsToTicks(2.5) }).project;
      proj = addAssetToTimeline(proj, brollAsset, { trackId: "v2-overlay", startTicks: secondsToTicks(0.5) }).project;
      proj = setAssetTranscript(proj, {
        assetId: vidAsset.id,
        language: "id",
        provider: "whisper-local",
        updatedAt: new Date().toISOString(),
        segments: [{ id: "s1", startTicks: secondsToTicks(0.3), endTicks: secondsToTicks(2.5), energyScore: 0.9, kind: "speech" }],
        words: [
          { id: "w1", text: "Omzet", startTicks: secondsToTicks(0.3), endTicks: secondsToTicks(0.9), confidence: 0.99, status: "keep", segmentId: "s1" },
          { id: "w2", text: "naik", startTicks: secondsToTicks(0.9), endTicks: secondsToTicks(1.5), confidence: 0.99, status: "keep", segmentId: "s1" },
          { id: "w3", text: "300%", startTicks: secondsToTicks(1.5), endTicks: secondsToTicks(2.4), confidence: 0.99, status: "keep", segmentId: "s1" },
        ],
      });
      proj = updateCaptionConfig(proj, { enabled: true, styleId: "hormozi-yellow" });

      const res = await exportProjectToMp4({
        project: proj,
        request: { resolution: "720p", fps: 30, preferredEncoder: hw.bestEncoder },
        assetPaths: { [vidAsset.id]: vidPath, [sfxAsset.id]: sfxSrc, [brollAsset.id]: brollPath },
        outputPath: outPath,
        encoder: hw.bestEncoder,
      });

      expect(res.verified).toBe(true);
      expect(res.audioCodec).toBe("aac");
      expect(res.transitionsAppliedCount).toBe(1);
      expect(res.captionsBurnedCount).toBeGreaterThanOrEqual(1);
      expect(res.durationDeltaSec).toBeLessThanOrEqual(0.25);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 45_000);
});
