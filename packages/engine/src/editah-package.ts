import crypto from "node:crypto";
import fs from "node:fs/promises";
import zlib from "node:zlib";
import {
  EditAhPackageManifest,
  EditAhProject,
  normalizeProject,
  validateProject,
} from "@editah/core";

const DEFAULT_MAX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
const CHUNK_64K = 64 * 1024;

// Precompute IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function isSafeArchiveEntryName(name: string): boolean {
  if (!name || name.length > 260) return false;
  if (name.includes("\0") || name.includes("\\")) return false;
  if (name.startsWith("/")) return false;
  if (/^[a-zA-Z]:/.test(name)) return false;
  const parts = name.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) return false;
  return name === "manifest.json" || name === "project.json" || name.startsWith("assets/");
}

export function buildZipBuffer(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    if (!isSafeArchiveEntryName(entry.name)) {
      throw new Error(`Nama entri arsip tidak aman: ${entry.name}`);
    }
    const nameBuf = Buffer.from(entry.name, "utf8");
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });
    const checksum = crc32(uncompressed);

    // Local File Header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(8, 8); // deflate
    lfh.writeUInt16LE(0, 10); // mod time
    lfh.writeUInt16LE(0, 12); // mod date
    lfh.writeUInt32LE(checksum, 14);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(uncompressed.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra len

    localParts.push(lfh, nameBuf, compressed);

    // Central Directory Header (46 bytes + name)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    cdh.writeUInt16LE(8, 10); // deflate
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0, 14);
    cdh.writeUInt32LE(checksum, 16);
    cdh.writeUInt32LE(compressed.length, 20);
    cdh.writeUInt32LE(uncompressed.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30); // extra len
    cdh.writeUInt16LE(0, 32); // comment len
    cdh.writeUInt16LE(0, 34); // disk start
    cdh.writeUInt16LE(0, 36); // internal attrs
    cdh.writeUInt32LE(0, 38); // external attrs
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk no
  eocd.writeUInt16LE(0, 6); // cd disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

export function extractZipEntriesSafe(
  buf: Buffer,
  options?: { maxUncompressedBytes?: number }
): Map<string, Buffer> {
  const maxBytes = options?.maxUncompressedBytes ?? DEFAULT_MAX_UNCOMPRESSED_BYTES;
  if (buf.length < 22 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error("Format arsip .editah tidak valid (header PKZIP hilang).");
  }

  const eocdOff = findEocdOffset(buf);
  if (eocdOff < 0) {
    throw new Error("Format arsip .editah tidak valid (Central Directory tidak ditemukan).");
  }

  const entryCount = buf.readUInt16LE(eocdOff + 10);
  const cdOffset = buf.readUInt32LE(eocdOff + 16);
  if (cdOffset + 0 > buf.length || entryCount > 512) {
    throw new Error("Arsip .editah ditolak: struktur direktori tidak wajar.");
  }

  const out = new Map<string, Buffer>();
  let totalUncompressed = 0;
  let pos = cdOffset;

  for (let i = 0; i < entryCount; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error("Arsip .editah rusak pada entri direktori.");
    }
    const method = buf.readUInt16LE(pos + 10);
    const expectedCrc = buf.readUInt32LE(pos + 16);
    const compSize = buf.readUInt32LE(pos + 20);
    const declaredSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOff = buf.readUInt32LE(pos + 42);

    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    pos += 46 + nameLen + extraLen + commentLen;

    if (!isSafeArchiveEntryName(name)) {
      throw new Error("Arsip .editah ditolak: terdeteksi path berbahaya.");
    }
    if (declaredSize > maxBytes || totalUncompressed + declaredSize > maxBytes) {
      throw new Error("Arsip .editah ditolak: ukuran melebihi batas aman.");
    }
    if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== 0x04034b50) {
      throw new Error("Arsip .editah rusak pada header file lokal.");
    }

    const lfNameLen = buf.readUInt16LE(localOff + 26);
    const lfExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lfNameLen + lfExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) {
      throw new Error("Arsip .editah terpotong atau korup.");
    }

    const rawSlice = buf.subarray(dataStart, dataEnd);
    let data: Buffer;
    if (method === 0) {
      if (rawSlice.length > maxBytes) {
        throw new Error("Arsip .editah ditolak: ukuran melebihi batas aman.");
      }
      data = Buffer.from(rawSlice);
    } else if (method === 8) {
      try {
        data = zlib.inflateRawSync(rawSlice, { maxOutputLength: maxBytes });
      } catch {
        throw new Error("Arsip .editah ditolak: ukuran melebihi batas aman.");
      }
    } else {
      throw new Error(`Metode kompresi arsip tidak didukung: ${method}.`);
    }

    totalUncompressed += data.length;
    if (totalUncompressed > maxBytes) {
      throw new Error("Arsip .editah ditolak: ukuran melebihi batas aman.");
    }
    if (crc32(data) !== expectedCrc) {
      throw new Error(`Checksum CRC32 tidak cocok pada ${name}.`);
    }

    out.set(name, data);
  }

  return out;
}

