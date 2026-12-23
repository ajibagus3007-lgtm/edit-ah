import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  createDefaultProject,
  secondsToTicks,
  splitClipAtTick,
  toggleClipLink,
  trimClipEdge,
} from "@editah/core";
import {
  enforceCacheQuota,
  exportProjectToMp4,
  extractAudioPeaks,
  generateSampleTalkingClip,
  getDiskStatus,
  probeHardwareCapabilities,
  probeMediaFile,
  resolveDiskPolicy,
} from "../src/index.js";

const tmpRoot = path.join(os.tmpdir(), `editah-engine-test-${Date.now()}`);

afterAll(async () => {
  await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
});

describe("@editah/engine real hardware & FFmpeg integration", () => {
  it("probes hardware encoder availability and resolves tight disk policy accurately", async () => {
    const hw = await probeHardwareCapabilities();
    expect(hw.cpuCores).toBeGreaterThanOrEqual(1);
    expect(hw.availableEncoders.length).toBeGreaterThanOrEqual(1);

    expect(resolveDiskPolicy(3 * 1024 ** 3).policyMode).toBe("ultra-diet");
    expect(resolveDiskPolicy(7.5 * 1024 ** 3).policyMode).toBe("diet");
    expect(resolveDiskPolicy(40 * 1024 ** 3).policyMode).toBe("standard");

    const disk = await getDiskStatus(os.tmpdir(), path.join(tmpRoot, "cache"));
    expect(disk.driveFreeBytes).toBeGreaterThan(0);
  });

  it("evicts oldest cached files via LRU when exceeding quota", async () => {
    const cacheDir = path.join(tmpRoot, "lru");
    await fs.mkdir(cacheDir, { recursive: true });
    const oldFile = path.join(cacheDir, "old.tmp");
    const newFile = path.join(cacheDir, "new.tmp");
    await fs.writeFile(oldFile, Buffer.alloc(1024));
    await fs.utimes(oldFile, new Date(1000), new Date(1000));
    await fs.writeFile(newFile, Buffer.alloc(1024));

    const res = await enforceCacheQuota(cacheDir, 1200);
    expect(res.evictedFiles).toBe(1);
    expect(res.remainingBytes).toBeLessThanOrEqual(1200);
  });

  it("generates sample clip, probes VFR/duration, extracts peaks, and exports real MP4 via HW encoder", async () => {
    const hw = await probeHardwareCapabilities();
    const samplePath = path.join(tmpRoot, "sample.mp4");
    await generateSampleTalkingClip(samplePath, hw.bestEncoder, 3);

    const asset = await probeMediaFile(samplePath, "sample-1", "Sample 3s");
    expect(asset.kind).toBe("video");
    expect(asset.hasAudio).toBe(true);
    expect(asset.width).toBe(720);
    expect(asset.height).toBe(1280);

    const peaks = await extractAudioPeaks(samplePath, 80);
    expect(peaks).toHaveLength(80);
    expect(Math.max(...peaks)).toBeGreaterThan(0.5);

    // Build project with split + unlinked J-cut audio overhang
    let project = createDefaultProject("Engine Export Test");
    const added = addAssetToTimeline(project, asset);
    project = added.project;
    const vClip = project.tracks.find((t) => t.role === "main")!.clips[0];
    const split = splitClipAtTick(project, vClip.id, secondsToTicks(1.5));
    project = split.project;
    const secondA = project.tracks.find((t) => t.role === "dialogue")!.clips[1];
    const unlinked = toggleClipLink(project, secondA.id);
    project = trimClipEdge(unlinked.project, secondA.id, "start", secondsToTicks(1.2));

    const outMp4 = path.join(tmpRoot, "out.mp4");
    const result = await exportProjectToMp4({
      project,
      request: { resolution: "720p", fps: 30 },
      assetPaths: { [asset.id]: samplePath },
      outputPath: outMp4,
      encoder: hw.bestEncoder,
    });

    expect(result.verified).toBe(true);
    expect(result.sizeBytes).toBeGreaterThan(20_000);
    expect(result.durationDeltaSec).toBeLessThanOrEqual(0.35);
    expect(result.audioCodec).toBe("aac");
    console.log("[Edit Ah! M0 Benchmark]", {
      encoderUsed: result.encoderUsed,
      exportDurationMs: result.exportDurationMs,
      realtimeFactor: result.realtimeFactor,
      sizeBytes: result.sizeBytes,
      durationDeltaSec: result.durationDeltaSec,
    });
  });
});
