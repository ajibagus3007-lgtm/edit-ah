import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  addGraphicOverlay,
  createDefaultProject,
  secondsToTicks,
  updateClipProperties,
  upsertClipTransformKeyframe,
} from "@editah/core";
import {
  ExportCancelledError,
  exportProjectToMp4,
  generateSampleTalkingClip,
  probeHardwareCapabilities,
  probeMediaFile,
} from "../src/index.js";

describe("@editah/engine Task 1C+1D — keyframes, overlays, atomic export & cancel", () => {
  it("exports real MP4 with animated transform keyframes + text & shape overlays and leaves no .tmp.mp4", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-1cd-"));
    try {
      const hw = await probeHardwareCapabilities();
      const samplePath = path.join(tmpDir, "src.mp4");
      const outPath = path.join(tmpDir, "out.mp4");

      await generateSampleTalkingClip(samplePath, hw.bestEncoder, 3);
      const asset = await probeMediaFile(samplePath, "src-1cd", "src.mp4");

      let project = createDefaultProject("Motion Overlay Export");
      project = addAssetToTimeline(project, asset).project;
      const vClipId = project.tracks.find((t) => t.role === "main")!.clips[0].id;
      project = upsertClipTransformKeyframe(project, vClipId, 0, { x: -0.15, y: 0 }, "linear");
      project = upsertClipTransformKeyframe(
        project,
        vClipId,
        secondsToTicks(2.5),
        { x: 0.15, y: 0 },
        "ease-out"
      );

      project = addGraphicOverlay(project, {
        kind: "text",
        label: "Judul",
        text: "EditAh Motion",
        startTicks: secondsToTicks(0.2),
        durationTicks: secondsToTicks(2.0),
        x: 0,
        y: -0.4,
        widthPct: 78,
        fontSizePx: 42,
        color: "#FFFDF9",
        bgColor: "#111318",
        opacity: 0.92,
      }).project;

      project = addGraphicOverlay(project, {
        kind: "shape",
        label: "Badge",
        text: "BARU",
        shapeType: "badge",
        startTicks: secondsToTicks(0.4),
        durationTicks: secondsToTicks(1.8),
        x: 0.3,
        y: 0.35,
        widthPct: 24,
        fontSizePx: 26,
        color: "#111318",
        bgColor: "#FF6B1A",
        opacity: 1,
      }).project;

      const stages: string[] = [];
      const res = await exportProjectToMp4({
        project,
        request: { resolution: "720p", fps: 30, preferredEncoder: hw.bestEncoder },
        assetPaths: { [asset.id]: samplePath },
        outputPath: outPath,
        encoder: hw.bestEncoder,
        onStage: (st) => {
          if (!stages.includes(st)) stages.push(st);
        },
      });

      expect(res.verified).toBe(true);
      expect(res.overlaysRenderedCount).toBe(2);
      expect(stages).toEqual(expect.arrayContaining(["preparing", "encoding", "verifying"]));

      const finalExists = await fs.stat(outPath).then((s) => s.size > 0).catch(() => false);
      const tmpExists = await fs.stat(`${outPath}.tmp.mp4`).then(() => true).catch(() => false);
      expect(finalExists).toBe(true);
      expect(tmpExists).toBe(false);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 30_000);

  it("cancels export cleanly via AbortSignal and deletes temp output", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-cancel-"));
    try {
      const hw = await probeHardwareCapabilities();
      const samplePath = path.join(tmpDir, "src.mp4");
      const outPath = path.join(tmpDir, "cancelled.mp4");
      await generateSampleTalkingClip(samplePath, hw.bestEncoder, 2);
      const asset = await probeMediaFile(samplePath, "src-cancel", "src.mp4");
      const project = addAssetToTimeline(createDefaultProject("Cancel Test"), asset).project;

      const ac = new AbortController();
      ac.abort();

      await expect(
        exportProjectToMp4({
          project,
          request: { resolution: "720p", fps: 30, preferredEncoder: hw.bestEncoder },
          assetPaths: { [asset.id]: samplePath },
          outputPath: outPath,
          encoder: hw.bestEncoder,
          signal: ac.signal,
        })
      ).rejects.toBeInstanceOf(ExportCancelledError);

      const finalExists = await fs.stat(outPath).then(() => true).catch(() => false);
      const tmpExists = await fs.stat(`${outPath}.tmp.mp4`).then(() => true).catch(() => false);
      expect(finalExists).toBe(false);
      expect(tmpExists).toBe(false);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 20_000);

  it("exports real MP4 with zoom-out/zoom-in scale (0.6->1.3), rotate, opacity(T), ease-in-out, blur-bg & flipH", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-fase2-kf-"));
    try {
      const hw = await probeHardwareCapabilities();
      const samplePath = path.join(tmpDir, "src.mp4");
      const outPath = path.join(tmpDir, "fase2-out.mp4");
      await generateSampleTalkingClip(samplePath, hw.bestEncoder, 2);
      const asset = await probeMediaFile(samplePath, "src-f2", "src.mp4");

      let project = addAssetToTimeline(createDefaultProject("Fase 2 Parity"), asset).project;
      const vClipId = project.tracks.find((t) => t.role === "main")!.clips[0].id;
      project = updateClipProperties(project, vClipId, {
        transform: { fitMode: "blur-bg", flipH: true, flipV: false },
      });
      project = upsertClipTransformKeyframe(
        project,
        vClipId,
        0,
        { x: -0.1, y: -0.05, scale: 0.6, rotation: -15, opacity: 0.4 },
        "linear"
      );
      project = upsertClipTransformKeyframe(
        project,
        vClipId,
        secondsToTicks(1.8),
        { x: 0.1, y: 0.05, scale: 1.3, rotation: 15, opacity: 1.0 },
        "ease-in-out"
      );

      const res = await exportProjectToMp4({
        project,
        request: { resolution: "720p", fps: 30, preferredEncoder: hw.bestEncoder },
        assetPaths: { [asset.id]: samplePath },
        outputPath: outPath,
        encoder: hw.bestEncoder,
      });

      expect(res.verified).toBe(true);
      expect(res.durationDeltaSec).toBeLessThanOrEqual(0.35);
      const st = await fs.stat(outPath);
      expect(st.size).toBeGreaterThan(10_000);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 45_000);
});
