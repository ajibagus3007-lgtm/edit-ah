import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  AssetTranscript,
  LocalAiDownloadState,
  LocalAiStatus,
  LocalWhisperModelInfo,
  parseWhisperCppJsonToTranscript,
  WhisperModelId,
} from "@editah/core";
import { getDiskStatus } from "./disk-guard.js";

const execFileAsync = promisify(execFile);

export const WHISPER_RUNTIME_VERSION = "b5907";
export const WHISPER_RUNTIME_WIN_X64_URL =
  "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip";

export interface WhisperModelCatalogEntry {
  id: WhisperModelId;
  name: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  url: string;
  description: string;
  recommended: boolean;
  license: string;
}

export const WHISPER_MODEL_CATALOG: Record<WhisperModelId, WhisperModelCatalogEntry> = {
  "tiny-q5_1": {
    id: "tiny-q5_1",
    name: "Whisper Tiny (q5_1)",
    fileName: "ggml-tiny-q5_1.bin",
    sizeBytes: 32152673,
    sha256: "818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin",
    description: "Paling ringan dan cepat (31 MB). Cocok untuk tes cepat & CPU lawas.",
    recommended: false,
    license: "MIT",
  },
  "base-q5_1": {
    id: "base-q5_1",
    name: "Whisper Base (q5_1)",
    fileName: "ggml-base-q5_1.bin",
    sizeBytes: 59707625,
    sha256: "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin",
    description: "Seimbang untuk audio bicara jelas (57 MB). Cepat di CPU laptop harian.",
    recommended: false,
    license: "MIT",
  },
  "small-q5_1": {
    id: "small-q5_1",
    name: "Whisper Small (q5_1)",
    fileName: "ggml-small-q5_1.bin",
    sizeBytes: 190085487,
    sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin",
    description: "Paling akurat untuk Bahasa Indonesia & campur Inggris (181 MB).",
    recommended: true,
    license: "MIT",
  },
};

export function isValidWhisperModelId(id: string): id is WhisperModelId {
  return Object.prototype.hasOwnProperty.call(WHISPER_MODEL_CATALOG, id);
}

const IDLE_DOWNLOAD_STATE: LocalAiDownloadState = {
  active: false,
  target: null,
  modelId: null,
  stage: "idle",
  downloadedBytes: 0,
  totalBytes: 0,
  percent: 0,
  message: "Siap.",
};

let downloadState: LocalAiDownloadState = { ...IDLE_DOWNLOAD_STATE };
let activeAbort: AbortController | null = null;
let activeTmpFile: string | null = null;

async function findBinaryRecursive(dir: string, targetNames: Set<string>): Promise<string | null> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && targetNames.has(entry.name.toLowerCase())) {
      return full;
    }
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const nested = await findBinaryRecursive(path.join(dir, entry.name), targetNames);
    if (nested) return nested;
  }
  return null;
}

/**
 * Checks managed AI directory first, then falls back to PATH.
 */
export async function resolveWhisperBinary(aiRoot: string): Promise<{
  installed: boolean;
  binaryPath: string | null;
  source: "managed" | "path" | null;
}> {
  const binDir = path.join(aiRoot, "bin");
  const candidates =
    process.platform === "win32"
      ? new Set(["whisper-cli.exe"])
      : new Set(["whisper-cli"]);

  const managed = await findBinaryRecursive(binDir, candidates);
  if (managed) {
    return { installed: true, binaryPath: managed, source: "managed" };
  }

  for (const bin of ["whisper-cli", "whisper"]) {
    try {
      const cmd = process.platform === "win32" ? "where.exe" : "which";
      const { stdout } = await execFileAsync(cmd, [bin], { timeout: 3000 });
      const firstLine = stdout.split(/\r?\n/).find((l) => l.trim().length > 0);
      if (firstLine) {
        return { installed: true, binaryPath: firstLine.trim(), source: "path" };
      }
    } catch {
      // Not on PATH
    }
  }
  return { installed: false, binaryPath: null, source: null };
}

