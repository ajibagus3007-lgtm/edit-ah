import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createDefaultProject,
  getDefaultSfxIdForTransition,
  normalizeProject,
  TRANSITION_CATALOG,
} from "../src/index.js";

describe("@editah/core Fase 2 — 58 native transitions, A3 SFX & CC0 catalog integrity", () => {
  it("exposes 58 unique FFmpeg xfade transitions mapped to existing bundled CC0 SFX", () => {
    expect(TRANSITION_CATALOG.length).toBe(58);
    const ids = new Set(TRANSITION_CATALOG.map((t) => t.type));
    expect(ids.size).toBe(58);

    const manifestPath = path.resolve(__dirname, "../../../assets/sfx/manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
      license: string;
      count: number;
      sounds: Array<{ id: string; fileName: string; license: string }>;
    };
    expect(manifest.license).toBe("CC0-1.0");
    expect(manifest.sounds.length).toBeGreaterThanOrEqual(24);
    const sfxIds = new Set(manifest.sounds.map((s) => s.id));

    for (const tr of TRANSITION_CATALOG) {
      expect(sfxIds.has(tr.defaultSfxId)).toBe(true);
      expect(getDefaultSfxIdForTransition(tr.type)).toBe(tr.defaultSfxId);
    }
  });

  it("includes A3 SFX track in new projects and upgrades legacy projects safely", () => {
    const fresh = createDefaultProject("SFX Fresh");
    expect(fresh.tracks.some((t) => t.role === "sfx" && t.id === "a3-sfx")).toBe(true);

    const legacy = {
      ...fresh,
      tracks: fresh.tracks.filter((t) => t.role !== "sfx"),
    };
    const upgraded = normalizeProject(legacy);
    expect(upgraded.tracks.some((t) => t.role === "sfx")).toBe(true);
  });
});
