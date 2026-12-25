import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  alignScriptToSpeechSegments,
  AssetMediaStatus,
  buildActiveCaptionBeats,
  createDefaultProject,
  EditAhPackageManifest,
  EditAhProject,
  ExportProgress,
  ExportRequest,
  FREE_GOOGLE_FONT_CATALOG,
  generateAssFromBeats,
  generateCmx3600Edl,
  generateFcpxml,
  generateSrtFromBeats,
  getDimensionsForAspectRatio,
  makeUniqueId,
  MediaAsset,
  normalizeProject,
  parseLrcToTranscript,
  parseSrtToTranscript,
  relinkAssetInProject,
  removeAssetFromProject,
  ticksToSeconds,
  validateProject,
} from "@editah/core";
import type { HardwareProbeResult } from "@editah/core";
import { enforceCacheQuota, getDiskStatus } from "./disk-guard.js";
import {
  buildEditAhPackageBuffer,
  computeFileFingerprint,
  parseEditAhPackageBuffer,
} from "./editah-package.js";
import { ExportCancelledError, exportProjectToMp4 } from "./exporter.js";
import { listAvailableFonts, saveUploadedFont } from "./font-manager.js";
import { probeHardwareCapabilities } from "./hw-probe.js";
import { listCustomLuts, saveUploadedLut } from "./lut-manager.js";
import { probeMediaFile } from "./media-probe.js";
import { bakeMjpegBufferToMp4 } from "./motion-broll-baker.js";
import {
  ensureAudioPreviewForAsset,
  ensureFilmstripForAsset,
  ensureProxyForAsset,
  extractFreezeFramePng,
} from "./proxy-manager.js";
import { generateSampleMusicBed, generateSampleTalkingClip } from "./sample-generator.js";
import {
  buildSampleTalkingTranscript,
  detectSpeechSegmentsWithFfmpeg,
  probeLocalWhisperAvailability,
} from "./vad-analyzer.js";
import {
  cancelModelDownload,
  deleteInstalledModel,
  getLocalAiStatus,
  isValidWhisperModelId,
  resolveWhisperBinary,
  startModelDownload,
  transcribeMediaWithLocalWhisper,
} from "./whisper-manager.js";
import { detectAudioBeats, extractAudioPeaks } from "./waveform.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const CACHE_ROOT = path.join(REPO_ROOT, ".editah-cache");
const MEDIA_DIR = path.join(CACHE_ROOT, "media");
const PROXY_DIR = path.join(CACHE_ROOT, "proxies");
const EXPORT_DIR = path.join(CACHE_ROOT, "exports");
const FONTS_DIR = path.join(CACHE_ROOT, "fonts");
const LUTS_DIR = path.join(CACHE_ROOT, "luts");
const AI_DIR = path.join(CACHE_ROOT, "ai");
const WORKSPACE_DIR = path.join(CACHE_ROOT, "workspace");
const SFX_DIR = path.join(REPO_ROOT, "assets/sfx");
const PROJECT_FILE = path.join(WORKSPACE_DIR, "project.json");
const BACKUP_FILE = path.join(WORKSPACE_DIR, "project.bak.json");
const WAL_FILE = path.join(WORKSPACE_DIR, "project.wal.jsonl");
const DESKTOP_DIST = path.join(REPO_ROOT, "apps/desktop/dist");
const MAX_WAL_BYTES = 2 * 1024 * 1024; // 2 MB cap for low-disk hygiene
const SERVER_START_MS = Date.now();

const assetFileMap = new Map<
  string,
  {
    originalPath: string;
    proxyPath?: string;
    proxyRev?: number;
    audioProxyPath?: string;
    audioProxyRev?: number;
  }
>();
const pendingAudioProxies = new Set<string>();
const pendingFilmstrips = new Map<string, Promise<string | null>>();

function triggerAudioProxy(assetId: string, originalPath: string): void {
  if (pendingAudioProxies.has(assetId)) return;
  const existing = assetFileMap.get(assetId);
  if (existing?.audioProxyPath && existing.audioProxyRev) return;

  pendingAudioProxies.add(assetId);
  void ensureAudioPreviewForAsset({
    assetId,
    sourcePath: originalPath,
    proxyDir: PROXY_DIR,
  })
    .then((out) => {
      if (out.audioProxyPath) {
        const entry = assetFileMap.get(assetId);
        if (entry) {
          entry.audioProxyPath = out.audioProxyPath;
          entry.audioProxyRev = out.audioProxyRev;
        }
      }
    })
    .finally(() => {
      pendingAudioProxies.delete(assetId);
    });
}
let activeRamProfile: "saver" | "balanced" | "max" = "balanced";
const waveformCache = new Map<string, number[]>();
const beatCache = new Map<string, { bpm: number | null; beatTicks: number[] }>();
const exportJobs = new Map<string, ExportProgress & { outputPath?: string }>();
const exportAbortControllers = new Map<string, AbortController>();
interface QueuedExportTask {
  jobId: string;
  project: EditAhProject;
  request: ExportRequest;
  assetPaths: Record<string, string>;
  outputPath: string;
  encoder: HardwareProbeResult["bestEncoder"];
}
const exportQueue: QueuedExportTask[] = [];
let activeExportJobId: string | null = null;

function refreshQueuePositions(): void {
  exportQueue.forEach((item, idx) => {
    const job = exportJobs.get(item.jobId);
    if (job && job.status === "queued") {
      job.queuePosition = idx + 1;
      job.message = `Dalam antrean export (posisi ${idx + 1})...`;
    }
  });
}

