import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  createDefaultProject,
  MediaAsset,
  secondsToTicks,
  setClipChromaKey,
  setClipVideoFx,
  updateCaptionConfig,
} from "@editah/core";
import {
  buildEditAhZipBytes,
  detectUnsupportedDesktopFeatures,
  parseEditAhInputBytes,
} from "../src/lib/editahZipBrowser.js";

describe("@editah/web Gate 7 — browser .editah PKZIP, security & placeholder preservation", () => {
  it("round-trips .editah in browser, surfaces desktop-only placeholders, and preserves unknown fields", async () => {
    let project = createDefaultProject("Web Review Test");
    const asset: MediaAsset = {
      id: "w-a1",
      name: "talk.mp4",
      kind: "video",
      durationTicks: secondsToTicks(6),
      isVfr: false,
      hasAudio: true,
      sizeBytes: 50000,
      hasProxy: false,
      proxyStatus: "none",
      createdAt: "2026-12-23T00:00:00.000Z",
    };
    project = addAssetToTimeline(project, asset).project;
    const vClipId = project.tracks.find((t) => t.role === "main")!.clips[0].id;
    project = setClipChromaKey(project, vClipId, { enabled: true });
    project = setClipVideoFx(project, vClipId, { presetId: "film-grain", intensity: 0.6 });
    project = updateCaptionConfig(project, { enabled: true, fontFamily: "Impact" });
    (project as unknown as Record<string, unknown>).unsupportedEffects = [{ id: "3d-node", v: 2 }];

    const notices = detectUnsupportedDesktopFeatures(project);
    expect(notices.map((n) => n.id)).toEqual(
      expect.arrayContaining(["chroma-key", "video-fx", "unsupported-effects"])
    );

    const bytes = buildEditAhZipBytes(project);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);

    const parsed = await parseEditAhInputBytes(bytes);
    expect(parsed.manifest?.format).toBe("editah");
    expect(parsed.project.title).toBe("Web Review Test");
    expect((parsed.project as unknown as Record<string, unknown>).unsupportedEffects).toEqual([
      { id: "3d-node", v: 2 },
    ]);
    expect(parsed.project.tracks.find((t) => t.role === "main")!.clips[0].chromaKey?.enabled).toBe(true);
  });

  it("rejects oversized decompression payloads", async () => {
    const project = createDefaultProject("Size Guard");
    const bytes = buildEditAhZipBytes(project);
    await expect(parseEditAhInputBytes(bytes, { maxUncompressedBytes: 128 })).rejects.toThrow(
      /batas aman/i
    );
  });
});
