import type {
  AssetMediaStatus,
  AssetTranscript,
  CustomFontRecord,
  CustomLutRecord,
  DiskStatus,
  EditAhPackageManifest,
  EditAhProject,
  ExportProgress,
  ExportRequest,
  HardwareProbeResult,
  LocalAiDownloadState,
  LocalAiStatus,
  MediaAsset,
  SfxCatalogEntry,
  WhisperModelId,
} from "@editah/core";

export type RamPerformanceProfile = "saver" | "balanced" | "max";

export interface HealthResponse {
  ok: boolean;
  hardware: HardwareProbeResult;
  disk: DiskStatus;
  cacheRoot: string;
  ramProfile?: RamPerformanceProfile;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error("Gagal membaca status hardware engine.");
  return (await res.json()) as HealthResponse;
}

export async function fetchProject(): Promise<EditAhProject> {
  const res = await fetch("/api/project");
  if (!res.ok) throw new Error("Gagal memuat proyek dari disk lokal.");
  const data = (await res.json()) as { project: EditAhProject };
  return data.project;
}

export async function saveProject(project: EditAhProject): Promise<void> {
  const res = await fetch("/api/project", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal menyimpan proyek.");
  }
}

export async function uploadMediaFile(
  file: File
): Promise<{ asset: MediaAsset; peaks: number[] }> {
  const res = await fetch("/api/media/upload", {
    method: "POST",
    headers: {
      "X-File-Name": encodeURIComponent(file.name),
      "Content-Type": file.type || "application/octet-stream",
    },
    body: file,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal mengimpor file media.");
  }
  return (await res.json()) as { asset: MediaAsset; peaks: number[] };
}

export async function generateSampleVideo(): Promise<{
  asset: MediaAsset;
  peaks: number[];
}> {
  const res = await fetch("/api/media/sample", { method: "POST" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal membuat sample video lokal.");
  }
  return (await res.json()) as { asset: MediaAsset; peaks: number[] };
}

export async function generateSampleMusic(): Promise<{
  asset: MediaAsset;
  peaks: number[];
}> {
  const res = await fetch("/api/media/sample-music", { method: "POST" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal membuat sample musik lokal.");
  }
  return (await res.json()) as { asset: MediaAsset; peaks: number[] };
}

export async function fetchWaveform(assetId: string): Promise<number[]> {
  const res = await fetch(`/api/media/waveform/${encodeURIComponent(assetId)}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { peaks: number[] };
  return data.peaks ?? [];
}

export async function deleteMediaAsset(
  assetId: string
): Promise<{ ok: boolean; assetId: string; deletedFromDisk: boolean; removedClipCount: number }> {
  const res = await fetch(`/api/media/${encodeURIComponent(assetId)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal menghapus file media dari penyimpanan lokal.");
  }
  return (await res.json()) as {
    ok: boolean;
    assetId: string;
    deletedFromDisk: boolean;
    removedClipCount: number;
  };
}

export async function clearProxyCache(): Promise<DiskStatus> {
  const res = await fetch("/api/cache/clear", { method: "POST" });
  if (!res.ok) throw new Error("Gagal membersihkan cache proxy.");
  const data = (await res.json()) as { disk: DiskStatus };
  return data.disk;
}

export async function startExportJob(
  project: EditAhProject,
  request: ExportRequest
): Promise<string> {
  const res = await fetch("/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, request }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal memulai export MP4.");
  }
  const data = (await res.json()) as { jobId: string };
  return data.jobId;
}

export async function fetchExportStatus(jobId: string): Promise<ExportProgress> {
  const res = await fetch(`/api/export/${encodeURIComponent(jobId)}`);
  if (!res.ok) throw new Error("Gagal memeriksa status export.");
  return (await res.json()) as ExportProgress;
}

export async function cancelExportJob(jobId: string): Promise<ExportProgress> {
  const res = await fetch(`/api/export/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Gagal membatalkan export.");
  const data = (await res.json()) as { job: ExportProgress };
  return data.job;
}

export async function fetchExportQueue(): Promise<{
  activeJobId: string | null;
  jobs: ExportProgress[];
}> {
  const res = await fetch("/api/export/queue");
  if (!res.ok) return { activeJobId: null, jobs: [] };
  return (await res.json()) as { activeJobId: string | null; jobs: ExportProgress[] };
}

export function getMediaStreamUrl(
  assetId: string,
  original = false,
  proxyRev?: number
): string {
  const base = `/api/media/stream/${encodeURIComponent(assetId)}`;
  if (original) return `${base}?v=orig`;
  if (proxyRev && proxyRev > 0) return `${base}?v=proxy&rev=${proxyRev}`;
  return `${base}?v=orig`;
}

export function getMediaAudioStreamUrl(
  assetId: string,
  audioRev?: number
): string {
  const base = `/api/media/stream/${encodeURIComponent(assetId)}`;
  if (audioRev && audioRev > 0) return `${base}?v=audio&rev=${audioRev}`;
  return `${base}?v=audio`;
}

export async function fetchProxyStatuses(): Promise<
  Record<string, { proxyReady: boolean; proxyRev: number; audioReady?: boolean; audioRev?: number }>
> {
  const res = await fetch("/api/media/proxy-status");
  if (!res.ok) return {};
  const data = (await res.json()) as {
    statuses: Record<
      string,
      { proxyReady: boolean; proxyRev: number; audioReady?: boolean; audioRev?: number }
    >;
  };
  return data.statuses ?? {};
}

export async function updateServerRamProfile(profile: RamPerformanceProfile): Promise<void> {
  await fetch("/api/system/ram-profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile }),
  }).catch(() => undefined);
}

export async function fetchSfxCatalog(): Promise<SfxCatalogEntry[]> {
  const res = await fetch("/api/sfx/catalog");
  if (!res.ok) return [];
  const data = (await res.json()) as { sounds?: SfxCatalogEntry[] };
  return data.sounds ?? [];
}

export async function materializeSfxAsset(
  sfxId: string
): Promise<{ asset: MediaAsset; peaks: number[]; syncAtSec: number }> {
  const res = await fetch("/api/sfx/materialize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sfxId }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal menyiapkan SFX lokal.");
  }
  return (await res.json()) as { asset: MediaAsset; peaks: number[]; syncAtSec: number };
}

export async function installGoogleFont(fontId: string): Promise<CustomFontRecord> {
  const res = await fetch("/api/fonts/install-google", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fontId }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal mengunduh font Google OFL.");
  }
  const data = (await res.json()) as { font: CustomFontRecord };
  return data.font;
}

export async function fetchMediaBeats(
  assetId: string
): Promise<{ bpm: number | null; beatTicks: number[] }> {
  const res = await fetch(`/api/media/beats/${encodeURIComponent(assetId)}`);
  if (!res.ok) return { bpm: null, beatTicks: [] };
  return (await res.json()) as { bpm: number | null; beatTicks: number[] };
}

export async function bakeMotionBrollVideo(
  mjpegBlob: Blob,
  fps: number,
  title: string
): Promise<{ asset: MediaAsset; peaks: number[] }> {
  const res = await fetch("/api/motion-broll/bake", {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Fps": String(fps),
      "X-Title": encodeURIComponent(title),
    },
    body: mjpegBlob,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal membuat video Motion B-Roll.");
  }
  return (await res.json()) as { asset: MediaAsset; peaks: number[] };
}

export interface TranscriptionStatus {
  vadReady: boolean;
  whisperLocalAvailable: boolean;
  whisperBinaryPath: string | null;
  installedModels?: WhisperModelId[];
  systemFonts: string[];
  customFonts: CustomFontRecord[];
}

export async function fetchLocalAiStatus(): Promise<LocalAiStatus> {
  const res = await fetch("/api/ai/models");
  if (!res.ok) throw new Error("Gagal membaca status model AI lokal.");
  return (await res.json()) as LocalAiStatus;
}

export async function startLocalWhisperDownload(
  modelId: WhisperModelId
): Promise<{ started: boolean; reason?: string; status: LocalAiDownloadState }> {
  const res = await fetch("/api/ai/models/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ modelId }),
  });
  return (await res.json()) as {
    started: boolean;
    reason?: string;
    status: LocalAiDownloadState;
  };
}

export async function cancelLocalWhisperDownload(): Promise<void> {
  await fetch("/api/ai/models/cancel", { method: "POST" });
}

export async function deleteLocalWhisperModel(
  modelId: WhisperModelId
): Promise<{ deleted: boolean; reason?: string }> {
  const res = await fetch(`/api/ai/models/${encodeURIComponent(modelId)}`, {
    method: "DELETE",
  });
  return (await res.json()) as { deleted: boolean; reason?: string };
}

export async function fetchTranscriptionStatus(): Promise<TranscriptionStatus> {
  const res = await fetch("/api/transcription/status");
  if (!res.ok) throw new Error("Gagal membaca status transkripsi & font.");
  return (await res.json()) as TranscriptionStatus;
}

export async function analyzeAssetTranscript(params: {
  assetId: string;
  mode?: "whisper-local" | "vad-sample" | "vad-script" | "srt-import" | "lrc-import";
  modelId?: WhisperModelId;
  language?: "id" | "en" | "auto";
  scriptText?: string;
  srtText?: string;
  lrcText?: string;
  silenceThresholdDb?: number;
  minSilenceMs?: number;
}): Promise<AssetTranscript> {
  const res = await fetch("/api/transcription/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal menganalisis transkrip.");
  }
  const data = (await res.json()) as { transcript: AssetTranscript };
  return data.transcript;
}

export async function analyzeAssetTranscriptDetailed(params: {
  assetId: string;
  mode: "whisper-local";
  modelId: WhisperModelId;
  language: "id" | "en" | "auto";
}): Promise<{ transcript: AssetTranscript; inferenceMs?: number; modelId?: WhisperModelId }> {
  const res = await fetch("/api/transcription/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal menjalankan transkripsi Whisper lokal.");
  }
  return (await res.json()) as {
    transcript: AssetTranscript;
    inferenceMs?: number;
    modelId?: WhisperModelId;
  };
}

export async function fetchAvailableFonts(): Promise<{
  systemFonts: string[];
  customFonts: CustomFontRecord[];
}> {
  const res = await fetch("/api/fonts");
  if (!res.ok) throw new Error("Gagal memuat daftar font lokal.");
  return (await res.json()) as {
    systemFonts: string[];
    customFonts: CustomFontRecord[];
  };
}

export async function uploadLocalFont(file: File): Promise<CustomFontRecord> {
  const res = await fetch("/api/fonts/upload", {
    method: "POST",
    headers: {
      "X-File-Name": encodeURIComponent(file.name),
      "Content-Type": "application/octet-stream",
    },
    body: file,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal mengimpor font lokal.");
  }
  const data = (await res.json()) as { font: CustomFontRecord };
  return data.font;
}

export function getCustomFontFileUrl(fileName: string): string {
  return `/api/fonts/file/${encodeURIComponent(fileName)}`;
}

export async function exportTimelineHandoff(
  project: EditAhProject,
  format: "edl" | "fcpxml"
): Promise<{ fileName: string; mimeType: string; content: string }> {
  const res = await fetch("/api/timeline/export-handoff", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, format }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal mengekspor timeline ke software lain.");
  }
  return (await res.json()) as { fileName: string; mimeType: string; content: string };
}

export async function exportCaptionsFile(
  project: EditAhProject,
  format: "srt" | "ass"
): Promise<{ fileName: string; content: string }> {
  const res = await fetch("/api/captions/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, format }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal mengekspor subtitle.");
  }
  return (await res.json()) as { fileName: string; content: string };
}

export async function fetchAvailableLuts(): Promise<CustomLutRecord[]> {
  const res = await fetch("/api/luts");
  if (!res.ok) return [];
  const data = (await res.json()) as { luts: CustomLutRecord[] };
  return data.luts ?? [];
}

export async function uploadCubeLut(file: File): Promise<CustomLutRecord> {
  const res = await fetch("/api/luts/upload", {
    method: "POST",
    headers: {
      "X-File-Name": encodeURIComponent(file.name),
      "Content-Type": "application/octet-stream",
    },
    body: file,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal mengimpor file LUT .cube.");
  }
  const data = (await res.json()) as { lut: CustomLutRecord };
  return data.lut;
}

export async function fetchMediaStatus(): Promise<{
  assets: AssetMediaStatus[];
  missingCount: number;
}> {
  const res = await fetch("/api/media/status");
  if (!res.ok) throw new Error("Gagal memeriksa status file media.");
  return (await res.json()) as { assets: AssetMediaStatus[]; missingCount: number };
}

export async function relinkMediaFile(
  assetId: string,
  file: File
): Promise<{
  asset: MediaAsset;
  project: EditAhProject;
  peaks: number[];
  affectedClipCount: number;
  durationClamped: boolean;
  durationWarning?: string;
}> {
  const res = await fetch(`/api/media/relink/${encodeURIComponent(assetId)}`, {
    method: "POST",
    headers: {
      "X-File-Name": encodeURIComponent(file.name),
      "Content-Type": file.type || "application/octet-stream",
    },
    body: file,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Gagal melakukan relink media.");
  }
  return (await res.json()) as {
    asset: MediaAsset;
    project: EditAhProject;
    peaks: number[];
    affectedClipCount: number;
    durationClamped: boolean;
    durationWarning?: string;
  };
}

export async function importPortableProject(
  input: File | string
): Promise<{
  project: EditAhProject;
  manifest?: EditAhPackageManifest;
  missingAssetIds?: string[];
}> {
  const isFile = typeof input !== "string";
  const body = isFile ? await input.arrayBuffer() : input;
  const contentType =
    isFile && input.name.toLowerCase().endsWith(".editah")
      ? "application/octet-stream"
      : "application/json";

  const res = await fetch("/api/project/import", {
    method: "POST",
    headers: { "Content-Type": contentType },
    body,
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? "Gagal mengimpor file proyek .editah.");
  }
  return (await res.json()) as {
    project: EditAhProject;
    manifest?: EditAhPackageManifest;
    missingAssetIds?: string[];
  };
}

export async function captureFreezeFrame(
  assetId: string,
  timeSec: number,
  label?: string
): Promise<{ asset: MediaAsset }> {
  const res = await fetch("/api/media/freeze-frame", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assetId, timeSec, label }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? "Gagal menangkap freeze frame.");
  }
  return (await res.json()) as { asset: MediaAsset };
}
