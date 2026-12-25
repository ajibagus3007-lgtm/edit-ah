import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  applyTransitionToAllScenes,
  createDefaultColorCurves,
  createDefaultProject,
  secondsToTicks,
  setClipColorGrade,
  setClipMotion,
  setClipVideoFx,
  splitClipAtTick,
  updateClipProperties,
  VIDEO_FX_CATALOG,
} from "@editah/core";
import {
  buildClipColorAndFxFilters,
  buildCurvesFilter,
  buildSelectiveColorFilter,
  exportProjectToMp4,
  generateSampleTalkingClip,
  probeHardwareCapabilities,
  probeMediaFile,
} from "../src/index.js";

describe("@editah/engine Creative FX, Color, LUT & Zero-Drift xfade (M4)", () => {
  it("generates valid FFmpeg filters for all 10 Video FX presets", () => {
    for (const fx of VIDEO_FX_CATALOG) {
      const filters = buildClipColorAndFxFilters({
        id: "c1",
        assetId: "a1",
        label: "v",
        kind: "video",
        timelineStartTicks: 0,
        durationTicks: secondsToTicks(2),
        sourceInTicks: 0,
        sourceOutTicks: secondsToTicks(2),
        speed: 1,
        preservePitch: true,
        transform: { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 },
        audio: { gainDb: 0, fadeInMs: 0, fadeOutMs: 0, channelMode: "stereo", muted: false, autoDeClickMs: 10 },
        videoFx: { presetId: fx.id, intensity: 0.7 },
      });
      expect(filters.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("exports real 3-clip MP4 with zero-drift tpad+xfade transitions, Color Looks, FX & Motion via QSV", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-m4-test-"));
    try {
      const hw = await probeHardwareCapabilities();
      const videoPath = path.join(tmpDir, "src.mp4");
      const outPath = path.join(tmpDir, "out-m4.mp4");

      await generateSampleTalkingClip(videoPath, hw.bestEncoder, 6);
      const asset = await probeMediaFile(videoPath, "vid-m4", "src.mp4");

      let project = addAssetToTimeline(createDefaultProject("M4 Creative"), asset).project;
      const c0 = project.tracks.find((t) => t.role === "main")!.clips[0].id;
      const s1 = splitClipAtTick(project, c0, secondsToTicks(2));
      project = s1.project;
      const s2 = splitClipAtTick(project, s1.rightClipId!, secondsToTicks(4));
      project = s2.project;

      const trApplied = applyTransitionToAllScenes(project, {
        type: "smoothleft",
        durationSec: 0.35,
      });
      project = trApplied.project;
      const vClips = project.tracks.find((t) => t.role === "main")!.clips;

      project = setClipColorGrade(project, vClips[0].id, { lookId: "cinematic-teal" });
      project = setClipVideoFx(project, vClips[0].id, { presetId: "film-grain", intensity: 0.6 });
      project = updateClipProperties(project, vClips[0].id, { transform: { rotation: 8, x: 0.05 } });
      project = setClipVideoFx(project, vClips[1].id, { presetId: "rgb-glitch", intensity: 0.55 });
      project = setClipMotion(project, vClips[1].id, { presetId: "pan-left", intensity: 0.6 });
      project = setClipVideoFx(project, vClips[2].id, { presetId: "vignette", intensity: 0.65 });
      project = setClipMotion(project, vClips[2].id, { presetId: "ken-burns-in", intensity: 0.7 });

      const result = await exportProjectToMp4({
        project,
        request: { resolution: "720p", fps: 30, preferredEncoder: hw.bestEncoder },
        assetPaths: { [asset.id]: videoPath },
        outputPath: outPath,
        encoder: hw.bestEncoder,
        lutsDir: tmpDir,
      });

      expect(result.verified).toBe(true);
      expect(result.transitionsAppliedCount).toBe(2);
      expect(result.fxClipsCount).toBe(3);
      expect(result.durationDeltaSec).toBeLessThanOrEqual(0.25);
      expect(result.audioCodec).toBe("aac");
      expect(result.sampleRate).toBe(48000);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 40_000);

  it("builds FFmpeg curves/selectivecolor filters and exports real MP4 with Fase 5 grading + CC0 text SFX", async () => {
    const curves = createDefaultColorCurves();
    curves.master[2] = { x: 0.5, y: 0.6 };
    curves.r[2] = { x: 0.5, y: 0.56 };
    expect(buildCurvesFilter(curves)).toContain("curves=master='");
    expect(buildCurvesFilter(createDefaultColorCurves())).toBeNull();
    expect(buildSelectiveColorFilter({ reds: { c: 0.2, m: -0.1, y: 0, k: 0 } })).toContain(
      "selectivecolor=reds='0.20 -0.10 0.00 0.00'"
    );
    expect(buildSelectiveColorFilter({})).toBeNull();

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-f5-color-"));
    try {
      const hw = await probeHardwareCapabilities();
      const videoPath = path.join(tmpDir, "src.mp4");
      const outPath = path.join(tmpDir, "out-f5.mp4");
      await generateSampleTalkingClip(videoPath, hw.bestEncoder, 2);
      const asset = await probeMediaFile(videoPath, "vid-f5", "src.mp4");

      const popPath = path.resolve(process.cwd(), "assets/sfx/pop-medium-in.m4a");
      const popAsset = await probeMediaFile(popPath, "sfx-pop-medium-in", "SFX Teks: Pop Masuk");

      let project = addAssetToTimeline(createDefaultProject("Fase 5 Color + SFX"), asset).project;
      const clipId = project.tracks.find((t) => t.role === "main")!.clips[0].id;
      project = setClipColorGrade(project, clipId, {
        curves,
        selectiveColor: {
          reds: { c: 0.15, m: -0.05, y: 0.08, k: 0 },
          whites: { c: 0, m: 0, y: 0, k: -0.06 },
        },
      });
      project.assets[popAsset.id] = popAsset;
      const sfxTrack = project.tracks.find((t) => t.role === "sfx")!;
      sfxTrack.clips.push({
        id: "sfx-txt-test",
        assetId: popAsset.id,
        label: "SFX Teks: Pop Masuk",
        kind: "audio",
        timelineStartTicks: secondsToTicks(0.4),
        durationTicks: Math.max(24000, popAsset.durationTicks),
        sourceInTicks: 0,
        sourceOutTicks: popAsset.durationTicks,
        speed: 1,
        preservePitch: true,
        transform: { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 },
        audio: { gainDb: -10, fadeInMs: 4, fadeOutMs: 20, channelMode: "stereo", muted: false, autoDeClickMs: 4, keyframes: [] },
      });

      const result = await exportProjectToMp4({
        project,
        request: { resolution: "720p", fps: 30, preferredEncoder: hw.bestEncoder },
        assetPaths: { [asset.id]: videoPath, [popAsset.id]: popPath },
        outputPath: outPath,
        encoder: hw.bestEncoder,
      });

      expect(result.verified).toBe(true);
      expect(result.fxClipsCount).toBe(1);
      expect(result.audioCodec).toBe("aac");
      expect(result.durationDeltaSec).toBeLessThanOrEqual(0.25);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 40_000);
});
