import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  alignScriptToSpeechSegments,
  buildActiveCaptionBeats,
  createDefaultProject,
  EditAhProject,
  ExportProgress,
  ExportRequest,
  generateAssFromBeats,
  generateSrtFromBeats,
  getDimensionsForAspectRatio,
  makeUniqueId,
  MediaAsset,
  normalizeProject,
  parseSrtToTranscript,
  validateProject,
} from "@editah/core";
import { enforceCacheQuota, getDiskStatus } from "./disk-guard.js";
import { exportProjectToMp4 } from "./exporter.js";
import { listAvailableFonts, saveUploadedFont } from "./font-manager.js";
import { probeHardwareCapabilities } from "./hw-probe.js";
import { listCustomLuts, saveUploadedLut } from "./lut-manager.js";
import { probeMediaFile } from "./media-probe.js";
import { ensureProxyForAsset } from "./proxy-manager.js";
import { generateSampleMusicBed, generateSampleTalkingClip } from "./sample-generator.js";
import {
  buildSampleTalkingTranscript,
  detectSpeechSegmentsWithFfmpeg,
  probeLocalWhisperAvailability,
} from "./vad-analyzer.js";
import { extractAudioPeaks } from "./waveform.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const CACHE_ROOT = path.join(REPO_ROOT, ".editah-cache");
const MEDIA_DIR = path.join(CACHE_ROOT, "media");
const PROXY_DIR = path.join(CACHE_ROOT, "proxies");
const EXPORT_DIR = path.join(CACHE_ROOT, "exports");
const FONTS_DIR = path.join(CACHE_ROOT, "fonts");
const LUTS_DIR = path.join(CACHE_ROOT, "luts");
const WORKSPACE_DIR = path.join(CACHE_ROOT, "workspace");
const PROJECT_FILE = path.join(WORKSPACE_DIR, "project.json");
const BACKUP_FILE = path.join(WORKSPACE_DIR, "project.bak.json");
const WAL_FILE = path.join(WORKSPACE_DIR, "project.wal.jsonl");
const DESKTOP_DIST = path.join(REPO_ROOT, "apps/desktop/dist");
const MAX_WAL_BYTES = 2 * 1024 * 1024; // 2 MB cap for low-disk hygiene
const SERVER_START_MS = Date.now();

