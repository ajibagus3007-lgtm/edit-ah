import { useEffect, useState } from "react";
import {
  computeTimelineDurationTicks,
  ExportFormat,
  ExportProgress,
  ExportResolution,
  FpsOption,
  ticksToSeconds,
} from "@editah/core";
import { CheckCircle2, Download, X } from "lucide-react";
import { cancelExportJob, fetchExportStatus, startExportJob } from "../api/engineClient";
import { useEditorStore } from "../store/useEditorStore";
import { BrandWatermark } from "./BrandWatermark";

export function ExportModal() {
  const open = useEditorStore((s) => s.exportModalOpen);
  const project = useEditorStore((s) => s.history.present);
  const hardware = useEditorStore((s) => s.hardware);
  const disk = useEditorStore((s) => s.disk);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);

  const [format, setFormat] = useState<ExportFormat>("mp4");
  const [resolution, setResolution] = useState<ExportResolution>("1080p");
  const [fps, setFps] = useState<FpsOption>(project.settings.fps);
  const [job, setJob] = useState<ExportProgress | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExportModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setExportModalOpen]);

  useEffect(() => {
    if (!job || job.status === "done" || job.status === "error" || job.status === "cancelled") {
      return;
    }
    const timer = setInterval(() => {
      void fetchExportStatus(job.jobId)
        .then((next) => setJob(next))
        .catch(() => undefined);
    }, 350);
    return () => clearInterval(timer);
  }, [job]);

  const handleCancel = async () => {
    if (!job) return;
    try {
      const updated = await cancelExportJob(job.jobId);
      setJob(updated);
    } catch {
      // Ignore cancel race
    }
  };

  if (!open) return null;

  const totalSec = ticksToSeconds(computeTimelineDurationTicks(project));
  const freeGb = disk ? (disk.driveFreeBytes / (1024 ** 3)).toFixed(2) : null;
  const mainClips = project.tracks.find((t) => t.role === "main")?.clips ?? [];
  const activeTransCount = mainClips.filter((c) => c.transitionIn && c.transitionIn.type !== "none").length;
  const activeFxCount = mainClips.filter(
    (c) =>
      (c.videoFx && c.videoFx.presetId !== "none") ||
      (c.colorGrade && c.colorGrade.lookId !== "natural") ||
      (c.motion && c.motion.presetId !== "none")
  ).length;

  const handleStart = async () => {
    setStarting(true);
    setJob(null);
    try {
      const jobId = await startExportJob(project, {
        resolution,
        fps,
        format,
        preferredEncoder: hardware?.bestEncoder,
      });
      setJob({
        jobId,
        status: "queued",
        progress: 2,
        message: "Export masuk antrean...",
      });
    } catch (err) {
      setJob({
        jobId: "err",
        status: "error",
        progress: 0,
        message: "Export gagal dimulai.",
        error: err instanceof Error ? err.message : "Terjadi kesalahan.",
      });
    } finally {
      setStarting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => setExportModalOpen(false)}
    >
      <div
        className="relative w-full max-w-md rounded-[10px] border p-5 pb-7 space-y-4"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: "var(--border)",
          color: "var(--text-primary)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="export-modal-title" className="text-base font-bold">
            {format === "mp3"
              ? "Export Audio MP3"
              : format === "webm"
                ? "Export Video WebM"
                : "Export Video MP4"}
          </h2>
          <button
            type="button"
            onClick={() => setExportModalOpen(false)}
            aria-label="Tutup dialog export"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <label htmlFor="export-format" className="block text-xs font-semibold">
              Format
            </label>
            <select
              id="export-format"
              data-testid="export-format-select"
              value={format}
              onChange={(e) => setFormat(e.target.value as ExportFormat)}
              className="h-9 w-full rounded-md border px-2 text-xs font-medium"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            >
              <option value="mp4">MP4 (H.264)</option>
              <option value="webm">WebM (VP9)</option>
              <option value="mp3">MP3 (Audio)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="export-res" className="block text-xs font-semibold">
              Resolusi
            </label>
            <select
              id="export-res"
              data-testid="export-res-select"
              disabled={format === "mp3"}
              value={resolution}
              onChange={(e) => setResolution(e.target.value as ExportResolution)}
              className="h-9 w-full rounded-md border px-2 text-xs font-medium"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            >
              <option value="720p">720p HD</option>
              <option value="1080p">1080p FHD</option>
              <option value="1440p">1440p 2K</option>
              <option value="4k">4K (2160p)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="export-fps" className="block text-xs font-semibold">
              Frame Rate
            </label>
            <select
              id="export-fps"
              disabled={format === "mp3"}
              value={fps}
              onChange={(e) => setFps(Number(e.target.value) as FpsOption)}
              className="h-9 w-full rounded-md border px-2 text-xs font-medium"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            >
              <option value={24}>24 fps</option>
              <option value={30}>30 fps</option>
              <option value={60}>60 fps</option>
            </select>
          </div>
        </div>

        <div
          className="rounded-lg border p-3 text-xs space-y-1"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border)",
            color: "var(--text-secondary)",
          }}
        >
          <p>
            Encoder:{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {format === "mp3"
                ? "libmp3lame (MP3 192 kbps)"
                : format === "webm"
                  ? "libvpx-vp9 + Opus (WebM)"
                  : (hardware?.bestEncoderLabel ?? "CPU x264")}
            </strong>
          </p>
          <p className="tabular-nums">
            Durasi timeline:{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {totalSec.toFixed(2)} detik
            </strong>
            {freeGb ? ` | Sisa disk: ${freeGb} GB` : ""}
          </p>
          <p>
            Audio: {format === "mp3" ? "MP3" : format === "webm" ? "Opus" : "AAC"} 48 kHz | Target{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {project.settings.targetLoudnessLufs} LUFS
            </strong>{" "}
            (-1.0 dBTP) | Auto-Duck:{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {project.settings.autoDucking.enabled ? "Aktif" : "Nonaktif"}
            </strong>
          </p>
          <p>
            Auto Captions:{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {project.captions.enabled
                ? `Aktif (${project.captions.fontFamily}, burn-in ASS)`
                : "Nonaktif"}
            </strong>
          </p>
          <p className="tabular-nums">
            Transisi:{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {activeTransCount} scene
            </strong>{" "}
            | Klip Efek/Warna:{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {activeFxCount}
            </strong>
          </p>
        </div>

        {job &&
          (job.status === "queued" ||
            job.status === "preparing" ||
            job.status === "encoding" ||
            job.status === "verifying") && (
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-medium">
                <span>{job.message}</span>
                <span className="font-mono tabular-nums">{job.progress}%</span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: "var(--bg-app)" }}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(4, job.progress)}%`,
                    backgroundColor: "var(--accent)",
                  }}
                />
              </div>
              <button
                type="button"
                data-testid="cancel-export-btn"
                onClick={() => void handleCancel()}
                className="flex h-8 w-full items-center justify-center rounded-md border text-xs font-semibold hover:bg-[var(--bg-hover)]"
                style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
              >
                Batalkan Export
              </button>
            </div>
          )}

        {job?.status === "cancelled" && (
          <div
            className="rounded-lg border p-3 text-xs"
            style={{
              backgroundColor: "var(--warning-soft)",
              borderColor: "var(--warning)",
              color: "var(--text-primary)",
            }}
          >
            Export dibatalkan. File sementara sudah dibersihkan otomatis.
          </div>
        )}

        {job?.status === "error" && (
          <div
            className="rounded-lg border p-3 text-xs"
            style={{
              backgroundColor: "var(--danger-soft)",
              borderColor: "var(--danger)",
              color: "var(--danger)",
            }}
          >
            {job.error ?? job.message}
          </div>
        )}

        {job?.status === "done" && job.result && (
          <div
            data-testid="export-verified-card"
            className="rounded-lg border p-3.5 space-y-2"
            style={{
              backgroundColor: "var(--success-soft)",
              borderColor: "var(--success)",
            }}
          >
            <div
              className="flex items-center gap-1.5 text-xs font-bold"
              style={{ color: "var(--success)" }}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Export Terverifikasi (ffprobe)</span>
            </div>
            <div className="grid grid-cols-2 gap-1 text-[11px] font-mono tabular-nums">
              <span>Encoder: {job.result.encoderUsed}</span>
              <span>Ukuran: {(job.result.sizeBytes / (1024 * 1024)).toFixed(2)} MB</span>
              <span>
                {job.result.videoCodec === "none"
                  ? "Video: Audio saja (MP3)"
                  : `Video: ${job.result.width}x${job.result.height} (${job.result.videoCodec})`}
              </span>
              <span>Audio: {job.result.audioCodec ?? "none"}</span>
              <span>
                Durasi: {job.result.durationSec}s (delta {job.result.durationDeltaSec}s)
              </span>
              <span>
                Kecepatan: {job.result.realtimeFactor}x ({(job.result.exportDurationMs / 1000).toFixed(2)}s)
              </span>
              {job.result.integratedLufs !== null &&
                job.result.integratedLufs !== undefined && (
                  <span>
                    Loudness: {job.result.integratedLufs.toFixed(1)} LUFS
                  </span>
                )}
              {job.result.truePeakDbtp !== null &&
                job.result.truePeakDbtp !== undefined && (
                  <span>
                    True Peak: {job.result.truePeakDbtp.toFixed(1)} dBTP
                  </span>
                )}
              {typeof job.result.captionsBurnedCount === "number" &&
                job.result.captionsBurnedCount > 0 && (
                  <span>
                    Captions: {job.result.captionsBurnedCount} beat (ASS)
                  </span>
                )}
              {typeof job.result.transitionsAppliedCount === "number" &&
                job.result.transitionsAppliedCount > 0 && (
                  <span>
                    Transisi: {job.result.transitionsAppliedCount} (xfade)
                  </span>
                )}
              {typeof job.result.fxClipsCount === "number" &&
                job.result.fxClipsCount > 0 && (
                  <span>
                    Efek/Warna: {job.result.fxClipsCount} klip
                  </span>
                )}
            </div>
            <a
              href={`/api/export/${job.jobId}/download`}
              className="mt-1 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-xs font-bold"
              style={{
                backgroundColor: "var(--success)",
                color: "#FFFFFF",
              }}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Unduh {job.result.fileName}</span>
            </a>
          </div>
        )}

        <button
          type="button"
          data-testid="start-export-btn"
          disabled={
            starting ||
            totalSec <= 0.1 ||
            job?.status === "queued" ||
            job?.status === "preparing" ||
            job?.status === "encoding" ||
            job?.status === "verifying"
          }
          onClick={() => void handleStart()}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-md text-xs font-bold transition-opacity hover:opacity-90"
          style={{
            backgroundColor: "var(--accent)",
            color: "var(--accent-ink)",
          }}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>
            {starting
              ? "Menyiapkan..."
              : `Mulai Export ${format.toUpperCase()}`}
          </span>
        </button>
        <BrandWatermark />
      </div>
    </div>
  );
}
