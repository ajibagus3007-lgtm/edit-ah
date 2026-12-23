import {
  EditAhPackageManifest,
  EditAhProject,
  normalizeProject,
  validateProject,
} from "@editah/core";

const MAX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024;
const enc = new TextEncoder();
const dec = new TextDecoder("utf-8");

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function isSafeEntryName(name: string): boolean {
  if (!name || name.length > 260) return false;
  if (name.includes("\0") || name.includes("\\")) return false;
  if (name.startsWith("/") || /^[a-zA-Z]:/.test(name)) return false;
  const parts = name.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) return false;
  return name === "manifest.json" || name === "project.json" || name.startsWith("assets/");
}

function readU16(view: DataView, off: number): number {
  return view.getUint16(off, true);
}
function readU32(view: DataView, off: number): number {
  return view.getUint32(off, true);
}
function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const p of parts) {
    out.set(p, cursor);
    cursor += p.length;
  }
  return out;
}

/**
 * Pure browser-compatible PKZIP writer (stored method=0 for universal Safari/iOS/Chromium support).
 */
export function buildEditAhZipBytes(project: EditAhProject, appVersion = "0.1.0-web"): Uint8Array {
  const manifest: EditAhPackageManifest = {
    format: "editah",
    schema_version: 1,
    project_id: project.id,
    app_version: appVersion,
    project_name: project.title,
    created_at: project.createdAt,
    updated_at: project.updatedAt,
    required_capabilities: detectUnsupportedDesktopFeatures(project).map((f) => f.id),
    media_policy: "external-or-collected",
  };

  const entries = [
    { name: "manifest.json", data: enc.encode(JSON.stringify(manifest, null, 2)) },
    { name: "project.json", data: enc.encode(JSON.stringify(project, null, 2)) },
  ];

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    if (!isSafeEntryName(entry.name)) {
      throw new Error(`Nama entri tidak aman: ${entry.name}`);
    }
    const nameBytes = enc.encode(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    const lfh = new Uint8Array(30);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); // stored (zero external deps, universal browser support)
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localParts.push(lfh, nameBytes, data);

    const cdh = new Uint8Array(46);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralParts.push(cdh, nameBytes);

    offset += lfh.length + nameBytes.length + data.length;
  }

  const central = concatBytes(centralParts);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, central.length, true);
  ev.setUint32(16, offset, true);

  return concatBytes([...localParts, central, eocd]);
}

async function inflateRawBrowser(slice: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Browser tidak mendukung dekompresi DEFLATE. Gunakan file .editah.json.");
  }
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  await writer.write(new Uint8Array(slice));
  await writer.close();

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Arsip .editah ditolak: ukuran melebihi batas aman.");
      }
      chunks.push(value);
    }
  }
  return concatBytes(chunks);
}

/**
 * Pure browser-compatible `.editah` PKZIP parser with path traversal & bomb protection.
 */