const assetFileMap = new Map<string, { originalPath: string; proxyPath?: string }>();
const waveformCache = new Map<string, number[]>();
const exportJobs = new Map<string, ExportProgress & { outputPath?: string }>();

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
      const hasProxy = await fs
        .stat(proxyPath)
        .then(() => true)
        .catch(() => false);
      assetFileMap.set(assetId, {
        originalPath,
        ...(hasProxy ? { proxyPath } : {}),
      });
    }
  } catch {
    // Ignore empty media dir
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

  const extraHeaders: Record<string, string> = downloadName
    ? { "Content-Disposition": `attachment; filename="${downloadName}"` }
    : {};

  if (range) {
    const match = range.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = Math.min(fileSize - 1, Number(match[1]));
      const end = match[2] ? Math.min(fileSize - 1, Number(match[2])) : fileSize - 1;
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
        "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type,X-File-Name",
      });
      res.end();
      return;
    }

    try {
      if (method === "GET" && url.pathname === "/api/health") {
        const disk = await getDiskStatus(CACHE_ROOT, PROXY_DIR);
        sendJson(res, 200, { ok: true, hardware: hw, disk, cacheRoot: CACHE_ROOT });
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
        const body = JSON.stringify(project, null, 2);
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeBase}.editah.json"`,
          "Cache-Control": "no-store",
        });
        res.end(body);
        return;
      }

      if (method === "POST" && url.pathname === "/api/project/import") {
        const payload = await readJsonBody<{ project?: EditAhProject } | EditAhProject>(req);
        const rawProject =
          payload && typeof payload === "object" && "project" in payload && payload.project
            ? payload.project
            : (payload as EditAhProject);
        const normalized = normalizeProject(rawProject);
        const validation = validateProject(normalized);
        if (!validation.valid) {
          sendJson(res, 400, { error: validation.errors.join(" ") });
          return;
        }
        await saveProjectAtomic(normalized);
        sendJson(res, 200, { ok: true, project: normalized });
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
        assetFileMap.set(assetId, { originalPath: outputPath });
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
        assetFileMap.set(assetId, { originalPath: outputPath });
        const peaks = await extractAudioPeaks(outputPath, 180);
        waveformCache.set(assetId, peaks);
        sendJson(res, 200, { asset, peaks });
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
        assetFileMap.set(assetId, { originalPath: destPath });

        let peaks: number[] = [];
        if (asset.hasAudio) {
          peaks = await extractAudioPeaks(destPath, 200);
          waveformCache.set(assetId, peaks);
        }

        // Create background QSV proxy only for video files when disk policy allows
        if (asset.kind === "video") {
          void ensureProxyForAsset({
            assetId,
            sourcePath: destPath,
            proxyDir: PROXY_DIR,
            hwEncoder: hw.bestEncoder,
            isVfr: asset.isVfr,
            sourceHeight: asset.height,
          }).then((out) => {
            if (out.proxyPath) {
              const entry = assetFileMap.get(assetId);
              if (entry) entry.proxyPath = out.proxyPath;
            }
          });
        }

        sendJson(res, 200, { asset, peaks });
        return;
      }

      if (method === "GET" && url.pathname.startsWith("/api/media/stream/")) {
        const assetId = url.pathname.replace("/api/media/stream/", "");
        const useOriginal = url.searchParams.get("orig") === "1";
        const entry = assetFileMap.get(assetId);
        if (!entry) {
          sendJson(res, 404, { error: "Asset media tidak ditemukan." });
          return;
        }
        const target = !useOriginal && entry.proxyPath ? entry.proxyPath : entry.originalPath;
        await streamFileWithRange(req, res, target);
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

      if (method === "GET" && url.pathname === "/api/transcription/status") {
        const [whisper, fonts] = await Promise.all([
          probeLocalWhisperAvailability(),
          listAvailableFonts(FONTS_DIR),
        ]);
        sendJson(res, 200, {
          vadReady: true,
          whisperLocalAvailable: whisper.whisperLocalAvailable,
          whisperBinaryPath: whisper.binaryPath,
          systemFonts: fonts.systemFonts,
          customFonts: fonts.customFonts,
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/transcription/analyze") {
        const payload = await readJsonBody<{
          assetId: string;
          mode?: "vad-sample" | "vad-script" | "srt-import";
          scriptText?: string;
          srtText?: string;
          silenceThresholdDb?: number;
          minSilenceMs?: number;
        }>(req);
        const entry = assetFileMap.get(payload.assetId);
        if (!entry) {
          sendJson(res, 404, { error: "Asset media tidak ditemukan untuk dianalisis." });
          return;
        }
        const mode = payload.mode ?? "vad-sample";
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

      if (method === "POST" && url.pathname === "/api/cache/clear") {
        await enforceCacheQuota(PROXY_DIR, 0);
        for (const entry of assetFileMap.values()) {
          delete entry.proxyPath;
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
        const safeBase =
          normalized.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "editah-export";
        const outputPath = path.join(EXPORT_DIR, `${safeBase}-${jobId}.mp4`);

        const assetPaths: Record<string, string> = {};
        for (const [id, entry] of assetFileMap.entries()) {
          assetPaths[id] = entry.originalPath;
        }

        exportJobs.set(jobId, {
          jobId,
          status: "queued",
          progress: 0,
          message: "Export masuk antrean...",
          outputPath,
        });

        void exportProjectToMp4({
          project: normalized,
          request: payload.request,
          assetPaths,
          outputPath,
          encoder: payload.request.preferredEncoder ?? hw.bestEncoder,
          fontsDir: FONTS_DIR,
          lutsDir: LUTS_DIR,
          onProgress: (progress, message) => {
            const job = exportJobs.get(jobId);
            if (job) {
              job.status = progress >= 95 ? "verifying" : "encoding";
              job.progress = progress;
              job.message = message;
            }
          },
        })
          .then((result) => {
            exportJobs.set(jobId, {
              jobId,
              status: "done",
              progress: 100,
              message: "Export selesai dan terverifikasi.",
              result,
              outputPath,
            });
          })
          .catch((err) => {
            exportJobs.set(jobId, {
              jobId,
              status: "error",
              progress: 0,
              message: "Export gagal.",
              error: err instanceof Error ? err.message : String(err),
            });
          });

        sendJson(res, 202, { jobId });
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