export function deriveRequiredCapabilities(project: EditAhProject): string[] {
  const caps = new Set<string>();
  const hasWhisper = Object.values(project.transcripts ?? {}).some(
    (tr) => tr.provider === "whisper-local"
  );
  if (hasWhisper) caps.add("whisper-local");
  if ((project.customLuts?.length ?? 0) > 0) caps.add("lut");
  if ((project.customFonts?.length ?? 0) > 0) caps.add("custom-fonts");
  if (project.captions?.enabled) caps.add("word-captions");

  for (const track of project.tracks ?? []) {
    if (track.audioRack && track.audioRack.activePresetId !== "flat-reset") {
      caps.add("pro-audio");
    }
    for (const clip of track.clips ?? []) {
      if (clip.chromaKey?.enabled) caps.add("chroma-key");
      if (clip.videoFx && clip.videoFx.presetId !== "none") caps.add("video-fx");
      if (clip.transitionIn && clip.transitionIn.type !== "none") caps.add("transitions");
    }
  }
  return Array.from(caps).sort();
}

export function buildEditAhPackageBuffer(
  project: EditAhProject,
  appVersion = "0.1.0"
): Buffer {
  const manifest: EditAhPackageManifest = {
    format: "editah",
    schema_version: 1,
    project_id: project.id,
    app_version: appVersion,
    project_name: project.title,
    created_at: project.createdAt,
    updated_at: project.updatedAt,
    required_capabilities: deriveRequiredCapabilities(project),
    media_policy: "external-or-collected",
  };

  return buildZipBuffer([
    { name: "manifest.json", data: Buffer.from(JSON.stringify(manifest, null, 2), "utf8") },
    { name: "project.json", data: Buffer.from(JSON.stringify(project, null, 2), "utf8") },
  ]);
}

export function parseEditAhPackageBuffer(
  buf: Buffer,
  options?: { maxUncompressedBytes?: number }
): { manifest: EditAhPackageManifest; project: EditAhProject } {
  const entries = extractZipEntriesSafe(buf, options);
  const manifestBuf = entries.get("manifest.json");
  const projectBuf = entries.get("project.json");
  if (!manifestBuf || !projectBuf) {
    throw new Error("Arsip .editah tidak lengkap (wajib berisi manifest.json dan project.json).");
  }

  let manifest: EditAhPackageManifest;
  try {
    manifest = JSON.parse(manifestBuf.toString("utf8")) as EditAhPackageManifest;
  } catch {
    throw new Error("manifest.json di dalam arsip .editah rusak.");
  }
  if (manifest.format !== "editah" || manifest.schema_version !== 1) {
    throw new Error(
      `Versi arsip .editah tidak didukung (format=${String(manifest.format)}, schema=${String(manifest.schema_version)}).`
    );
  }

  let rawProject: EditAhProject;
  try {
    rawProject = JSON.parse(projectBuf.toString("utf8")) as EditAhProject;
  } catch {
    throw new Error("project.json di dalam arsip .editah rusak.");
  }
  const normalized = normalizeProject(rawProject);
  const validation = validateProject(normalized);
  if (!validation.valid) {
    throw new Error(validation.errors.join(" "));
  }
  return { manifest, project: normalized };
}

/**
 * Computes a fast deterministic fingerprint over file size + first 64 KB + last 64 KB.
 */
export async function computeFileFingerprint(filePath: string): Promise<string> {
  const handle = await fs.open(filePath, "r");
  try {
    const stat = await handle.stat();
    const size = stat.size;
    const hash = crypto.createHash("sha256");
    hash.update(String(size));
    hash.update(":");

    const headLen = Math.min(CHUNK_64K, size);
    if (headLen > 0) {
      const head = Buffer.alloc(headLen);
      await handle.read(head, 0, headLen, 0);
      hash.update(head);
    }

    if (size > CHUNK_64K) {
      const tailLen = Math.min(CHUNK_64K, size - CHUNK_64K);
      const tail = Buffer.alloc(tailLen);
      await handle.read(tail, 0, tailLen, size - tailLen);
      hash.update(tail);
    }

    return `sha256-head64:${hash.digest("hex").slice(0, 16)}:${size}`;
  } finally {
    await handle.close();
  }
}