function processNextExportJob(): void {
  if (activeExportJobId !== null) return;
  const next = exportQueue.shift();
  refreshQueuePositions();
  if (!next) return;

  const job = exportJobs.get(next.jobId);
  if (!job || job.status === "cancelled") {
    processNextExportJob();
    return;
  }

  activeExportJobId = next.jobId;
  const controller = new AbortController();
  exportAbortControllers.set(next.jobId, controller);
  job.status = "preparing";
  job.queuePosition = 0;
  job.progress = 2;
  job.message = "Menyiapkan render...";

  void exportProjectToMp4({
    project: next.project,
    request: next.request,
    assetPaths: next.assetPaths,
    outputPath: next.outputPath,
    encoder: next.encoder,
    fontsDir: FONTS_DIR,
    lutsDir: LUTS_DIR,
    signal: controller.signal,
    onStage: (stage, progress, message) => {
      const cur = exportJobs.get(next.jobId);
      if (cur && cur.status !== "cancelled") {
        cur.status = stage;
        cur.progress = progress;
        cur.message = message;
      }
    },
  })
    .then((result) => {
      const cur = exportJobs.get(next.jobId);
      if (cur && cur.status !== "cancelled") {
        exportJobs.set(next.jobId, {
          ...cur,
          status: "done",
          progress: 100,
          message: "Export selesai dan terverifikasi.",
          result,
          outputPath: next.outputPath,
        });
      }
    })
    .catch((err) => {
      const cur = exportJobs.get(next.jobId);
      if (err instanceof ExportCancelledError || controller.signal.aborted) {
        exportJobs.set(next.jobId, {
          jobId: next.jobId,
          status: "cancelled",
          progress: cur?.progress ?? 0,
          message: "Export dibatalkan.",
          cancelledAt: new Date().toISOString(),
        });
      } else {
        exportJobs.set(next.jobId, {
          jobId: next.jobId,
          status: "error",
          progress: 0,
          message: "Export gagal.",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })
    .finally(() => {
      exportAbortControllers.delete(next.jobId);
      activeExportJobId = null;
      processNextExportJob();
    });
}

async function ensureDirs(): Promise<void> {
  await Promise.all([
    fs.mkdir(MEDIA_DIR, { recursive: true }),
    fs.mkdir(PROXY_DIR, { recursive: true }),
    fs.mkdir(EXPORT_DIR, { recursive: true }),
    fs.mkdir(FONTS_DIR, { recursive: true }),
    fs.mkdir(LUTS_DIR, { recursive: true }),
    fs.mkdir(WORKSPACE_DIR, { recursive: true }),
  ]);
}

async function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(body);
}

async function loadProjectFromDisk(): Promise<EditAhProject> {
  // Primary project.json -> fallback project.bak.json if corrupted/truncated -> clean starter
  for (const candidate of [PROJECT_FILE, BACKUP_FILE]) {
    try {
      const raw = await fs.readFile(candidate, "utf8");
      const parsed = JSON.parse(raw) as EditAhProject;
      if (parsed?.schemaVersion === "1.0" && Array.isArray(parsed.tracks)) {
        const normalized = normalizeProject(parsed);
        if (candidate === BACKUP_FILE) {
          console.warn("[Edit Ah! Engine] Pulihkan proyek dari project.bak.json karena project.json rusak.");
          await saveProjectAtomic(normalized);
        }
        return normalized;
      }
    } catch {
      // Try next candidate
    }
  }
  const starter = createDefaultProject("Edit Ah! Proyek Pertamaku");
  await saveProjectAtomic(starter);
  return starter;
}

async function saveProjectAtomic(project: EditAhProject): Promise<void> {
  const tmpFile = `${PROJECT_FILE}.tmp`;
  const serialized = JSON.stringify(project, null, 2);

  // Preserve previous valid project.json as crash-recovery backup before replacing
  try {
    const prevRaw = await fs.readFile(PROJECT_FILE, "utf8");
    const prevParsed = JSON.parse(prevRaw) as EditAhProject;
    if (prevParsed?.schemaVersion === "1.0" && Array.isArray(prevParsed.tracks)) {
      await fs.writeFile(BACKUP_FILE, prevRaw, "utf8");
    }
  } catch {
    // No previous valid file yet
  }

  await fs.writeFile(tmpFile, serialized, "utf8");
  await fs.rename(tmpFile, PROJECT_FILE);

  // Rotate WAL if it exceeds MAX_WAL_BYTES
  try {
    const stat = await fs.stat(WAL_FILE);
    if (stat.size >= MAX_WAL_BYTES) {
      await fs.writeFile(WAL_FILE, "", "utf8");
    }
  } catch {
    // WAL doesn't exist yet
  }

  await fs.appendFile(
    WAL_FILE,
    `${JSON.stringify({ savedAt: new Date().toISOString(), id: project.id, updatedAt: project.updatedAt })}\n`,
    "utf8"
  );
}

async function rehydrateMediaMap(): Promise<void> {
  try {
    const files = await fs.readdir(MEDIA_DIR);
    for (const file of files) {
      const dotIdx = file.indexOf(".");
      const assetId = dotIdx > 0 ? file.slice(0, dotIdx) : file;
      const originalPath = path.join(MEDIA_DIR, file);
      const proxyPath = path.join(PROXY_DIR, `${assetId}.proxy.mp4`);
      const proxyStat = await fs.stat(proxyPath).catch(() => null);
      const audioProxyPath = path.join(PROXY_DIR, `${assetId}.audio.m4a`);
      const audioStat = await fs.stat(audioProxyPath).catch(() => null);
      assetFileMap.set(assetId, {
        originalPath,
        ...(proxyStat && proxyStat.isFile() && proxyStat.size > 1024
          ? { proxyPath, proxyRev: Math.floor(proxyStat.mtimeMs) }
          : {}),
        ...(audioStat && audioStat.isFile() && audioStat.size > 512
          ? { audioProxyPath, audioProxyRev: Math.floor(audioStat.mtimeMs) }
          : {}),
      });
    }
  } catch {
    // Ignore empty media dir
  }
}

async function safeUnlinkInside(baseDir: string, targetPath: string): Promise<boolean> {
  const resolvedBase = path.resolve(baseDir) + path.sep;
  const resolvedTarget = path.resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedBase)) return false;
  try {
    await fs.unlink(resolvedTarget);
    return true;
  } catch {
    return false;
  }
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js" || ext === ".mjs") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".webm") return "video/webm";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".ttf") return "font/ttf";
  if (ext === ".otf") return "font/otf";
  if (ext === ".woff2") return "font/woff2";
  if (ext === ".webmanifest") return "application/manifest+json; charset=utf-8";
  if (ext === ".ico") return "image/x-icon";
  return "application/octet-stream";
}

async function streamFileWithRange(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  filePath: string,
  downloadName?: string
): Promise<void> {
  const stat = await fs.stat(filePath);
  const fileSize = stat.size;
  const contentType = getMimeType(filePath);
  const range = req.headers.range;

  const extraHeaders: Record<string, string> = {
    ...(downloadName ? { "Content-Disposition": `attachment; filename="${downloadName}"` } : {}),
    "Cache-Control": downloadName ? "no-store" : "private, max-age=3600",
    "Access-Control-Allow-Origin": "*",
    "Cross-Origin-Resource-Policy": "cross-origin",
  };

  if (range) {
    const match = range.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = Number(match[1]);
      if (!Number.isFinite(start) || start < 0 || start >= fileSize) {
        res.writeHead(416, {
          "Content-Range": `bytes */${fileSize}`,
          "Accept-Ranges": "bytes",
          "Access-Control-Allow-Origin": "*",
        });
        res.end();
        return;
      }
      const end = match[2] ? Math.min(fileSize - 1, Number(match[2])) : fileSize - 1;
      if (!Number.isFinite(end) || end < start) {
        res.writeHead(416, {
          "Content-Range": `bytes */${fileSize}`,
          "Accept-Ranges": "bytes",
          "Access-Control-Allow-Origin": "*",
        });
        res.end();
        return;
      }
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
        "Content-Type": contentType,
        ...extraHeaders,
      });
      createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }

  res.writeHead(200, {
    "Content-Length": String(fileSize),
    "Accept-Ranges": "bytes",
    "Content-Type": contentType,
    ...extraHeaders,
  });
  createReadStream(filePath).pipe(res);
}

async function serveStaticFrontend(
  reqUrl: string,
  res: http.ServerResponse
): Promise<boolean> {
  const cleanPath = reqUrl === "/" ? "/index.html" : reqUrl.split("?")[0];
  const candidate = path.normalize(path.join(DESKTOP_DIST, cleanPath));
  if (!candidate.startsWith(DESKTOP_DIST)) return false;

  try {
    const stat = await fs.stat(candidate);
    if (stat.isFile()) {
      res.writeHead(200, { "Content-Type": getMimeType(candidate) });
      createReadStream(candidate).pipe(res);
      return true;
    }
  } catch {
    // Fall back to SPA index.html for routes without extension
    if (!path.extname(cleanPath)) {
      const indexFile = path.join(DESKTOP_DIST, "index.html");
      try {
        await fs.stat(indexFile);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        createReadStream(indexFile).pipe(res);
        return true;
      } catch {
        return false;
      }
    }
  }
  return false;
}

