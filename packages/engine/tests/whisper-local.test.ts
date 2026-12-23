import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  deleteInstalledModel,
  getLocalAiStatus,
  transcribeMediaWithLocalWhisper,
  WHISPER_MODEL_CATALOG,
} from "../src/whisper-manager.js";

describe("@editah/engine local Whisper model manager (AI-001/CAP-002)", () => {
  it("exposes 3 MIT models with valid 64-char SHA-256 hashes and rejects path traversal on delete", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "editah-ai-test-"));
    try {
      const entries = Object.values(WHISPER_MODEL_CATALOG);
      expect(entries).toHaveLength(3);
      for (const m of entries) {
        expect(m.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(m.sizeBytes).toBeGreaterThan(10_000_000);
        expect(m.license).toBe("MIT");
      }

      const status = await getLocalAiStatus(tmpRoot);
      expect(status.models).toHaveLength(3);
      expect(status.models.every((m) => !m.installed)).toBe(true);

      const badDelete = await deleteInstalledModel(tmpRoot, "../../etc/passwd");
      expect(badDelete.deleted).toBe(false);
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it("returns a clear error when attempting local transcription before model/runtime download", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "editah-ai-miss-"));
    try {
      await expect(
        transcribeMediaWithLocalWhisper({
          aiRoot: tmpRoot,
          mediaPath: path.join(tmpRoot, "missing.mp4"),
          assetId: "asset-1",
          modelId: "tiny-q5_1",
          language: "id",
        })
      ).rejects.toThrow(/whisper\.cpp|belum diunduh|belum terpasang/i);
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
