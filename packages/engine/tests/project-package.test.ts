import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  addAssetToTimeline,
  createDefaultProject,
  MediaAsset,
  secondsToTicks,
} from "@editah/core";
import {
  buildEditAhPackageBuffer,
  buildZipBuffer,
  computeFileFingerprint,
  parseEditAhPackageBuffer,
} from "../src/editah-package.js";

describe("@editah/engine .editah package & security guards (PRJ-001/PRD §10-11)", () => {
  it("builds valid PKZIP .editah package with manifest.json and preserves unknown fields", () => {
    let project = createDefaultProject("Paket EditAh Test");
    const asset: MediaAsset = {
      id: "asset-pkg-1",
      name: "demo.mp4",
      kind: "video",
      durationTicks: secondsToTicks(5),
      width: 1080,
      height: 1920,
      fps: 30,
      isVfr: false,
      hasAudio: true,
      sampleRate: 48000,
      sizeBytes: 102400,
      fingerprint: "sha256-head64:abcdef0123456789:102400",
      hasProxy: false,
      proxyStatus: "none",
      createdAt: "2026-12-23T00:00:00.000Z",
    };
    project = addAssetToTimeline(project, asset).project;
    (project as unknown as Record<string, unknown>).unsupportedFutureNode = { v: 9 };

    const buf = buildEditAhPackageBuffer(project, "1.0.0");
    expect(buf[0]).toBe(0x50); // P
    expect(buf[1]).toBe(0x4b); // K

    const parsed = parseEditAhPackageBuffer(buf);
    expect(parsed.manifest.format).toBe("editah");
    expect(parsed.manifest.schema_version).toBe(1);
    expect(parsed.manifest.project_id).toBe(project.id);
    expect(parsed.manifest.app_version).toBe("1.0.0");
    expect(parsed.manifest.media_policy).toBe("external-or-collected");
    expect((parsed.project as unknown as Record<string, unknown>).unsupportedFutureNode).toEqual({
      v: 9,
    });
  });

  it("rejects path traversal entries and oversized decompression payloads", () => {
    // Reject path traversal
    expect(() =>
      buildZipBuffer([{ name: "../escape.txt", data: Buffer.from("nope") }])
    ).toThrow(/tidak aman/i);

    // Craft raw ZIP header containing Windows path traversal to test parser guard
    const evilName = Buffer.from("../evil.txt", "utf8");
    const evilData = Buffer.from("x");
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 8); // stored
    lfh.writeUInt32LE(evilData.length, 18);
    lfh.writeUInt32LE(evilData.length, 22);
    lfh.writeUInt16LE(evilName.length, 26);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 10); // stored
    cdh.writeUInt32LE(evilData.length, 20);
    cdh.writeUInt32LE(evilData.length, 24);
    cdh.writeUInt16LE(evilName.length, 28);
    cdh.writeUInt32LE(0, 42);

    const cdOffset = lfh.length + evilName.length + evilData.length;
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(cdh.length + evilName.length, 12);
    eocd.writeUInt32LE(cdOffset, 16);

    const evilZip = Buffer.concat([lfh, evilName, evilData, cdh, evilName, eocd]);
    expect(() => parseEditAhPackageBuffer(evilZip)).toThrow(/path berbahaya/i);

    // Reject oversized archive payload (bomb guard)
    const project = createDefaultProject("Big");
    const bigBuf = buildEditAhPackageBuffer(project);
    expect(() => parseEditAhPackageBuffer(bigBuf, { maxUncompressedBytes: 256 })).toThrow(
      /batas aman/i
    );
  });

  it("computes deterministic file fingerprints", async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "editah-fp-"));
    try {
      const f = path.join(tmp, "sample.bin");
      await fs.writeFile(f, Buffer.alloc(90_000, 0x42));
      const fp1 = await computeFileFingerprint(f);
      const fp2 = await computeFileFingerprint(f);
      expect(fp1).toBe(fp2);
      expect(fp1).toMatch(/^sha256-head64:[a-f0-9]{16}:90000$/);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});
