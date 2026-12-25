import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ensureAudioPreviewForAsset,
  ensureFilmstripForAsset,
  ensureProxyForAsset,
  generateSampleTalkingClip,
  isCodecLikelyUnsupportedInBrowser,
  probeHardwareCapabilities,
} from "../src/index.js";

describe("@editah/engine Fase 1 — atomic GOP-8 browser-safe proxy", () => {
  it("flags codecs that commonly cause black-screen video in Chromium", () => {
    expect(isCodecLikelyUnsupportedInBrowser("hevc")).toBe(true);
    expect(isCodecLikelyUnsupportedInBrowser("h265")).toBe(true);
    expect(isCodecLikelyUnsupportedInBrowser("mpeg4")).toBe(true);
    expect(isCodecLikelyUnsupportedInBrowser("prores")).toBe(true);
    expect(isCodecLikelyUnsupportedInBrowser("h264")).toBe(false);
    expect(isCodecLikelyUnsupportedInBrowser("vp9")).toBe(false);
    expect(isCodecLikelyUnsupportedInBrowser("av1")).toBe(false);
  });

  it("generates an atomic GOP-8 proxy with version revision and leaves zero .tmp.mp4", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-proxy-f1-"));
    try {
      const hw = await probeHardwareCapabilities();
      const srcPath = path.join(tmpDir, "src.mp4");
      const proxyDir = path.join(tmpDir, "proxies");
      await generateSampleTalkingClip(srcPath, hw.bestEncoder, 3);

      const res = await ensureProxyForAsset({
        assetId: "asset-f1",
        sourcePath: srcPath,
        proxyDir,
        hwEncoder: hw.bestEncoder,
        isVfr: false,
        sourceHeight: 720,
        sourceCodec: "h264",
        ramProfile: "max",
      });

      expect(res.status).toBe("ready");
      expect(res.proxyPath).toBeTruthy();
      expect((res.proxyRev ?? 0) > 0).toBe(true);

      const files = await fs.readdir(proxyDir);
      expect(files.some((f) => f.endsWith(".tmp.mp4"))).toBe(false);
      expect(files.includes("asset-f1.proxy.mp4")).toBe(true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 30_000);

  it("extracts an atomic .audio.m4a preview stream with zero .audio.tmp.m4a leftovers", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-audio-proxy-"));
    try {
      const hw = await probeHardwareCapabilities();
      const srcPath = path.join(tmpDir, "src.mp4");
      const proxyDir = path.join(tmpDir, "proxies");
      await generateSampleTalkingClip(srcPath, hw.bestEncoder, 3);

      const res = await ensureAudioPreviewForAsset({
        assetId: "asset-a1",
        sourcePath: srcPath,
        proxyDir,
      });

      expect(res.status).toBe("ready");
      expect(res.audioProxyPath).toBeTruthy();
      expect((res.audioProxyRev ?? 0) > 0).toBe(true);

      const files = await fs.readdir(proxyDir);
      expect(files.some((f) => f.endsWith(".tmp.m4a"))).toBe(false);
      expect(files.includes("asset-a1.audio.m4a")).toBe(true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 30_000);

  it("generates an atomic JPEG filmstrip sprite with zero .strip.tmp.jpg leftovers", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-strip-"));
    try {
      const hw = await probeHardwareCapabilities();
      const srcPath = path.join(tmpDir, "src.mp4");
      const proxyDir = path.join(tmpDir, "proxies");
      await generateSampleTalkingClip(srcPath, hw.bestEncoder, 4);

      const res = await ensureFilmstripForAsset({
        assetId: "asset-strip1",
        sourcePath: srcPath,
        proxyDir,
        durationSec: 4,
      });

      expect(res.filmstripPath).toBeTruthy();
      expect(res.frameCount).toBeGreaterThanOrEqual(4);
      const buf = await fs.readFile(res.filmstripPath!);
      expect(buf.byteLength).toBeGreaterThanOrEqual(512);
      expect(buf[0]).toBe(0xff);
      expect(buf[1]).toBe(0xd8);

      const files = await fs.readdir(proxyDir);
      expect(files.some((f) => f.endsWith(".tmp.jpg"))).toBe(false);
      expect(files.includes("asset-strip1.strip.jpg")).toBe(true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 30_000);
});
