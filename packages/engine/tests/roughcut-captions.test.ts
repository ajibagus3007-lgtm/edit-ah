import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  analyzeTranscriptForRoughCut,
  applyRoughCutToTimeline,
  createDefaultProject,
  setAssetTranscript,
  updateCaptionConfig,
  updateRoughCutConfig,
} from "@editah/core";
import {
  buildSampleTalkingTranscript,
  detectSpeechSegmentsWithFfmpeg,
  exportProjectToMp4,
  generateSampleTalkingClip,
  listAvailableFonts,
  probeHardwareCapabilities,
  probeMediaFile,
} from "../src/index.js";

describe("@editah/engine VAD, Rough Cut, Fonts & ASS Burn-In (M3)", () => {
  it("lists verified local system fonts on disk", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-fonts-"));
    try {
      const fonts = await listAvailableFonts(tmpDir);
      expect(fonts.systemFonts.length).toBeGreaterThanOrEqual(1);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("runs real FFmpeg VAD -> Auto Rough Cut -> QSV MP4 export with burned-in ASS captions", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-m3-test-"));
    try {
      const hw = await probeHardwareCapabilities();
      const videoPath = path.join(tmpDir, "talk.mp4");
      const outPath = path.join(tmpDir, "out-captions.mp4");

      await generateSampleTalkingClip(videoPath, hw.bestEncoder, 6);
      const talkAsset = await probeMediaFile(videoPath, "talk-m3", "talk.mp4");

      const segments = await detectSpeechSegmentsWithFfmpeg(videoPath, talkAsset.durationTicks, {
        silenceThresholdDb: -32,
        minSilenceMs: 250,
      });
      expect(segments.some((s) => s.kind === "speech")).toBe(true);
      expect(segments.some((s) => s.kind === "silence")).toBe(true);

      let project = addAssetToTimeline(createDefaultProject("M3 Captions"), talkAsset).project;
      project = updateRoughCutConfig(project, { pacing: "reels-rapid" });
      const rawTranscript = buildSampleTalkingTranscript(talkAsset.id, segments);
      const analyzed = analyzeTranscriptForRoughCut(rawTranscript, project.roughCut);
      project = setAssetTranscript(project, analyzed);

      const applied = applyRoughCutToTimeline(project, talkAsset.id);
      expect(applied.sliceCount).toBeGreaterThanOrEqual(2);
      expect(applied.savedTicks).toBeGreaterThan(0);

      project = updateCaptionConfig(applied.project, {
        enabled: true,
        styleId: "capcut-pop",
        wordsPerBeat: 3,
      });

      const result = await exportProjectToMp4({
        project,
        request: { resolution: "720p", fps: 30, preferredEncoder: hw.bestEncoder },
        assetPaths: { [talkAsset.id]: videoPath },
        outputPath: outPath,
        encoder: hw.bestEncoder,
        fontsDir: tmpDir,
      });

      expect(result.verified).toBe(true);
      expect(result.captionsBurnedCount).toBeGreaterThanOrEqual(2);
      expect(result.audioCodec).toBe("aac");
      expect(result.sampleRate).toBe(48000);
      expect(result.durationDeltaSec).toBeLessThanOrEqual(0.35);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 30_000);
});
