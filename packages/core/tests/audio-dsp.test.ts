import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  applyEssentialSoundPreset,
  clearClipAudioKeyframes,
  createDefaultProject,
  EditAhProject,
  ESSENTIAL_SOUND_PRESETS,
  EssentialSoundPresetId,
  evaluateClipAudioGainDbAtOffset,
  MediaAsset,
  normalizeProject,
  removeClipAudioKeyframe,
  secondsToTicks,
  splitClipAtTick,
  updateAutoDucking,
  updateTrackAudioRack,
  upsertClipAudioKeyframe,
  validateProject,
} from "../src/index.js";

function makeAudioAsset(): MediaAsset {
  return {
    id: "music-1",
    name: "bg.m4a",
    kind: "audio",
    durationTicks: secondsToTicks(6),
    isVfr: false,
    hasAudio: true,
    sampleRate: 48000,
    sizeBytes: 120_000,
    hasProxy: false,
    proxyStatus: "none",
    createdAt: new Date().toISOString(),
  };
}

describe("@editah/core Pro Audio Suite (M2)", () => {
  it("normalizes legacy M1 projects cleanly and passes validation", () => {
    const base = createDefaultProject("Legacy M1");
    const legacy = {
      ...base,
      settings: {
        aspectRatio: base.settings.aspectRatio,
        width: base.settings.width,
        height: base.settings.height,
        fps: base.settings.fps,
        sampleRate: base.settings.sampleRate,
        magneticMainTrack: base.settings.magneticMainTrack,
        targetLoudnessLufs: base.settings.targetLoudnessLufs,
        truePeakCeilingDbtp: base.settings.truePeakCeilingDbtp,
      },
      tracks: base.tracks.map(({ audioRack: _drop, ...rest }) => rest),
    } as unknown as EditAhProject;

    const upgraded = normalizeProject(legacy);
    expect(upgraded.settings.autoDucking.enabled).toBe(false);
    expect(upgraded.tracks.find((t) => t.id === "a1-dialogue")?.audioRack?.eq.bands).toHaveLength(5);
    expect(upgraded.tracks.find((t) => t.id === "a2-music")?.audioRack?.compressor.enabled).toBe(false);
    expect(validateProject(upgraded)).toEqual({ valid: true, errors: [] });
  });

  it("applies all 5 Essential Sound presets with distinct editable racks", () => {
    let project = createDefaultProject("Presets");
    const ids: EssentialSoundPresetId[] = [
      "clear-talking-head",
      "podcast-warm",
      "outdoor-cleanup",
      "broadcast-crisp",
      "flat-reset",
    ];

    const thresholds = new Set<number>();
    for (const id of ids) {
      project = applyEssentialSoundPreset(project, "a1-dialogue", id);
      const track = project.tracks.find((t) => t.id === "a1-dialogue")!;
      expect(track.audioRack?.activePresetId).toBe(id);
      expect(ESSENTIAL_SOUND_PRESETS[id].name.length).toBeGreaterThan(0);
      expect(validateProject(project).valid).toBe(true);
      thresholds.add(track.audioRack!.compressor.thresholdDb);
    }
    expect(thresholds.size).toBeGreaterThanOrEqual(4);
  });

  it("clamps rack edits and marks activePresetId as custom", () => {
    let project = applyEssentialSoundPreset(
      createDefaultProject("Clamp"),
      "a1-dialogue",
      "podcast-warm"
    );
    project = updateTrackAudioRack(project, "a1-dialogue", (rack) => ({
      ...rack,
      eq: {
        ...rack.eq,
        bands: rack.eq.bands.map((b) =>
          b.id === "presence" ? { ...b, freqHz: 99999, gainDb: 42, q: 99 } : b
        ),
      },
      denoise: { ...rack.denoise, reductionDb: 90 },
      compressor: { ...rack.compressor, thresholdDb: -99, ratio: 40 },
    }));

    const rack = project.tracks.find((t) => t.id === "a1-dialogue")!.audioRack!;
    const presence = rack.eq.bands.find((b) => b.id === "presence")!;
    expect(rack.activePresetId).toBe("custom");
    expect(presence.freqHz).toBe(20000);
    expect(presence.gainDb).toBe(18);
    expect(presence.q).toBe(10);
    expect(rack.denoise.reductionDb).toBe(30);
    expect(rack.compressor.thresholdDb).toBe(-40);
    expect(rack.compressor.ratio).toBe(20);
    expect(validateProject(project).valid).toBe(true);
  });

  it("interpolates and splits clip audio rubber-band keyframes cleanly", () => {
    const added = addAssetToTimeline(createDefaultProject("KF"), makeAudioAsset());
    let project = added.project;
    const clipId = added.createdClipIds[0];

    project = upsertClipAudioKeyframe(project, clipId, secondsToTicks(1), -12);
    project = upsertClipAudioKeyframe(project, clipId, secondsToTicks(3), 0);
    project = upsertClipAudioKeyframe(project, clipId, secondsToTicks(5), -24);

    let clip = project.tracks.find((t) => t.id === "a2-music")!.clips[0];
    expect(clip.audio.keyframes).toHaveLength(3);
    expect(evaluateClipAudioGainDbAtOffset(clip, secondsToTicks(0))).toBe(-12);
    expect(evaluateClipAudioGainDbAtOffset(clip, secondsToTicks(2))).toBeCloseTo(-6, 1);
    expect(evaluateClipAudioGainDbAtOffset(clip, secondsToTicks(4))).toBeCloseTo(-12, 1);
    expect(evaluateClipAudioGainDbAtOffset(clip, secondsToTicks(6))).toBe(-24);

    const split = splitClipAtTick(project, clipId, secondsToTicks(2.5));
    const musicClips = split.project.tracks.find((t) => t.id === "a2-music")!.clips;
    expect(musicClips).toHaveLength(2);
    expect(musicClips[0].audio.keyframes).toHaveLength(1);
    expect(musicClips[1].audio.keyframes).toHaveLength(2);
    expect(musicClips[1].audio.keyframes![0].offsetTicks).toBeCloseTo(secondsToTicks(0.5), -2);

    const kfId = musicClips[0].audio.keyframes![0].id;
    const afterRemove = removeClipAudioKeyframe(split.project, musicClips[0].id, kfId);
    clip = afterRemove.tracks.find((t) => t.id === "a2-music")!.clips[0];
    expect(clip.audio.keyframes).toHaveLength(0);

    const afterClear = clearClipAudioKeyframes(split.project, musicClips[1].id);
    expect(afterClear.tracks.find((t) => t.id === "a2-music")!.clips[1].audio.keyframes).toHaveLength(0);
  });

  it("clamps Auto-Ducking parameters immutably", () => {
    const base = createDefaultProject("Duck");
    const updated = updateAutoDucking(base, {
      enabled: true,
      duckAmountDb: -40,
      thresholdDb: -5,
      attackMs: 5,
      releaseMs: 5000,
    });
    expect(base.settings.autoDucking.enabled).toBe(false);
    expect(updated.settings.autoDucking).toEqual({
      enabled: true,
      duckAmountDb: -24,
      thresholdDb: -10,
      attackMs: 20,
      releaseMs: 1200,
    });
    expect(validateProject(updated).valid).toBe(true);
  });
});