export function discoverLocalLanUrls(port: number): string[] {
  const urls: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === "IPv4" && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

export async function startEditAhServer(port = Number(process.env.PORT) || 4174): Promise<http.Server> {
  await ensureDirs();
  await rehydrateMediaMap();
  const hw = await probeHardwareCapabilities();
  const bindHost = process.env.EDITAH_LAN === "1" ? "0.0.0.0" : "127.0.0.1";

  const server = http.createServer(async (req, res) => {
    const method = req.method ?? "GET";
    const urlStr = req.url ?? "/";
    const url = new URL(urlStr, `http://127.0.0.1:${port}`);

    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type,X-File-Name",
      });
      res.end();
      return;
    }

    try {
      if (method === "GET" && url.pathname === "/api/health") {
        const disk = await getDiskStatus(CACHE_ROOT, PROXY_DIR);
        sendJson(res, 200, {
          ok: true,
          hardware: hw,
          disk,
          cacheRoot: CACHE_ROOT,
          ramProfile: activeRamProfile,
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/system/ram-profile") {
        const body = await readJsonBody<{ profile?: string }>(req);
        if (body.profile === "saver" || body.profile === "balanced" || body.profile === "max") {
          activeRamProfile = body.profile;
        }
        sendJson(res, 200, { ok: true, ramProfile: activeRamProfile });
        return;
      }

      if (method === "POST" && url.pathname === "/api/fonts/install-google") {
        const body = await readJsonBody<{ fontId?: string }>(req);
        const entry = FREE_GOOGLE_FONT_CATALOG.find((f) => f.id === body.fontId);
        if (!entry) {
          sendJson(res, 404, { error: "Font tidak tersedia di katalog OFL gratis." });
          return;
        }
        await fs.mkdir(FONTS_DIR, { recursive: true });
        const destPath = path.join(FONTS_DIR, entry.fileName);
        const alreadyExists = await fs.stat(destPath).then((s) => s.isFile() && s.size > 4096).catch(() => false);
        if (!alreadyExists) {
          const resp = await fetch(entry.url);
          if (!resp.ok) {
            sendJson(res, 502, { error: `Gagal mengunduh font ${entry.familyName} (HTTP ${resp.status}).` });
            return;
          }
          const arr = Buffer.from(await resp.arrayBuffer());
          const sig = arr.subarray(0, 4).toString("hex");
          if (arr.byteLength < 4096 || (sig !== "00010000" && arr.subarray(0, 4).toString("ascii") !== "OTTO")) {
            sendJson(res, 502, { error: "File font yang diunduh tidak valid." });
            return;
          }
          await fs.writeFile(destPath, arr);
        }
        sendJson(res, 200, {
          font: {
            id: `font-${entry.id}`,
            familyName: entry.familyName,
            fileName: entry.fileName,
            createdAt: new Date().toISOString(),
          },
        });
        return;
      }

      if (method === "GET" && url.pathname === "/api/sfx/catalog") {
        const candidates = [
          path.join(SFX_DIR, "manifest.json"),
          path.join(DESKTOP_DIST, "sfx", "manifest.json"),
        ];
        for (const p of candidates) {
          try {
            const raw = await fs.readFile(p, "utf8");
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
            res.end(raw);
            return;
          } catch {
            // Try next candidate
          }
        }
        sendJson(res, 200, { name: "EditAh! SFX", count: 0, sounds: [] });
        return;
      }

      if (method === "POST" && url.pathname === "/api/sfx/materialize") {
        const body = await readJsonBody<{ sfxId?: string }>(req);
        const safeId = String(body.sfxId ?? "").replace(/[^a-z0-9-]/gi, "");
        if (!safeId) {
          sendJson(res, 400, { error: "ID SFX tidak valid." });
          return;
        }
        const manifestCandidates = [
          { dir: SFX_DIR, file: path.join(SFX_DIR, "manifest.json") },
          { dir: path.join(DESKTOP_DIST, "sfx"), file: path.join(DESKTOP_DIST, "sfx", "manifest.json") },
        ];
        let sfxEntry: {
          id: string;
          label: string;
          fileName: string;
          durationSec: number;
          syncAtSec: number;
        } | null = null;
        let srcPath = "";
        for (const c of manifestCandidates) {
          try {
            const parsed = JSON.parse(await fs.readFile(c.file, "utf8")) as {
              sounds?: Array<{
                id: string;
                label: string;
                fileName: string;
                durationSec: number;
                syncAtSec: number;
              }>;
            };
            const found = parsed.sounds?.find((s) => s.id === safeId);
            if (found) {
              sfxEntry = found;
              srcPath = path.join(c.dir, path.basename(found.fileName));
              break;
            }
          } catch {
            // Try next
          }
        }
        if (!sfxEntry || !srcPath) {
          sendJson(res, 404, { error: `SFX "${safeId}" tidak ditemukan di paket lokal.` });
          return;
        }

        const assetId = `sfx-${sfxEntry.id}`;
        const destPath = path.join(MEDIA_DIR, `${assetId}.m4a`);
        const exists = await fs.stat(destPath).then((s) => s.isFile() && s.size > 0).catch(() => false);
        if (!exists) {
          await fs.copyFile(srcPath, destPath);
        }
        assetFileMap.set(assetId, { originalPath: destPath });
        const asset = await probeMediaFile(destPath, assetId, `SFX: ${sfxEntry.label}`);
        asset.fingerprint = await computeFileFingerprint(destPath);
        let peaks = waveformCache.get(assetId);
        if (!peaks) {
          peaks = await extractAudioPeaks(destPath, 80);
          waveformCache.set(assetId, peaks);
        }
        sendJson(res, 200, {
          asset,
          peaks,
          syncAtSec: sfxEntry.syncAtSec ?? 0,
        });
        return;
      }

      if (method === "GET" && url.pathname === "/api/media/proxy-status") {
        const statuses: Record<
          string,
          { proxyReady: boolean; proxyRev: number; audioReady: boolean; audioRev: number }
        > = {};
        for (const [assetId, entry] of assetFileMap.entries()) {
          statuses[assetId] = {
            proxyReady: Boolean(entry.proxyPath && entry.proxyRev),
            proxyRev: entry.proxyRev ?? 0,
            audioReady: Boolean(entry.audioProxyPath && entry.audioProxyRev),
            audioRev: entry.audioProxyRev ?? 0,
          };
        }
        sendJson(res, 200, { statuses, ramProfile: activeRamProfile });
        return;
      }

      if (method === "GET" && url.pathname === "/api/mobile/companion-info") {
        const lanUrls = discoverLocalLanUrls(port);
        sendJson(res, 200, {
          lanEnabled: bindHost === "0.0.0.0",
          port,
          localUrl: `http://127.0.0.1:${port}`,
          lanUrls,
          pwaReady: true,
        });
        return;
      }

      if (method === "GET" && url.pathname === "/api/diagnostics") {
        const disk = await getDiskStatus(CACHE_ROOT, PROXY_DIR);
        const mem = process.memoryUsage();
        const project = await loadProjectFromDisk();
        sendJson(res, 200, {
          ok: true,
          nodeVersion: process.version,
          platform: process.platform,
          uptimeSec: Math.round((Date.now() - SERVER_START_MS) / 1000),
          memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
          memoryHeapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
          hardware: hw,
          disk,
          assetCount: Object.keys(project.assets).length,
          clipCount: project.tracks.reduce((sum, t) => sum + t.clips.length, 0),
          transcriptCount: Object.keys(project.transcripts).length,
        });
        return;
      }

      if (method === "GET" && url.pathname === "/api/project/export") {
        const project = await loadProjectFromDisk();
        const safeBase =
          project.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "editah-project";

        if (url.searchParams.get("format") === "json") {
          const body = JSON.stringify(project, null, 2);
          res.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition": `attachment; filename="${safeBase}.editah.json"`,
            "Cache-Control": "no-store",
          });
          res.end(body);
          return;
        }

        const zipBuf = buildEditAhPackageBuffer(project, "0.1.0");
        res.writeHead(200, {
          "Content-Type": "application/zip",
          "Content-Length": String(zipBuf.length),
          "Content-Disposition": `attachment; filename="${safeBase}.editah"`,
          "Cache-Control": "no-store",
        });
        res.end(zipBuf);
        return;
      }

      if (method === "POST" && url.pathname === "/api/project/import") {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const rawBuf = Buffer.concat(chunks);
        if (rawBuf.length === 0) {
          sendJson(res, 400, { error: "File proyek kosong." });
          return;
        }

        let normalized: EditAhProject;
        let manifest: EditAhPackageManifest | undefined;

        if (rawBuf.length >= 2 && rawBuf[0] === 0x50 && rawBuf[1] === 0x4b) {
          try {
            const parsed = parseEditAhPackageBuffer(rawBuf);
            normalized = parsed.project;
            manifest = parsed.manifest;
          } catch (err) {
            sendJson(res, 400, {
              error: err instanceof Error ? err.message : "Arsip .editah tidak valid.",
            });
            return;
          }
        } else {
          let payload: { project?: EditAhProject } | EditAhProject;
          try {
            payload = JSON.parse(rawBuf.toString("utf8")) as { project?: EditAhProject } | EditAhProject;
          } catch {
            sendJson(res, 400, { error: "Format JSON proyek tidak valid." });
            return;
          }
          const rawProject =
            payload && typeof payload === "object" && "project" in payload && payload.project
              ? payload.project
              : (payload as EditAhProject);
          normalized = normalizeProject(rawProject);
          const validation = validateProject(normalized);
          if (!validation.valid) {
            sendJson(res, 400, { error: validation.errors.join(" ") });
            return;
          }
        }

        await saveProjectAtomic(normalized);

        const missingAssetIds: string[] = [];
        for (const assetId of Object.keys(normalized.assets)) {
          const entry = assetFileMap.get(assetId);
          if (!entry) {
            missingAssetIds.push(assetId);
            continue;
          }
          const exists = await fs.stat(entry.originalPath).then((s) => s.isFile()).catch(() => false);
          if (!exists) {
            assetFileMap.delete(assetId);
            missingAssetIds.push(assetId);
          }
        }

        sendJson(res, 200, { ok: true, project: normalized, manifest, missingAssetIds });
        return;
      }

      if (method === "GET" && url.pathname === "/api/project") {
        const project = await loadProjectFromDisk();
        sendJson(res, 200, { project });
        return;
      }

      if (method === "PUT" && url.pathname === "/api/project") {
        const payload = await readJsonBody<{ project: EditAhProject }>(req);
        const normalized = normalizeProject(payload.project);
        const validation = validateProject(normalized);
        if (!validation.valid) {
          sendJson(res, 400, { error: validation.errors.join(" ") });
          return;
        }
        await saveProjectAtomic(normalized);
        sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
        return;
      }

      if (method === "POST" && url.pathname === "/api/media/sample") {
        const assetId = makeUniqueId("sample");
        const outputPath = path.join(MEDIA_DIR, `${assetId}.mp4`);
        await generateSampleTalkingClip(outputPath, hw.bestEncoder, 6);
        const asset: MediaAsset = await probeMediaFile(
          outputPath,
          assetId,
          "Sample Talking Head (6d).mp4"
        );
        asset.fingerprint = await computeFileFingerprint(outputPath);
        assetFileMap.set(assetId, { originalPath: outputPath });
        if (asset.hasAudio) {
          triggerAudioProxy(assetId, outputPath);
        }
        const peaks = await extractAudioPeaks(outputPath, 180);
        waveformCache.set(assetId, peaks);
        sendJson(res, 200, { asset, peaks });
        return;
      }

      if (method === "POST" && url.pathname === "/api/media/sample-music") {
        const assetId = makeUniqueId("music");
        const outputPath = path.join(MEDIA_DIR, `${assetId}.m4a`);
        await generateSampleMusicBed(outputPath, 6);
        const asset: MediaAsset = await probeMediaFile(
          outputPath,
          assetId,
          "Sample Musik Ambient (6d).m4a"
        );
        asset.fingerprint = await computeFileFingerprint(outputPath);
        assetFileMap.set(assetId, { originalPath: outputPath });
        if (asset.hasAudio) {
          triggerAudioProxy(assetId, outputPath);
        }
        const peaks = await extractAudioPeaks(outputPath, 180);
        waveformCache.set(assetId, peaks);
        sendJson(res, 200, { asset, peaks });
        return;
      }

      if (method === "GET" && url.pathname === "/api/media/status") {
        const project = await loadProjectFromDisk();
        const statuses: AssetMediaStatus[] = [];
        let missingCount = 0;

        for (const asset of Object.values(project.assets)) {
          const entry = assetFileMap.get(asset.id);
          let online = false;
          let missingReason: string | undefined;
          if (!entry) {
            missingReason = "File sumber tidak ditemukan di penyimpanan lokal.";
          } else {
            const exists = await fs.stat(entry.originalPath).then((s) => s.isFile()).catch(() => false);
            if (exists) {
              online = true;
            } else {
              assetFileMap.delete(asset.id);
              missingReason = "File sumber telah dipindahkan atau dihapus.";
            }
          }
          if (!online) missingCount += 1;
          statuses.push({
            assetId: asset.id,
            name: asset.name,
            kind: asset.kind,
            online,
            sizeBytes: asset.sizeBytes,
            fingerprint: asset.fingerprint,
            ...(missingReason ? { missingReason } : {}),
          });
        }

        sendJson(res, 200, { assets: statuses, missingCount });
        return;
      }

      if (method === "POST" && url.pathname.startsWith("/api/media/relink/")) {
        const assetId = decodeURIComponent(url.pathname.replace("/api/media/relink/", "")).trim();
        const safeId = assetId.replace(/[^a-zA-Z0-9_-]/g, "");
        if (!safeId || safeId !== assetId) {
          sendJson(res, 400, { error: "ID asset tidak valid." });
          return;
        }
        const project = await loadProjectFromDisk();
        const existing = project.assets[assetId];
        if (!existing) {
          sendJson(res, 404, { error: "Asset tidak ditemukan dalam proyek." });
          return;
        }

        const rawName = decodeURIComponent(
          String(req.headers["x-file-name"] ?? existing.name ?? `${assetId}.mp4`)
        );
        const safeExt = path.extname(rawName).toLowerCase() || ".mp4";
        const destPath = path.join(MEDIA_DIR, `${assetId}${safeExt}`);
        const tmpPath = `${destPath}.relink.tmp`;

        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const buffer = Buffer.concat(chunks);
        if (buffer.byteLength === 0) {
          sendJson(res, 400, { error: "File pengganti kosong." });
          return;
        }

        await fs.writeFile(tmpPath, buffer);
        let probed: MediaAsset;
        try {
          probed = await probeMediaFile(tmpPath, assetId, path.basename(rawName));
        } catch (err) {
          await fs.unlink(tmpPath).catch(() => {});
          sendJson(res, 400, {
            error: err instanceof Error ? err.message : "File pengganti tidak dapat dibaca.",
          });
          return;
        }

        const force = url.searchParams.get("force") === "1";
        if (!force && probed.kind !== existing.kind) {
          await fs.unlink(tmpPath).catch(() => {});
          sendJson(res, 400, {
            error: `Jenis media tidak cocok (asal: ${existing.kind}, pengganti: ${probed.kind}).`,
          });
          return;
        }

        // Remove previous source file if extension changed & drop stale proxy + audio proxy
        const prevEntry = assetFileMap.get(assetId);
        if (prevEntry && prevEntry.originalPath !== destPath) {
          await fs.unlink(prevEntry.originalPath).catch(() => {});
        }
        if (prevEntry?.proxyPath) {
          await fs.unlink(prevEntry.proxyPath).catch(() => {});
        }
        if (prevEntry?.audioProxyPath) {
          await fs.unlink(prevEntry.audioProxyPath).catch(() => {});
        }
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.audio.m4a`));
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.audio.tmp.m4a`));
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.strip.jpg`));
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.strip.tmp.jpg`));

        await fs.rename(tmpPath, destPath);
        probed.fingerprint = await computeFileFingerprint(destPath);
        assetFileMap.set(assetId, { originalPath: destPath });

        let peaks: number[] = [];
        if (probed.hasAudio) {
          triggerAudioProxy(assetId, destPath);
          peaks = await extractAudioPeaks(destPath, 200);
          waveformCache.set(assetId, peaks);
        }

        const relinked = relinkAssetInProject(project, assetId, probed);
        await saveProjectAtomic(relinked.project);

        if (probed.kind === "video") {
          void ensureProxyForAsset({
            assetId,
            sourcePath: destPath,
            proxyDir: PROXY_DIR,
            hwEncoder: hw.bestEncoder,
            isVfr: probed.isVfr,
            sourceHeight: probed.height,
            sourceCodec: probed.codec,
            ramProfile: activeRamProfile,
          }).then((out) => {
            if (out.proxyPath) {
              const entry = assetFileMap.get(assetId);
              if (entry) {
                entry.proxyPath = out.proxyPath;
                entry.proxyRev = out.proxyRev;
              }
            }
          });
        }

        const durationWarning = relinked.durationClamped
          ? "Durasi file pengganti lebih pendek; ujung klip disesuaikan otomatis."
          : undefined;

        sendJson(res, 200, {
          ok: true,
          asset: relinked.project.assets[assetId],
          project: relinked.project,
          peaks,
          affectedClipCount: relinked.affectedClipCount,
          durationClamped: relinked.durationClamped,
          ...(durationWarning ? { durationWarning } : {}),
        });
        return;
      }

      if (method === "DELETE" && url.pathname.startsWith("/api/media/")) {
        const rawAssetId = url.pathname.slice("/api/media/".length);
        let assetId = "";
        try {
          assetId = decodeURIComponent(rawAssetId).trim();
        } catch {
          sendJson(res, 400, { error: "ID asset tidak valid." });
          return;
        }
        if (!assetId || !/^[a-zA-Z0-9_-]+$/.test(assetId)) {
          sendJson(res, 400, { error: "ID asset tidak valid." });
          return;
        }

        let deletedFromDisk = false;
        const entry = assetFileMap.get(assetId);
        if (entry) {
          if (await safeUnlinkInside(MEDIA_DIR, entry.originalPath)) {
            deletedFromDisk = true;
          }
          if (entry.proxyPath) {
            await safeUnlinkInside(PROXY_DIR, entry.proxyPath);
          }
          if (entry.audioProxyPath) {
            await safeUnlinkInside(PROXY_DIR, entry.audioProxyPath);
          }
          assetFileMap.delete(assetId);
        }

        // Sweep any matching original or proxy files even if server restarted or proxy was mid-build
        try {
          const mediaFiles = await fs.readdir(MEDIA_DIR);
          for (const file of mediaFiles) {
            if (file === assetId || file.startsWith(`${assetId}.`)) {
              if (await safeUnlinkInside(MEDIA_DIR, path.join(MEDIA_DIR, file))) {
                deletedFromDisk = true;
              }
            }
          }
        } catch {
          // ignore empty dir
        }
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.proxy.mp4`));
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.proxy.tmp.mp4`));
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.audio.m4a`));
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.audio.tmp.m4a`));
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.strip.jpg`));
        await safeUnlinkInside(PROXY_DIR, path.join(PROXY_DIR, `${assetId}.strip.tmp.jpg`));

        waveformCache.delete(assetId);
        beatCache.delete(assetId);

        const project = await loadProjectFromDisk();
        const removed = removeAssetFromProject(project, assetId);
        if (removed.project !== project) {
          await saveProjectAtomic(removed.project);
        }

        sendJson(res, 200, {
          ok: true,
          assetId,
          deletedFromDisk,
          removedClipCount: removed.removedClipCount,
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/media/freeze-frame") {
        const payload = await readJsonBody<{
          assetId: string;
          timeSec: number;
          label?: string;
        }>(req);
        const assetId = String(payload.assetId ?? "").trim();
        if (
          !assetId ||
          assetId.includes("/") ||
          assetId.includes("\\") ||
          assetId.includes("..") ||
          assetId.includes(".")
        ) {
          sendJson(res, 400, { error: "Asset ID tidak valid." });
          return;
        }
        const entry = assetFileMap.get(assetId);
        if (!entry) {
          sendJson(res, 404, { error: "File sumber media tidak ditemukan." });
          return;
        }
        const freezeAssetId = makeUniqueId("asset");
        const outPath = path.join(MEDIA_DIR, `${freezeAssetId}.png`);
        const ok = await extractFreezeFramePng({
          sourcePath: entry.originalPath,
          timeSec: Number(payload.timeSec) || 0,
          outPath,
        });
        if (!ok) {
          sendJson(res, 500, { error: "Gagal mengambil frame dari video." });
          return;
        }
        const cleanLabel = (payload.label?.trim() || "Freeze Frame").slice(0, 60);
        const asset = await probeMediaFile(outPath, freezeAssetId, `${cleanLabel}.png`);
        asset.kind = "image";
        asset.name = cleanLabel;
        asset.durationTicks = Math.max(asset.durationTicks, 2 * 240_000);
        asset.fingerprint = await computeFileFingerprint(outPath);
        assetFileMap.set(freezeAssetId, { originalPath: outPath });
        sendJson(res, 200, { asset });
        return;
      }

      if (method === "POST" && url.pathname === "/api/media/upload") {
        const rawName = decodeURIComponent(
          String(req.headers["x-file-name"] ?? `media-${Date.now()}.mp4`)
        );
        const safeExt = path.extname(rawName).toLowerCase() || ".mp4";
        const assetId = makeUniqueId("asset");
        const destPath = path.join(MEDIA_DIR, `${assetId}${safeExt}`);

        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const buffer = Buffer.concat(chunks);
        if (buffer.byteLength === 0) {
          sendJson(res, 400, { error: "File media kosong." });
          return;
        }
        await fs.writeFile(destPath, buffer);

        const asset = await probeMediaFile(destPath, assetId, path.basename(rawName));
        asset.fingerprint = await computeFileFingerprint(destPath);
        assetFileMap.set(assetId, { originalPath: destPath });

        let peaks: number[] = [];
        if (asset.hasAudio) {
          triggerAudioProxy(assetId, destPath);
          peaks = await extractAudioPeaks(destPath, 200);
          waveformCache.set(assetId, peaks);
        }

        // Create background GOP-8 browser-safe proxy atomically without breaking active streams
        if (asset.kind === "video") {
          void ensureProxyForAsset({
            assetId,
            sourcePath: destPath,
            proxyDir: PROXY_DIR,
            hwEncoder: hw.bestEncoder,
            isVfr: asset.isVfr,
            sourceHeight: asset.height,
            sourceCodec: asset.codec,
            ramProfile: activeRamProfile,
          }).then((out) => {
            if (out.proxyPath) {
              const entry = assetFileMap.get(assetId);
              if (entry) {
                entry.proxyPath = out.proxyPath;
                entry.proxyRev = out.proxyRev;
              }
            }
          });
        }

        sendJson(res, 200, { asset, peaks });
        return;
      }

      if (method === "GET" && url.pathname.startsWith("/api/media/beats/")) {
        const assetId = url.pathname.replace("/api/media/beats/", "");
        if (beatCache.has(assetId)) {
          sendJson(res, 200, beatCache.get(assetId));
          return;
        }
        const entry = assetFileMap.get(assetId);
        if (!entry) {
          sendJson(res, 404, { error: "Asset audio tidak ditemukan." });
          return;
        }
        const result = await detectAudioBeats(entry.originalPath);
        beatCache.set(assetId, result);
        sendJson(res, 200, result);
        return;
      }

      if (method === "POST" && url.pathname === "/api/motion-broll/bake") {
        const rawTitle = decodeURIComponent(
          String(req.headers["x-title"] ?? `Motion B-Roll ${Date.now()}`)
        ).trim();
        const safeTitle = rawTitle.slice(0, 80) || "Motion B-Roll";
        const fpsRaw = Number(req.headers["x-fps"] ?? 30);
        const fps = fpsRaw === 24 || fpsRaw === 60 ? fpsRaw : 30;

        const chunks: Buffer[] = [];
        let totalBytes = 0;
        const maxBakeBytes = 64 * 1024 * 1024;
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.byteLength;
          if (totalBytes > maxBakeBytes) {
            sendJson(res, 413, { error: "Ukuran frame B-Roll melebihi batas 64 MB." });
            return;
          }
          chunks.push(buf);
        }
        const mjpegBuffer = Buffer.concat(chunks);
        if (mjpegBuffer.byteLength < 1024) {
          sendJson(res, 400, { error: "Data frame motion B-Roll kosong." });
          return;
        }

        const assetId = makeUniqueId("broll");
        const destPath = path.join(MEDIA_DIR, `${assetId}.mp4`);
        await bakeMjpegBufferToMp4({
          mjpegBuffer,
          outputPath: destPath,
          fps,
          encoder: hw.bestEncoder,
        });

        const asset = await probeMediaFile(destPath, assetId, safeTitle);
        asset.fingerprint = await computeFileFingerprint(destPath);
        assetFileMap.set(assetId, { originalPath: destPath });

        // Pre-bake GOP-8 proxy in background if needed
        void ensureProxyForAsset({
          assetId,
          sourcePath: destPath,
          proxyDir: PROXY_DIR,
          hwEncoder: hw.bestEncoder,
          isVfr: false,
          sourceHeight: asset.height,
          sourceCodec: asset.codec,
          ramProfile: activeRamProfile,
        }).then((out) => {
          if (out.proxyPath) {
            const entry = assetFileMap.get(assetId);
            if (entry) {
              entry.proxyPath = out.proxyPath;
              entry.proxyRev = out.proxyRev;
            }
          }
        });

        sendJson(res, 200, { asset, peaks: [] });
        return;
      }

      if (method === "GET" && url.pathname.startsWith("/api/media/stream/")) {
        const assetId = url.pathname.replace("/api/media/stream/", "");
        const variant = url.searchParams.get("v");
        const useOriginal = url.searchParams.get("orig") === "1" || variant === "orig";
        const entry = assetFileMap.get(assetId);
        if (!entry) {
          sendJson(res, 404, { error: "Asset media tidak ditemukan." });
          return;
        }
        if (variant === "audio") {
          if (entry.audioProxyPath) {
            const exists = await fs.stat(entry.audioProxyPath).then((s) => s.isFile() && s.size > 512).catch(() => false);
            if (exists) {
              await streamFileWithRange(req, res, entry.audioProxyPath);
              return;
            }
            delete entry.audioProxyPath;
            delete entry.audioProxyRev;
          }
          triggerAudioProxy(assetId, entry.originalPath);
          await streamFileWithRange(req, res, entry.originalPath);
          return;
        }
        if (variant === "proxy") {
          if (!entry.proxyPath) {
            sendJson(res, 404, { error: "Proxy preview belum siap." });
            return;
          }
          await streamFileWithRange(req, res, entry.proxyPath);
          return;
        }
        // Unversioned URL serves original when requested or stable fallback to proxy if already ready at open
        const target = useOriginal ? entry.originalPath : entry.proxyPath ?? entry.originalPath;
        await streamFileWithRange(req, res, target);
        return;
      }

      if (method === "GET" && url.pathname.startsWith("/api/media/filmstrip/")) {
        const rawAssetId = url.pathname.slice("/api/media/filmstrip/".length);
        let assetId = "";
        try {
          assetId = decodeURIComponent(rawAssetId).trim();
        } catch {
          sendJson(res, 400, { error: "ID asset tidak valid." });
          return;
        }
        if (!assetId || !/^[a-zA-Z0-9_-]+$/.test(assetId)) {
          sendJson(res, 400, { error: "ID asset tidak valid." });
          return;
        }

        const entry = assetFileMap.get(assetId);
        if (!entry) {
          sendJson(res, 404, { error: "Asset media tidak ditemukan." });
          return;
        }

        const stripPath = path.join(PROXY_DIR, `${assetId}.strip.jpg`);
        let readyPath: string | null = await fs
          .stat(stripPath)
          .then((s) => (s.isFile() && s.size >= 512 ? stripPath : null))
          .catch(() => null);

        if (!readyPath) {
          let job = pendingFilmstrips.get(assetId);
          if (!job) {
            job = (async () => {
              const project = await loadProjectFromDisk().catch(() => null);
              const durTicks = project?.assets[assetId]?.durationTicks;
              const durationSec = durTicks && durTicks > 0 ? ticksToSeconds(durTicks) : 6;
              const out = await ensureFilmstripForAsset({
                assetId,
                sourcePath: entry.proxyPath ?? entry.originalPath,
                proxyDir: PROXY_DIR,
                durationSec,
              });
              return out.filmstripPath;
            })().finally(() => {
              pendingFilmstrips.delete(assetId);
            });
            pendingFilmstrips.set(assetId, job);
          }
          readyPath = await job;
        }

        if (!readyPath) {
          sendJson(res, 404, { error: "Filmstrip tidak tersedia untuk media ini." });
          return;
        }
        await streamFileWithRange(req, res, readyPath);
        return;
      }

      if (method === "GET" && url.pathname.startsWith("/api/media/waveform/")) {
        const assetId = url.pathname.replace("/api/media/waveform/", "");
        if (waveformCache.has(assetId)) {
          sendJson(res, 200, { peaks: waveformCache.get(assetId) });
          return;
        }
        const entry = assetFileMap.get(assetId);
        if (!entry) {
          sendJson(res, 404, { error: "Waveform tidak ditemukan." });
          return;
        }
        const peaks = await extractAudioPeaks(entry.originalPath, 200);
        waveformCache.set(assetId, peaks);
        sendJson(res, 200, { peaks });
        return;
      }

      if (method === "GET" && url.pathname === "/api/ai/models") {
        const status = await getLocalAiStatus(AI_DIR);
        sendJson(res, 200, status);
        return;
      }

      if (method === "POST" && url.pathname === "/api/ai/models/download") {
        const payload = await readJsonBody<{ modelId?: string }>(req);
        const modelId = String(payload.modelId ?? "");
        if (!isValidWhisperModelId(modelId)) {
          sendJson(res, 400, { error: "ID model Whisper tidak valid." });
          return;
        }
        const started = startModelDownload(AI_DIR, modelId);
        sendJson(res, started.started ? 202 : 409, started);
        return;
      }

      if (method === "POST" && url.pathname === "/api/ai/models/cancel") {
        const status = cancelModelDownload();
        sendJson(res, 200, { ok: true, status });
        return;
      }

      if (method === "DELETE" && url.pathname.startsWith("/api/ai/models/")) {
        const modelId = decodeURIComponent(url.pathname.replace("/api/ai/models/", "")).trim();
        const result = await deleteInstalledModel(AI_DIR, modelId);
        sendJson(res, result.deleted ? 200 : 404, result);
        return;
      }

      if (method === "GET" && url.pathname === "/api/transcription/status") {
        const [pathWhisper, aiStatus, fonts] = await Promise.all([
          probeLocalWhisperAvailability(),
          getLocalAiStatus(AI_DIR),
          listAvailableFonts(FONTS_DIR),
        ]);
        const managedBin = await resolveWhisperBinary(AI_DIR);
        const installedModels = aiStatus.models.filter((m) => m.installed).map((m) => m.id);
        sendJson(res, 200, {
          vadReady: true,
          whisperLocalAvailable: managedBin.installed || pathWhisper.whisperLocalAvailable,
          whisperBinaryPath: managedBin.binaryPath ?? pathWhisper.binaryPath,
          installedModels,
          systemFonts: fonts.systemFonts,
          customFonts: fonts.customFonts,
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/transcription/analyze") {
        const payload = await readJsonBody<{
          assetId: string;
          mode?: "whisper-local" | "vad-sample" | "vad-script" | "srt-import" | "lrc-import";
          modelId?: string;
          language?: "id" | "en" | "auto";
          scriptText?: string;
          srtText?: string;
          lrcText?: string;
          silenceThresholdDb?: number;
          minSilenceMs?: number;
        }>(req);
        const entry = assetFileMap.get(payload.assetId);
        if (!entry) {
          sendJson(res, 404, { error: "Asset media tidak ditemukan untuk dianalisis." });
          return;
        }
        const mode = payload.mode ?? "vad-sample";
        if (mode === "whisper-local") {
          const requestedModel = String(payload.modelId ?? "small-q5_1");
          if (!isValidWhisperModelId(requestedModel)) {
            sendJson(res, 400, { error: "ID model Whisper tidak valid." });
            return;
          }
          try {
            const result = await transcribeMediaWithLocalWhisper({
              aiRoot: AI_DIR,
              mediaPath: entry.originalPath,
              assetId: payload.assetId,
              modelId: requestedModel,
              language: payload.language ?? "id",
            });
            sendJson(res, 200, {
              transcript: result.transcript,
              inferenceMs: result.inferenceMs,
              modelId: result.modelId,
            });
          } catch (err) {
            sendJson(res, 400, {
              error: err instanceof Error ? err.message : "Gagal menjalankan transkripsi Whisper lokal.",
            });
          }
          return;
        }
        if (mode === "srt-import") {
          const srtText = String(payload.srtText ?? "").trim();
          if (!srtText) {
            sendJson(res, 400, { error: "Teks .SRT kosong." });
            return;
          }
          const transcript = parseSrtToTranscript(srtText, payload.assetId);
          sendJson(res, 200, { transcript });
          return;
        }
        if (mode === "lrc-import") {
          const lrcText = String(payload.lrcText ?? payload.srtText ?? "").trim();
          if (!lrcText) {
            sendJson(res, 400, { error: "Teks .LRC kosong." });
            return;
          }
          const transcript = parseLrcToTranscript(lrcText, payload.assetId);
          sendJson(res, 200, { transcript });
          return;
        }

        const probed = await probeMediaFile(
          entry.originalPath,
          payload.assetId,
          path.basename(entry.originalPath)
        );
        const segments = await detectSpeechSegmentsWithFfmpeg(
          entry.originalPath,
          probed.durationTicks,
          {
            silenceThresholdDb: payload.silenceThresholdDb,
            minSilenceMs: payload.minSilenceMs,
          }
        );

        const transcript =
          mode === "vad-script" && String(payload.scriptText ?? "").trim().length > 0
            ? alignScriptToSpeechSegments(String(payload.scriptText), segments, payload.assetId, "vad-script")
            : buildSampleTalkingTranscript(payload.assetId, segments);
        sendJson(res, 200, { transcript });
        return;
      }

      if (method === "GET" && url.pathname === "/api/fonts") {
        const fonts = await listAvailableFonts(FONTS_DIR);
        sendJson(res, 200, fonts);
        return;
      }

      if (method === "POST" && url.pathname === "/api/fonts/upload") {
        const rawName = decodeURIComponent(
          String(req.headers["x-file-name"] ?? "custom-font.ttf")
        );
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const font = await saveUploadedFont(FONTS_DIR, rawName, Buffer.concat(chunks));
        sendJson(res, 200, { font });
        return;
      }

      if (method === "GET" && url.pathname.startsWith("/api/fonts/file/")) {
        const fileName = path.basename(decodeURIComponent(url.pathname.replace("/api/fonts/file/", "")));
        const target = path.join(FONTS_DIR, fileName);
        try {
          await streamFileWithRange(req, res, target);
        } catch {
          sendJson(res, 404, { error: "File font tidak ditemukan." });
        }
        return;
      }

      if (method === "GET" && url.pathname === "/api/luts") {
        const luts = await listCustomLuts(LUTS_DIR);
        sendJson(res, 200, { luts });
        return;
      }

      if (method === "POST" && url.pathname === "/api/luts/upload") {
        const rawName = decodeURIComponent(
          String(req.headers["x-file-name"] ?? "custom-lut.cube")
        );
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const lut = await saveUploadedLut(LUTS_DIR, rawName, Buffer.concat(chunks));
        sendJson(res, 200, { lut });
        return;
      }

      if (method === "POST" && url.pathname === "/api/captions/export") {
        const payload = await readJsonBody<{ project: EditAhProject; format: "srt" | "ass" }>(req);
        const normalized = normalizeProject(payload.project);
        const beats = buildActiveCaptionBeats(normalized);
        const safeBase =
          normalized.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "editah-captions";
        if (payload.format === "ass") {
          const dims = getDimensionsForAspectRatio(normalized.settings.aspectRatio, "1080p");
          sendJson(res, 200, {
            fileName: `${safeBase}.ass`,
            content: generateAssFromBeats(beats, normalized.captions, dims.width, dims.height),
          });
          return;
        }
        sendJson(res, 200, {
          fileName: `${safeBase}.srt`,
          content: generateSrtFromBeats(beats),
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/timeline/export-handoff") {
        const payload = await readJsonBody<{
          project: EditAhProject;
          format: "edl" | "fcpxml";
        }>(req);
        const normalized = normalizeProject(payload.project);
        const safeBase =
          normalized.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "editah-timeline";
        if (payload.format === "fcpxml") {
          sendJson(res, 200, {
            fileName: `${safeBase}.fcpxml`,
            mimeType: "application/xml;charset=utf-8",
            content: generateFcpxml(normalized),
          });
          return;
        }
        sendJson(res, 200, {
          fileName: `${safeBase}.edl`,
          mimeType: "text/plain;charset=utf-8",
          content: generateCmx3600Edl(normalized),
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/cache/clear") {
        await enforceCacheQuota(PROXY_DIR, 0);
        for (const entry of assetFileMap.values()) {
          delete entry.proxyPath;
          delete entry.proxyRev;
          delete entry.audioProxyPath;
          delete entry.audioProxyRev;
        }
        const disk = await getDiskStatus(CACHE_ROOT, PROXY_DIR);
        sendJson(res, 200, { ok: true, disk });
        return;
      }

      if (method === "POST" && url.pathname === "/api/export") {
        const payload = await readJsonBody<{
          project: EditAhProject;
          request: ExportRequest;
        }>(req);
        const normalized = normalizeProject(payload.project);
        const validation = validateProject(normalized);
        if (!validation.valid) {
          sendJson(res, 400, { error: validation.errors.join(" ") });
          return;
        }

        const jobId = makeUniqueId("exp");
        const format =
          payload.request?.format === "webm" || payload.request?.format === "mp3"
            ? payload.request.format
            : "mp4";
        const safeBase =
          normalized.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "editah-export";
        const outputPath = path.join(EXPORT_DIR, `${safeBase}-${jobId}.${format}`);

        const assetPaths: Record<string, string> = {};
        for (const [id, entry] of assetFileMap.entries()) {
          assetPaths[id] = entry.originalPath;
        }

        const queuedEntry: QueuedExportTask = {
          jobId,
          project: normalized,
          request: { ...payload.request, format },
          assetPaths,
          outputPath,
          encoder: payload.request.preferredEncoder ?? hw.bestEncoder,
        };
        exportJobs.set(jobId, {
          jobId,
          status: "queued",
          progress: 0,
          queuePosition: exportQueue.length + 1,
          createdAt: new Date().toISOString(),
          message: `Dalam antrean export (posisi ${exportQueue.length + 1})...`,
          outputPath,
        });
        exportQueue.push(queuedEntry);
        refreshQueuePositions();
        processNextExportJob();

        sendJson(res, 202, { jobId });
        return;
      }

      if (method === "GET" && url.pathname === "/api/export/queue") {
        const jobs = Array.from(exportJobs.values()).map(({ outputPath: _op, ...rest }) => rest);
        sendJson(res, 200, { activeJobId: activeExportJobId, jobs });
        return;
      }

      if (method === "POST" && url.pathname.startsWith("/api/export/") && url.pathname.endsWith("/cancel")) {
        const jobId = url.pathname.replace("/api/export/", "").replace("/cancel", "");
        const job = exportJobs.get(jobId);
        if (!job) {
          sendJson(res, 404, { error: "Job export tidak ditemukan." });
          return;
        }
        if (job.status === "done" || job.status === "error" || job.status === "cancelled") {
          sendJson(res, 200, { ok: true, job: { ...job, outputPath: undefined } });
          return;
        }
        const qIdx = exportQueue.findIndex((t) => t.jobId === jobId);
        if (qIdx >= 0) {
          exportQueue.splice(qIdx, 1);
          refreshQueuePositions();
        }
        job.status = "cancelled";
        job.cancelledAt = new Date().toISOString();
        job.message = "Export dibatalkan.";
        const controller = exportAbortControllers.get(jobId);
        if (controller) controller.abort();
        sendJson(res, 200, { ok: true, job: { ...job, outputPath: undefined } });
        return;
      }

      if (method === "GET" && url.pathname.startsWith("/api/export/")) {
        const rest = url.pathname.replace("/api/export/", "");
        if (rest.endsWith("/download")) {
          const jobId = rest.replace("/download", "");
          const job = exportJobs.get(jobId);
          if (!job || !job.outputPath || job.status !== "done") {
            sendJson(res, 404, { error: "File hasil export belum tersedia." });
            return;
          }
          await streamFileWithRange(
            req,
            res,
            job.outputPath,
            job.result?.fileName ?? "editah-export.mp4"
          );
          return;
        }

        const job = exportJobs.get(rest);
        if (!job) {
          sendJson(res, 404, { error: "Job export tidak ditemukan." });
          return;
        }
        sendJson(res, 200, {
          jobId: job.jobId,
          status: job.status,
          progress: job.progress,
          queuePosition: job.queuePosition,
          createdAt: job.createdAt,
          cancelledAt: job.cancelledAt,
          message: job.message,
          result: job.result,
          error: job.error,
        });
        return;
      }

      // Static frontend fallback
      if (method === "GET") {
        const served = await serveStaticFrontend(url.pathname, res);
        if (served) return;
      }

      sendJson(res, 404, { error: `Route tidak ditemukan: ${url.pathname}` });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : "Terjadi kesalahan internal engine.",
      });
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(port, bindHost, () => resolve());
  });

  const lanMsg =
    bindHost === "0.0.0.0"
      ? ` | Mobile LAN: ${discoverLocalLanUrls(port).join(", ") || "tidak ada IP LAN"}`
      : "";
  console.log(
    `[EditAh! Engine] Running on http://${bindHost}:${port}${lanMsg} | Encoder: ${hw.bestEncoderLabel} | CPU: ${hw.cpuCores}T`
  );
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void startEditAhServer();
}
