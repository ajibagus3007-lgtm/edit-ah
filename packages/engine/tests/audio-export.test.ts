import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  applyEssentialSoundPreset,
  createDefaultProject,
  ESSENTIAL_SOUND_PRESETS,
  secondsToTicks,
  updateAutoDucking,
  upsertClipAudioKeyframe,
} from "@editah/core";
import {
  buildClipKeyframeVolumeFilter,
  buildSidechainDuckFilter,
  buildTrackAudioRackFilters,
  exportProjectToMp4,
  generateSampleMusicBed,
  generateSampleTalkingClip,
  parseEbur128Summary,
  probeHardwareCapabilities,
  probeMediaFile,
} from "../src/index.js";

describe("@editah/engine Pro Audio Suite (M2)", () => {
  it("builds valid FFmpeg filter chains for racks, keyframes, sidechain, and ebur128 parser", () => {
    const rack = ESSENTIAL_SOUND_PRESETS["outdoor-cleanup"].createRack();
    const chain = buildTrackAudioRackFilters(rack).join(",");
    expect(chain).toContain("highpass=f=120.0:p=2");
    expect(chain).toContain("equalizer=f=250.0");
    expect(chain).toContain("afftdn=nr=16.0");
    expect(chain).toContain("agate=threshold=");
    expect(chain).toContain("deesser=");
    expect(chain).toContain("acompressor=");

    const duck = buildSidechainDuckFilter({
      enabled: true,
      duckAmountDb: -12,
      thresholdDb: -24,
      attackMs: 80,
      releaseMs: 320,
    });
    expect(duck).toContain("sidechaincompress=");

    const clip = {
      id: "c1",
      assetId: "a1",
      label: "music",
      kind: "audio" as const,
      timelineStartTicks: 0,
      durationTicks: secondsToTicks(4),
      sourceInTicks: 0,
      sourceOutTicks: secondsToTicks(4),
      speed: 1,
      preservePitch: true,
      transform: { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 },
      audio: {
        gainDb: 0,
        fadeInMs: 0,
        fadeOutMs: 0,
        channelMode: "stereo" as const,
        muted: false,
        autoDeClickMs: 10,
        keyframes: [
          { id: "k1", offsetTicks: 0, gainDb: -6 },
          { id: "k2", offsetTicks: secondsToTicks(2), gainDb: 0 },
        ],
      },
    };
    const vol = buildClipKeyframeVolumeFilter(clip);
    expect(vol).toContain(":eval=frame");
    expect(vol).toContain("if(lt(t,");

    const parsed = parseEbur128Summary(`
Summary:

  Integrated loudness:
    I:         -14.3 LUFS
    Threshold: -24.5 LUFS

  Loudness range:
    LRA:         3.2 LU
    Threshold: -34.5 LUFS
    LRA low:   -15.9 LUFS
    LRA high:  -12.7 LUFS

  True peak:
    Peak:       -1.1 dBFS
`);
    expect(parsed).toEqual({
      integratedLufs: -14.3,
      loudnessRangeLu: 3.2,
      truePeakDbtp: -1.1,
    });
  });

  it("exports real MP4 with Pro Audio Rack + Music Bed + Auto-Ducking + Keyframes + EBU R128 verification", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-m2-test-"));
    try {
      const hw = await probeHardwareCapabilities();
      const videoPath = path.join(tmpDir, "talk.mp4");
      const musicPath = path.join(tmpDir, "music.m4a");
      const outPath = path.join(tmpDir, "out-pro-audio.mp4");

      await generateSampleTalkingClip(videoPath, hw.bestEncoder, 6);
      await generateSampleMusicBed(musicPath, 6);

      const talkAsset = await probeMediaFile(videoPath, "talk-1", "talk.mp4");
      const musicAsset = await probeMediaFile(musicPath, "music-1", "music.m4a");

      let project = createDefaultProject("M2 Audio Verification");
      const addedTalk = addAssetToTimeline(project, talkAsset);
      project = addedTalk.project;
      const addedMusic = addAssetToTimeline(project, musicAsset, {
        trackId: "a2-music",
        startTicks: 0,
      });
      project = addedMusic.project;

      const musicClipId = addedMusic.createdClipIds[0];
      project = applyEssentialSoundPreset(project, "a1-dialogue", "podcast-warm");
      project = updateAutoDucking(project, {
        enabled: true,
        duckAmountDb: -12,
        thresholdDb: -24,
        attackMs: 80,
        releaseMs: 320,
      });
      project = upsertClipAudioKeyframe(project, musicClipId, 0, -6);
      project = upsertClipAudioKeyframe(project, musicClipId, secondsToTicks(3), -2);
      project = upsertClipAudioKeyframe(project, musicClipId, secondsToTicks(5.8), -12);

      const result = await exportProjectToMp4({
        project,
        request: {
          resolution: "720p",
          fps: 30,
          preferredEncoder: hw.bestEncoder,
        },
        assetPaths: {
          "talk-1": videoPath,
          "music-1": musicPath,
        },
        outputPath: outPath,
        encoder: hw.bestEncoder,
      });

      expect(result.verified).toBe(true);
      expect(result.audioCodec).toBe("aac");
      expect(result.sampleRate).toBe(48000);
      expect(result.durationDeltaSec).toBeLessThanOrEqual(0.35);
      expect(result.integratedLufs).not.toBeNull();
      expect(result.truePeakDbtp).not.toBeNull();
      if (result.integratedLufs !== null && result.integratedLufs !== undefined) {
        expect(Math.abs(result.integratedLufs - -14)).toBeLessThanOrEqual(3.0);
      }
      if (result.truePeakDbtp !== null && result.truePeakDbtp !== undefined) {
        expect(result.truePeakDbtp).toBeLessThanOrEqual(-0.7);
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 30_000);
});