export async function getLocalAiStatus(aiRoot: string): Promise<LocalAiStatus> {
  const modelsDir = path.join(aiRoot, "models");
  await fs.mkdir(modelsDir, { recursive: true });
  const [binInfo, disk] = await Promise.all([
    resolveWhisperBinary(aiRoot),
    getDiskStatus(aiRoot, aiRoot).catch(() => ({
      driveFreeBytes: 0,
      driveTotalBytes: 0,
      cacheUsedBytes: 0,
      cacheLimitBytes: 0,
      policyMode: "standard" as const,
    })),
  ]);

  const models: LocalWhisperModelInfo[] = [];
  for (const entry of Object.values(WHISPER_MODEL_CATALOG)) {
    const filePath = path.join(modelsDir, entry.fileName);
    let installed = false;
    let installedBytes = 0;
    try {
      const st = await fs.stat(filePath);
      if (st.isFile() && st.size > 1_000_000) {
        installed = true;
        installedBytes = st.size;
      }
    } catch {
      // Not installed
    }
    models.push({
      id: entry.id,
      name: entry.name,
      fileName: entry.fileName,
      sizeBytes: entry.sizeBytes,
      sha256: entry.sha256,
      description: entry.description,
      recommended: entry.recommended,
      license: entry.license,
      installed,
      installedBytes,
    });
  }

  return {
    runtimeInstalled: binInfo.installed,
    binaryPath: binInfo.binaryPath,
    runtimeVersion: WHISPER_RUNTIME_VERSION,
    modelsDir,
    diskFreeBytes: disk.driveFreeBytes,
    models,
    download: { ...downloadState },
  };
}

async function downloadFileWithProgress(
  url: string,
  destTmpPath: string,
  signal: AbortSignal,
  expectedTotalBytes: number,
  onProgress: (downloaded: number, total: number) => void
): Promise<{ bytesWritten: number; sha256: string }> {
  const resp = await fetch(url, { signal, redirect: "follow" });
  if (!resp.ok || !resp.body) {
    throw new Error(`Gagal mengunduh (${resp.status} ${resp.statusText}).`);
  }

  const headerLen = Number(resp.headers.get("content-length") ?? 0);
  const totalBytes = headerLen > 0 ? headerLen : expectedTotalBytes;

  await fs.mkdir(path.dirname(destTmpPath), { recursive: true });
  const hash = crypto.createHash("sha256");
  const ws = createWriteStream(destTmpPath);
  const reader = resp.body.getReader();

  let bytesWritten = 0;
  let lastReport = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        hash.update(value);
        if (!ws.write(value)) {
          await new Promise<void>((resolve, reject) => {
            ws.once("drain", resolve);
            ws.once("error", reject);
          });
        }
        bytesWritten += value.byteLength;
        const now = Date.now();
        if (now - lastReport >= 120 || bytesWritten >= totalBytes) {
          onProgress(bytesWritten, totalBytes);
          lastReport = now;
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      ws.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });
  } catch (err) {
    ws.destroy();
    await fs.unlink(destTmpPath).catch(() => {});
    throw err;
  }

  return { bytesWritten, sha256: hash.digest("hex") };
}

async function extractZipWindows(zipPath: string, destDir: string): Promise<void> {
  await fs.mkdir(destDir, { recursive: true });
  const safeZip = zipPath.replace(/'/g, "''");
  const safeDest = destDir.replace(/'/g, "''");
  await execFileAsync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `Expand-Archive -LiteralPath '${safeZip}' -DestinationPath '${safeDest}' -Force`,
    ],
    { timeout: 60_000 }
  );
}

/**
 * Starts asynchronous download of whisper.cpp runtime (if missing) + requested model
 * with streaming SHA-256 verification and atomic rename.
 */
