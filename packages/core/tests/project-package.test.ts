import { describe, expect, it } from "vitest";
import {
  createDefaultProject,
  MediaAsset,
  normalizeProject,
  relinkAssetInProject,
  validateProject,
} from "../src/schema.js";
import { secondsToTicks } from "../src/timebase.js";
import { addAssetToTimeline } from "../src/timeline-ops.js";

function makeAsset(id: string, durationSec: number): MediaAsset {
  return {
    id,
    name: `${id}.mp4`,
    kind: "video",
    durationTicks: secondsToTicks(durationSec),
    width: 1080,
    height: 1920,
    fps: 30,
    isVfr: false,
    hasAudio: true,
    sampleRate: 48000,
    sizeBytes: 1_200_000,
    fingerprint: `sha256-head64:0123456789abcdef:${1_200_000}`,
    hasProxy: false,
    proxyStatus: "none",
    createdAt: "2026-12-23T00:00:00.000Z",
  };
}

describe("@editah/core Task 1B — unknown-field preservation & relink", () => {
  it("preserves unknown top-level, track, clip, caption, roughCut, audioRack, and asset fields", () => {
    let project = createDefaultProject("Future Compat");
    const asset = makeAsset("a1", 8);
    project = addAssetToTimeline(project, asset).project;

    const withUnknown = JSON.parse(JSON.stringify(project)) as Record<string, unknown>;
    withUnknown.futureTopFlag = "v2-ready";
    withUnknown.unsupportedEffects = [{ id: "3d-camera", params: { fov: 50 } }];

    const cap = withUnknown.captions as Record<string, unknown>;
    cap.futureShadowBlur = 12;

    const rc = withUnknown.roughCut as Record<string, unknown>;
    rc.futureModelTag = "whisper-large-v3";

    const assets = withUnknown.assets as Record<string, Record<string, unknown>>;
    assets.a1.futureCameraLog = "slog3";

    const tracks = withUnknown.tracks as Array<Record<string, unknown>>;
    tracks[1].futureTrackTag = "hdr-placeholder";
    const clips = tracks[1].clips as Array<Record<string, unknown>>;
    clips[0].unsupportedEffects = [{ id: "optical-flow", strength: 0.7 }];
    const audioTrack = tracks.find((t) => t.kind === "audio")!;
    (audioTrack.audioRack as Record<string, unknown>).futureSpatialMode = "atmos";

    const normalized = normalizeProject(withUnknown as unknown as typeof project);
    expect(validateProject(normalized)).toEqual({ valid: true, errors: [] });

    const out = normalized as unknown as Record<string, unknown>;
    expect(out.futureTopFlag).toBe("v2-ready");
    expect(out.unsupportedEffects).toEqual([{ id: "3d-camera", params: { fov: 50 } }]);
    expect((out.captions as Record<string, unknown>).futureShadowBlur).toBe(12);
    expect((out.roughCut as Record<string, unknown>).futureModelTag).toBe("whisper-large-v3");
    expect((out.assets as Record<string, Record<string, unknown>>).a1.futureCameraLog).toBe("slog3");
    const outTracks = out.tracks as Array<Record<string, unknown>>;
    expect(outTracks[1].futureTrackTag).toBe("hdr-placeholder");
    expect(((outTracks[1].clips as Array<Record<string, unknown>>)[0]).unsupportedEffects).toEqual([
      { id: "optical-flow", strength: 0.7 },
    ]);
    expect(
      (outTracks.find((t) => t.kind === "audio")!.audioRack as Record<string, unknown>)
        .futureSpatialMode
    ).toBe("atmos");
  });

  it("relinks an asset while keeping clip positions/FX intact and clamps only when shorter", () => {
    let project = createDefaultProject("Relink Test");
    const asset = makeAsset("clip-orig", 10);
    project = addAssetToTimeline(project, asset).project;

    const mainTrack = project.tracks.find((t) => t.role === "main")!;
    const clipId = mainTrack.clips[0].id;
    const origStart = mainTrack.clips[0].timelineStartTicks;

    // Relink with longer media -> zero clamping
    const longer = makeAsset("replacement-long", 14);
    longer.name = "moved-folder.mp4";
    const resLong = relinkAssetInProject(project, "clip-orig", longer);
    expect(resLong.affectedClipCount).toBe(2); // main video + linked audio
    expect(resLong.durationClamped).toBe(false);
    expect(resLong.project.assets["clip-orig"].name).toBe("moved-folder.mp4");
    expect(resLong.project.tracks.find((t) => t.role === "main")!.clips[0].id).toBe(clipId);
    expect(
      resLong.project.tracks.find((t) => t.role === "main")!.clips[0].timelineStartTicks
    ).toBe(origStart);

    // Relink with shorter media -> safely clamps sourceOutTicks & durationTicks
    const shorter = makeAsset("replacement-short", 4);
    const resShort = relinkAssetInProject(resLong.project, "clip-orig", shorter);
    expect(resShort.durationClamped).toBe(true);
    const clampedClip = resShort.project.tracks.find((t) => t.role === "main")!.clips[0];
    expect(clampedClip.sourceOutTicks).toBe(secondsToTicks(4));
    expect(clampedClip.durationTicks).toBe(secondsToTicks(4));
  });
});
