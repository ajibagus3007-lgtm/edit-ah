import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  applyEssentialSoundPreset,
  applyRoughCutToTimeline,
  applyTransitionToAllScenes,
  createDefaultProject,
  createHistory,
  MediaAsset,
  normalizeProject,
  pushHistory,
  redoHistory,
  secondsToTicks,
  setAssetTranscript,
  setClipColorGrade,
  setClipMotion,
  setClipVideoFx,
  splitClipAtTick,
  undoHistory,
  updateAutoDucking,
  updateCaptionConfig,
  upsertClipAudioKeyframe,
  validateProject,
} from "@editah/core";
import { buildSampleTalkingTranscript } from "../src/index.js";

function makeAsset(id: string, durationSec: number): MediaAsset {
  return {
    id,
    name: `${id}.mp4`,
    kind: "video",
    durationTicks: secondsToTicks(durationSec),
    width: 1080,
    height: 1920,
    fps: 30,
    isVfr: true,
    hasAudio: true,
    sampleRate: 48000,
    sizeBytes: 2_500_000,
    hasProxy: false,
    proxyStatus: "none",
    createdAt: new Date().toISOString(),
  };
}

describe("Milestone M5 — Hardening, Portability & Soak Regression Suite", () => {
  it("survives portable .editah.json round-trip across M1+M2+M3+M4 state", () => {
    let project = createDefaultProject("Portable Roundtrip");
    const asset = makeAsset("clip-m5", 8);
    project = addAssetToTimeline(project, asset).project;

    // M2 Pro Audio
    project = applyEssentialSoundPreset(project, "a1-dialogue", "broadcast-crisp");
    project = updateAutoDucking(project, { enabled: true, duckAmountDb: -14 });
    const aClipId = project.tracks.find((t) => t.role === "dialogue")!.clips[0].id;
    project = upsertClipAudioKeyframe(project, aClipId, secondsToTicks(1), -6);

    // M3 Rough Cut + Captions
    const tr = buildSampleTalkingTranscript(asset.id, [
      { id: "s1", startTicks: 0, endTicks: secondsToTicks(3), energyScore: 0.8, kind: "speech" },
      { id: "s2", startTicks: secondsToTicks(3), endTicks: secondsToTicks(4), energyScore: 0.05, kind: "silence" },
      { id: "s3", startTicks: secondsToTicks(4), endTicks: secondsToTicks(7), energyScore: 0.9, kind: "speech" },
    ]);
    project = setAssetTranscript(project, tr);
    project = applyRoughCutToTimeline(project, asset.id).project;
    project = updateCaptionConfig(project, { enabled: true, styleId: "karaoke-box", fontFamily: "Impact" });

    // M4 Creative FX & Transitions
    project = applyTransitionToAllScenes(project, { type: "smoothleft", durationSec: 0.35 }).project;
    const vClips = project.tracks.find((t) => t.role === "main")!.clips;
    project = setClipColorGrade(project, vClips[0].id, { lookId: "cinematic-teal" });
    project = setClipVideoFx(project, vClips[0].id, { presetId: "film-grain", intensity: 0.5 });
    project = setClipMotion(project, vClips[0].id, { presetId: "ken-burns-in", intensity: 0.6 });

    const serialized = JSON.stringify(project);
    const rehydrated = normalizeProject(JSON.parse(serialized));
    expect(validateProject(rehydrated)).toEqual({ valid: true, errors: [] });
    expect(rehydrated.settings.autoDucking.enabled).toBe(true);
    expect(rehydrated.tracks.find((t) => t.id === "a1-dialogue")?.audioRack?.activePresetId).toBe(
      "broadcast-crisp"
    );
    expect(rehydrated.captions.fontFamily).toBe("Impact");
    expect(rehydrated.tracks.find((t) => t.role === "main")?.clips[0].colorGrade?.lookId).toBe(
      "cinematic-teal"
    );
  });

  it("handles 60-operation soak editing + 50-step bounded undo/redo without state corruption", () => {
    const asset = makeAsset("soak-1", 30);
    let history = createHistory(addAssetToTimeline(createDefaultProject("Soak"), asset).project);

    for (let i = 0; i < 60; i++) {
      let cur = history.present;
      const vClips = cur.tracks.find((t) => t.role === "main")!.clips;
      if (i % 4 === 0 && vClips[0].durationTicks > secondsToTicks(2)) {
        cur = splitClipAtTick(
          cur,
          vClips[0].id,
          vClips[0].timelineStartTicks + Math.floor(vClips[0].durationTicks / 2)
        ).project;
      } else if (i % 4 === 1) {
        cur = setClipVideoFx(cur, vClips[0].id, { presetId: "glow", intensity: (i % 10) / 10 });
      } else if (i % 4 === 2) {
        cur = setClipColorGrade(cur, vClips[0].id, { lookId: "warm-vlog" });
      } else {
        cur = applyEssentialSoundPreset(cur, "a1-dialogue", i % 2 === 0 ? "podcast-warm" : "clear-talking-head");
      }
      expect(validateProject(cur).valid).toBe(true);
      history = pushHistory(history, cur);
    }

    // Bounded history cap check
    expect(history.past.length).toBeLessThanOrEqual(50);

    // Undo 10 steps then redo 5 steps cleanly
    for (let i = 0; i < 10; i++) history = undoHistory(history);
    expect(validateProject(history.present).valid).toBe(true);
    for (let i = 0; i < 5; i++) history = redoHistory(history);
    expect(validateProject(history.present).valid).toBe(true);
  });
});