export async function parseEditAhInputBytes(
  raw: Uint8Array,
  options?: { maxUncompressedBytes?: number }
): Promise<{ manifest: EditAhPackageManifest | null; project: EditAhProject }> {
  const maxBytes = options?.maxUncompressedBytes ?? MAX_UNCOMPRESSED_BYTES;

  // Backward compatibility: plain JSON `.editah.json`
  if (raw.length < 2 || raw[0] !== 0x50 || raw[1] !== 0x4b) {
    const parsed = JSON.parse(dec.decode(raw)) as EditAhProject | { project: EditAhProject };
    const candidate =
      parsed && typeof parsed === "object" && "project" in parsed && parsed.project
        ? parsed.project
        : (parsed as EditAhProject);
    const normalized = normalizeProject(candidate);
    const valid = validateProject(normalized);
    if (!valid.valid) throw new Error(valid.errors.join(" "));
    return { manifest: null, project: normalized };
  }

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let eocdOff = -1;
  const minOff = Math.max(0, raw.length - 65557);
  for (let i = raw.length - 22; i >= minOff; i--) {
    if (readU32(view, i) === 0x06054b50) {
      eocdOff = i;
      break;
    }
  }
  if (eocdOff < 0) throw new Error("Arsip .editah tidak valid (Central Directory hilang).");

  const entryCount = readU16(view, eocdOff + 10);
  const cdOffset = readU32(view, eocdOff + 16);
  if (cdOffset > raw.length || entryCount > 512) {
    throw new Error("Arsip .editah ditolak: struktur direktori tidak valid.");
  }

  const files = new Map<string, Uint8Array>();
  let totalUncomp = 0;
  let pos = cdOffset;

  for (let i = 0; i < entryCount; i++) {
    if (pos + 46 > raw.length || readU32(view, pos) !== 0x02014b50) {
      throw new Error("Arsip .editah rusak pada entri direktori.");
    }
    const method = readU16(view, pos + 10);
    const expectedCrc = readU32(view, pos + 16);
    const compSize = readU32(view, pos + 20);
    const declaredSize = readU32(view, pos + 24);
    const nameLen = readU16(view, pos + 28);
    const extraLen = readU16(view, pos + 30);
    const commentLen = readU16(view, pos + 32);
    const localOff = readU32(view, pos + 42);

    const name = dec.decode(raw.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (!isSafeEntryName(name)) {
      throw new Error("Arsip .editah ditolak: terdeteksi path berbahaya.");
    }
    if (declaredSize > maxBytes || totalUncomp + declaredSize > maxBytes) {
      throw new Error("Arsip .editah ditolak: ukuran melebihi batas aman.");
    }
    if (localOff + 30 > raw.length || readU32(view, localOff) !== 0x04034b50) {
      throw new Error("Arsip .editah rusak pada header file lokal.");
    }

    const lfNameLen = readU16(view, localOff + 26);
    const lfExtraLen = readU16(view, localOff + 28);
    const dataStart = localOff + 30 + lfNameLen + lfExtraLen;
    const slice = raw.subarray(dataStart, dataStart + compSize);

    let data: Uint8Array;
    if (method === 0) {
      data = new Uint8Array(slice);
    } else if (method === 8) {
      data = await inflateRawBrowser(slice, maxBytes);
    } else {
      throw new Error(`Metode kompresi arsip tidak didukung: ${method}.`);
    }

    totalUncomp += data.length;
    if (totalUncomp > maxBytes) {
      throw new Error("Arsip .editah ditolak: ukuran melebihi batas aman.");
    }
    if (crc32(data) !== expectedCrc) {
      throw new Error(`Checksum CRC32 tidak cocok pada ${name}.`);
    }
    files.set(name, data);
  }

  const manifestBytes = files.get("manifest.json");
  const projectBytes = files.get("project.json");
  if (!manifestBytes || !projectBytes) {
    throw new Error("Arsip .editah wajib berisi manifest.json dan project.json.");
  }

  const manifest = JSON.parse(dec.decode(manifestBytes)) as EditAhPackageManifest;
  if (manifest.format !== "editah" || manifest.schema_version !== 1) {
    throw new Error("Versi format .editah tidak didukung di Web Companion.");
  }

  const normalized = normalizeProject(JSON.parse(dec.decode(projectBytes)) as EditAhProject);
  const valid = validateProject(normalized);
  if (!valid.valid) throw new Error(valid.errors.join(" "));
  return { manifest, project: normalized };
}

export interface UnsupportedFeatureNotice {
  id: string;
  label: string;
  reason: string;
}

/**
 * Surfaces desktop-only effects & unknown future fields as preserved placeholders (ADR-012).
 */
export function detectUnsupportedDesktopFeatures(
  project: EditAhProject
): UnsupportedFeatureNotice[] {
  const found = new Map<string, UnsupportedFeatureNotice>();
  const add = (id: string, label: string, reason: string) => {
    if (!found.has(id)) found.set(id, { id, label, reason });
  };

  if ((project.customLuts?.length ?? 0) > 0) {
    add("lut", "Custom LUT .cube", "Dipertahankan utuh untuk rendering penuh di Windows Desktop.");
  }
  if ((project.customFonts?.length ?? 0) > 0) {
    add("custom-fonts", "Font Lokal Kustom", "Referensi font tetap tersimpan untuk burn-in desktop.");
  }
  for (const track of project.tracks) {
    if (track.audioRack && track.audioRack.activePresetId !== "flat-reset") {
      add("pro-audio", "Pro Audio DSP Rack", "EQ/Denoise/Compressor disimpan utuh untuk export desktop.");
    }
    for (const clip of track.clips) {
      if (clip.chromaKey?.enabled) {
        add("chroma-key", "Chroma Key", "Efek layar hijau dijaga sebagai placeholder di Web.");
      }
      if (clip.videoFx && clip.videoFx.presetId !== "none") {
        add("video-fx", "Efek Video Desktop", "Efek visual lanjutan tetap tersimpan utuh.");
      }
      if (clip.transitionIn && clip.transitionIn.type !== "none") {
        add("transitions", "Transisi Scene xfade", "Transisi antar klip dijaga utuh untuk export desktop.");
      }
      const rawClip = clip as unknown as Record<string, unknown>;
      if (Array.isArray(rawClip.unsupportedEffects) && rawClip.unsupportedEffects.length > 0) {
        add("unsupported-effects", "Efek Masa Depan / Tak Dikenal", "Field efek tak dikenal dipertahankan tanpa dihapus.");
      }
    }
  }
  const rawProj = project as unknown as Record<string, unknown>;
  if (Array.isArray(rawProj.unsupportedEffects) && rawProj.unsupportedEffects.length > 0) {
    add("unsupported-effects", "Efek Masa Depan / Tak Dikenal", "Field efek tak dikenal dipertahankan tanpa dihapus.");
  }
  return Array.from(found.values());
}