export function startModelDownload(
  aiRoot: string,
  modelId: WhisperModelId
): { started: boolean; reason?: string; status: LocalAiDownloadState } {
  if (!isValidWhisperModelId(modelId)) {
    return {
      started: false,
      reason: "ID model Whisper tidak valid.",
      status: { ...downloadState },
    };
  }
  if (downloadState.active) {
    return {
      started: false,
      reason: "Sedang ada proses unduhan model yang berjalan.",
      status: { ...downloadState },
    };
  }

  const entry = WHISPER_MODEL_CATALOG[modelId];
  const controller = new AbortController();
  activeAbort = controller;

  downloadState = {
    active: true,
    target: "model",
    modelId,
    stage: "downloading-model",
    downloadedBytes: 0,
    totalBytes: entry.sizeBytes,
    percent: 0,
    message: `Menyiapkan unduhan ${entry.name}...`,
  };

  void (async () => {
    const binDir = path.join(aiRoot, "bin");
    const modelsDir = path.join(aiRoot, "models");
    await fs.mkdir(binDir, { recursive: true });
    await fs.mkdir(modelsDir, { recursive: true });

    try {
      // Check free disk space headroom (model size + 200 MB safety buffer)
      const disk = await getDiskStatus(aiRoot, aiRoot).catch(() => null);
      const minRequired = entry.sizeBytes + 200 * 1024 * 1024;
      if (disk && disk.driveFreeBytes > 0 && disk.driveFreeBytes < minRequired) {
        throw new Error(
          `Ruang disk tidak cukup (tersedia ${Math.round(disk.driveFreeBytes / (1024 * 1024))} MB, butuh minimal ${Math.round(minRequired / (1024 * 1024))} MB).`
        );
      }

      // Step 1: Ensure runtime binary exists
      const binCheck = await resolveWhisperBinary(aiRoot);
      if (!binCheck.installed) {
        if (process.platform !== "win32") {
          throw new Error(
            "Auto-unduh runtime whisper.cpp saat ini hanya mendukung Windows x64. Pasang whisper-cli di PATH."
          );
        }
        const zipTmp = path.join(aiRoot, `whisper-runtime-${WHISPER_RUNTIME_VERSION}.zip.tmp`);
        activeTmpFile = zipTmp;
        downloadState = {
          active: true,
          target: "runtime",
          modelId,
          stage: "downloading-runtime",
          downloadedBytes: 0,
          totalBytes: 9_168_428,
          percent: 0,
          message: `Mengunduh runtime whisper.cpp (${WHISPER_RUNTIME_VERSION})...`,
        };
        await downloadFileWithProgress(
          WHISPER_RUNTIME_WIN_X64_URL,
          zipTmp,
          controller.signal,
          9_168_428,
          (dl, tot) => {
            downloadState = {
              ...downloadState,
              downloadedBytes: dl,
              totalBytes: tot,
              percent: tot > 0 ? Math.min(99, Math.round((dl / tot) * 100)) : 0,
            };
          }
        );

        downloadState = {
          ...downloadState,
          stage: "extracting-runtime",
          percent: 99,
          message: "Mengekstrak runtime whisper.cpp...",
        };
        const realZip = zipTmp.replace(/\.tmp$/, "");
        await fs.rename(zipTmp, realZip);
        activeTmpFile = realZip;
        await extractZipWindows(realZip, binDir);
        await fs.unlink(realZip).catch(() => {});
        activeTmpFile = null;

        const verifyBin = await resolveWhisperBinary(aiRoot);
        if (!verifyBin.installed) {
          throw new Error("Runtime selesai diekstrak tetapi whisper-cli.exe tidak ditemukan.");
        }
      }

      // Step 2: Download model .bin with streaming SHA-256 verification
      const modelDest = path.join(modelsDir, entry.fileName);
      const modelTmp = `${modelDest}.tmp`;
      activeTmpFile = modelTmp;

      downloadState = {
        active: true,
        target: "model",
        modelId,
        stage: "downloading-model",
        downloadedBytes: 0,
        totalBytes: entry.sizeBytes,
        percent: 0,
        message: `Mengunduh ${entry.name}...`,
      };

      const { sha256 } = await downloadFileWithProgress(
        entry.url,
        modelTmp,
        controller.signal,
        entry.sizeBytes,
        (dl, tot) => {
          downloadState = {
            ...downloadState,
            downloadedBytes: dl,
            totalBytes: tot,
            percent: tot > 0 ? Math.min(99, Math.round((dl / tot) * 100)) : 0,
          };
        }
      );

      downloadState = {
        ...downloadState,
        stage: "verifying-sha256",
        percent: 99,
        message: "Memverifikasi checksum SHA-256...",
      };

      if (sha256.toLowerCase() !== entry.sha256.toLowerCase()) {
        await fs.unlink(modelTmp).catch(() => {});
        throw new Error("Checksum SHA-256 model tidak cocok. File sementara dihapus demi keamanan.");
      }

      await fs.rename(modelTmp, modelDest);
      activeTmpFile = null;

      downloadState = {
        active: false,
        target: null,
        modelId,
        stage: "done",
        downloadedBytes: entry.sizeBytes,
        totalBytes: entry.sizeBytes,
        percent: 100,
        message: `${entry.name} siap dipakai secara offline.`,
      };
    } catch (err) {
      if (activeTmpFile) {
        await fs.unlink(activeTmpFile).catch(() => {});
        activeTmpFile = null;
      }
      if (controller.signal.aborted) {
        downloadState = {
          active: false,
          target: null,
          modelId: null,
          stage: "cancelled",
          downloadedBytes: 0,
          totalBytes: 0,
          percent: 0,
          message: "Unduhan dibatalkan.",
        };
      } else {
        const msg = err instanceof Error ? err.message : "Gagal mengunduh model AI lokal.";
        downloadState = {
          active: false,
          target: null,
          modelId,
          stage: "error",
          downloadedBytes: 0,
          totalBytes: 0,
          percent: 0,
          message: msg,
          error: msg,
        };
      }
    } finally {
      activeAbort = null;
    }
  })();

  return { started: true, status: { ...downloadState } };
}

export function cancelModelDownload(): LocalAiDownloadState {
  if (activeAbort) {
    activeAbort.abort();
  }
  return { ...downloadState };
}

export async function deleteInstalledModel(
  aiRoot: string,
  modelId: string
): Promise<{ deleted: boolean; reason?: string }> {
  if (!isValidWhisperModelId(modelId)) {
    return { deleted: false, reason: "ID model tidak valid." };
  }
  const entry = WHISPER_MODEL_CATALOG[modelId];
  const modelPath = path.join(aiRoot, "models", path.basename(entry.fileName));
  try {
    await fs.unlink(modelPath);
    return { deleted: true };
  } catch {
    return { deleted: false, reason: "File model tidak ditemukan di disk." };
  }
}

export interface TranscribeLocalWhisperResult {
  transcript: AssetTranscript;
  inferenceMs: number;
  modelId: WhisperModelId;
  binaryPath: string;
}

/**
 * Extracts 16 kHz mono PCM WAV with FFmpeg and runs local whisper-cli.exe
 * to produce genuine word-level timestamps offline.
 */
export async function transcribeMediaWithLocalWhisper(params: {
  aiRoot: string;
  mediaPath: string;
  assetId: string;
  modelId: WhisperModelId;
  language?: "id" | "en" | "auto";
  threads?: number;
}): Promise<TranscribeLocalWhisperResult> {
  if (!isValidWhisperModelId(params.modelId)) {
    throw new Error("ID model Whisper tidak valid.");
  }
  const entry = WHISPER_MODEL_CATALOG[params.modelId];
  const binInfo = await resolveWhisperBinary(params.aiRoot);
  if (!binInfo.installed || !binInfo.binaryPath) {
    throw new Error(
      "Runtime whisper.cpp belum terpasang. Unduh model terlebih dahulu di panel Model AI Lokal."
    );
  }
  const modelPath = path.join(params.aiRoot, "models", entry.fileName);
  const modelStat = await fs.stat(modelPath).catch(() => null);
  if (!modelStat || !modelStat.isFile()) {
    throw new Error(
      `Model ${entry.name} belum diunduh. Silakan unduh di panel Model AI Lokal.`
    );
  }

  const tmpDir = path.join(aiRootSafeTmp(params.aiRoot), `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  await fs.mkdir(tmpDir, { recursive: true });
  const tmpWav = path.join(tmpDir, "audio16k.wav");
  const outPrefix = path.join(tmpDir, "whisper-out");
  const outJson = `${outPrefix}.json`;

  try {
    // 1. Convert input media audio to 16kHz mono 16-bit PCM WAV
    await new Promise<void>((resolve, reject) => {
      const ff = spawn("ffmpeg", [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        params.mediaPath,
        "-vn",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        tmpWav,
      ]);
      let stderr = "";
      ff.stderr.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
      });
      ff.on("error", (err) => reject(new Error(`FFmpeg error: ${err.message}`)));
      ff.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Gagal ekstrak audio WAV untuk Whisper: ${stderr.trim() || `exit ${code}`}`));
      });
    });

    // 2. Run whisper-cli.exe locally with full JSON token timestamps
    const langChoice = params.language ?? "id";
    const safeThreads = Math.max(1, Math.min(os.cpus().length || 4, params.threads ?? Math.max(1, Math.floor((os.cpus().length || 4) / 2))));
    const args = [
      "-m",
      modelPath,
      "-f",
      tmpWav,
      "-l",
      langChoice,
      "-ojf",
      "-ml",
      "1",
      "-sow",
      "-t",
      String(safeThreads),
      "-of",
      outPrefix,
    ];

    const startedAt = Date.now();
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(binInfo.binaryPath!, args, {
        cwd: path.dirname(binInfo.binaryPath!),
      });
      let stderr = "";
      const timer = setTimeout(() => {
        proc.kill("SIGKILL");
        reject(new Error("Transkripsi Whisper melebihi batas waktu 5 menit."));
      }, 300_000);

      proc.stderr.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
      });
      proc.on("error", (err) => {
        clearTimeout(timer);
        reject(new Error(`Gagal menjalankan whisper-cli: ${err.message}`));
      });
      proc.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else {
          const tail = stderr.split(/\r?\n/).slice(-8).join(" ").trim();
          reject(new Error(`whisper-cli keluar dengan kode ${code}: ${tail || "error tidak diketahui"}`));
        }
      });
    });
    const inferenceMs = Date.now() - startedAt;

    const rawJsonText = await fs.readFile(outJson, "utf8");
    const parsedJson = JSON.parse(rawJsonText) as unknown;
    const mappedLang: AssetTranscript["language"] =
      langChoice === "en" ? "en" : langChoice === "auto" ? "id-en" : "id";
    const transcript = parseWhisperCppJsonToTranscript(parsedJson, params.assetId, mappedLang);

    return {
      transcript,
      inferenceMs,
      modelId: params.modelId,
      binaryPath: binInfo.binaryPath,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

function aiRootSafeTmp(aiRoot: string): string {
  return path.join(aiRoot, "tmp");
}
