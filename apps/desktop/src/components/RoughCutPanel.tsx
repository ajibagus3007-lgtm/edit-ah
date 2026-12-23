import { useEffect, useState } from "react";
import {
  findPrimaryRoughCutAssetId,
  LocalAiStatus,
  ROUGH_CUT_PACING_PRESETS,
  RoughCutPacingId,
  summarizeRoughCut,
  ticksToSeconds,
  WhisperModelId,
} from "@editah/core";
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  Scissors,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import {
  analyzeAssetTranscript,
  analyzeAssetTranscriptDetailed,
  cancelLocalWhisperDownload,
  deleteLocalWhisperModel,
  fetchLocalAiStatus,
  startLocalWhisperDownload,
} from "../api/engineClient";
import { useEditorStore } from "../store/useEditorStore";

function formatMb(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function RoughCutPanel() {
  const project = useEditorStore((s) => s.history.present);

  const storeAnalyzedTranscript = useEditorStore((s) => s.storeAnalyzedTranscript);
  const updateRoughCut = useEditorStore((s) => s.updateRoughCut);
  const runSmartStoryCut = useEditorStore((s) => s.runSmartStoryCut);
  const toggleWordCut = useEditorStore((s) => s.toggleWordCut);
  const editWordText = useEditorStore((s) => s.editWordText);
  const applyRoughCut = useEditorStore((s) => s.applyRoughCut);
  const setToast = useEditorStore((s) => s.setToast);

  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [scriptInput, setScriptInput] = useState("");
  const [aiStatus, setAiStatus] = useState<LocalAiStatus | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<WhisperModelId>("small-q5_1");
  const [language, setLanguage] = useState<"id" | "en" | "auto">("id");
  const [lastInferenceMs, setLastInferenceMs] = useState<number | null>(null);
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  const refreshAiStatus = async () => {
    try {
      const st = await fetchLocalAiStatus();
      setAiStatus(st);
      const installed = st.models.filter((m) => m.installed);
      if (installed.length > 0 && !installed.some((m) => m.id === selectedModelId)) {
        const preferred = installed.find((m) => m.recommended) ?? installed[0];
        setSelectedModelId(preferred.id);
      }
    } catch {
      // Ignore transient network errors
    }
  };

  useEffect(() => {
    void refreshAiStatus();
  }, []);

  useEffect(() => {
    if (!aiStatus?.download.active) return;
    const timer = setInterval(() => {
      void refreshAiStatus();
    }, 650);
    return () => clearInterval(timer);
  }, [aiStatus?.download.active]);

  const assetId = findPrimaryRoughCutAssetId(project);
  const asset = assetId ? project.assets[assetId] : null;
  const transcript = assetId ? project.transcripts[assetId] : null;

  const installedModels = aiStatus?.models.filter((m) => m.installed) ?? [];
  const whisperReady = Boolean(aiStatus?.runtimeInstalled && installedModels.length > 0);

  const handleAnalyze = async (mode: "vad-sample" | "vad-script" | "srt-import") => {
    if (!assetId) return;
    setBusy(true);
    setBusyLabel("Menganalisis VAD...");
    try {
      const result = await analyzeAssetTranscript({
        assetId,
        mode,
        scriptText: mode === "vad-script" ? scriptInput : undefined,
        srtText: mode === "srt-import" ? scriptInput : undefined,
        silenceThresholdDb: project.roughCut.silenceThresholdDb,
        minSilenceMs: project.roughCut.minSilenceMs,
      });
      storeAnalyzedTranscript(assetId, result);
      if (mode !== "vad-sample") setImportOpen(false);
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal menganalisis audio.",
      });
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  };

  const handleWhisperTranscribe = async () => {
    if (!assetId) return;
    if (!whisperReady) {
      setModelsOpen(true);
      setToast({
        kind: "info",
        text: "Unduh salah satu model Whisper lokal terlebih dahulu untuk transkripsi otomatis.",
      });
      return;
    }
    setBusy(true);
    setBusyLabel("Transkripsi AI lokal...");
    try {
      const res = await analyzeAssetTranscriptDetailed({
        assetId,
        mode: "whisper-local",
        modelId: selectedModelId,
        language,
      });
      setLastInferenceMs(res.inferenceMs ?? null);
      storeAnalyzedTranscript(assetId, res.transcript);
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal menjalankan Whisper lokal.",
      });
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  };

  const handleDownloadModel = async (modelId: WhisperModelId) => {
    const res = await startLocalWhisperDownload(modelId);
    if (!res.started) {
      setToast({ kind: "error", text: res.reason ?? "Gagal memulai unduhan model." });
    }
    await refreshAiStatus();
  };

  const handleCancelDownload = async () => {
    await cancelLocalWhisperDownload();
    await refreshAiStatus();
  };

  const handleDeleteModel = async (modelId: WhisperModelId) => {
    const res = await deleteLocalWhisperModel(modelId);
    if (res.deleted) {
      setToast({ kind: "info", text: "Model AI lokal dihapus dari disk." });
    } else {
      setToast({ kind: "error", text: res.reason ?? "Gagal menghapus model." });
    }
    await refreshAiStatus();
  };

  if (!asset || !assetId) {
    return (
      <div
        className="rounded-lg border border-dashed p-5 text-center space-y-1.5"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-app)" }}
      >
        <p className="text-xs font-semibold">Belum ada video talking head</p>
        <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
          Import video atau tekan Buat Sample Video (6d) di tab Media untuk menjalankan Auto Rough Cut.
        </p>
      </div>
    );
  }

  const summary = transcript
    ? summarizeRoughCut(transcript, project.roughCut, asset.durationTicks)
    : null;

  const speechSegments = transcript
    ? transcript.segments.filter((s) => s.kind === "speech")
    : [];

  return (
    <div className="space-y-3" data-testid="roughcut-panel">
      {/* Primary AI Transcription + VAD actions */}
      <div className="space-y-1.5">
        <button
          type="button"
          data-testid="whisper-transcribe-btn"
          disabled={busy}
          onClick={() => void handleWhisperTranscribe()}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
        >
          <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{busy ? busyLabel : "Transkrip AI Lokal (Whisper)"}</span>
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <select
            aria-label="Bahasa transkripsi"
            value={language}
            onChange={(e) => setLanguage(e.target.value as "id" | "en" | "auto")}
            className="h-7 rounded border px-1.5 text-[11px]"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="id">Indonesia (id)</option>
            <option value="en">English (en)</option>
            <option value="auto">Auto (ID/EN)</option>
          </select>
          <button
            type="button"
            data-testid="analyze-roughcut-btn"
            disabled={busy}
            onClick={() => void handleAnalyze("vad-sample")}
            className="flex h-7 items-center justify-center gap-1 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-60"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            <Wand2 className="h-3 w-3" aria-hidden="true" />
            <span>Analisis Cepat (VAD)</span>
          </button>
        </div>

        <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
          100% lokal tanpa upload cloud.{" "}
          {whisperReady
            ? `Whisper siap (${selectedModelId}${lastInferenceMs ? `, ${(lastInferenceMs / 1000).toFixed(1)}d` : ""}).`
            : "Unduh model Whisper di bawah untuk transkripsi suara asli."}
        </p>
      </div>

      {/* Local AI Model Manager (PRD AI-001) */}
      <div
        className="rounded-lg border overflow-hidden"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <button
          type="button"
          data-testid="toggle-whisper-models-btn"
          onClick={() => setModelsOpen((v) => !v)}
          className="flex h-9 w-full items-center justify-between px-2.5 text-xs font-semibold"
        >
          <span className="flex items-center gap-1">
            {modelsOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            Model AI Lokal (whisper.cpp)
          </span>
          <span className="font-mono text-[10px]" style={{ color: whisperReady ? "var(--success)" : "var(--text-muted)" }}>
            {installedModels.length}/3 terpasang
          </span>
        </button>

        {modelsOpen && (
          <div className="space-y-2 border-t p-2.5" style={{ borderColor: "var(--border)" }}>
            {aiStatus && (
              <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                Runtime {aiStatus.runtimeVersion}:{" "}
                {aiStatus.runtimeInstalled ? "Terpasang" : "Otomatis diunduh (9 MB)"} | Sisa disk:{" "}
                {formatMb(aiStatus.diskFreeBytes)}
              </p>
            )}

            {aiStatus?.download.active && (
              <div className="rounded border p-2 space-y-1.5" style={{ borderColor: "var(--accent)", backgroundColor: "var(--bg-app)" }}>
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold truncate pr-2">{aiStatus.download.message}</span>
                  <button
                    type="button"
                    onClick={() => void handleCancelDownload()}
                    className="shrink-0 rounded p-0.5 hover:bg-[var(--bg-hover)]"
                    title="Batalkan unduhan"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--border)" }}>
                  <div
                    className="h-full transition-all"
                    style={{ width: `${aiStatus.download.percent}%`, backgroundColor: "var(--accent)" }}
                  />
                </div>
                <p className="font-mono text-[9px]" style={{ color: "var(--text-muted)" }}>
                  {aiStatus.download.percent}% ({formatMb(aiStatus.download.downloadedBytes)} / {formatMb(aiStatus.download.totalBytes)})
                </p>
              </div>
            )}

            {aiStatus?.download.stage === "error" && (
              <p className="text-[10px]" style={{ color: "var(--danger)" }}>
                {aiStatus.download.error}
              </p>
            )}

            <div className="space-y-1.5">
              {(aiStatus?.models ?? []).map((m) => {
                const isSelected = selectedModelId === m.id && m.installed;
                return (
                  <div
                    key={m.id}
                    className="rounded border p-2 space-y-1"
                    style={{
                      borderColor: isSelected ? "var(--accent)" : "var(--border)",
                      backgroundColor: isSelected ? "var(--accent-soft)" : "var(--bg-app)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold">
                        {m.name} {m.recommended ? "(Rekomendasi)" : ""}
                      </span>
                      <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                        {formatMb(m.sizeBytes)}
                      </span>
                    </div>
                    <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
                      {m.description}
                    </p>
                    <div className="flex items-center gap-1.5 pt-0.5">
                      {m.installed ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedModelId(m.id)}
                            className="h-6 flex-1 rounded border text-[10px] font-semibold"
                            style={{
                              borderColor: isSelected ? "var(--accent)" : "var(--border)",
                              color: isSelected ? "var(--accent)" : "var(--text-primary)",
                            }}
                          >
                            {isSelected ? "Dipilih" : "Gunakan"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteModel(m.id)}
                            className="flex h-6 w-7 items-center justify-center rounded border hover:bg-[var(--bg-hover)]"
                            style={{ borderColor: "var(--border)", color: "var(--danger)" }}
                            title="Hapus model"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(aiStatus?.download.active)}
                          onClick={() => void handleDownloadModel(m.id)}
                          className="flex h-6 w-full items-center justify-center gap-1 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-50"
                          style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                        >
                          <Download className="h-3 w-3" />
                          <span>Unduh + Cek SHA-256</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Pacing Presets */}
      <div
        className="rounded-lg border p-2.5 space-y-1.5"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <p className="text-xs font-semibold">Profil Pacing</p>
        <div className="grid grid-cols-1 gap-1.5">
          {(["reels-rapid", "youtube-crisp", "podcast-warm"] as Array<Exclude<RoughCutPacingId, "custom">>).map(
            (pid) => {
              const preset = ROUGH_CUT_PACING_PRESETS[pid];
              const active = project.roughCut.pacing === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  data-testid={`pacing-${pid}`}
                  onClick={() => updateRoughCut({ pacing: pid }, assetId)}
                  className="flex flex-col items-start rounded-md border px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: active ? "var(--accent)" : "var(--border)",
                    backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                  }}
                >
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                  >
                    {preset.name}
                  </span>
                  <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                    {preset.description}
                  </span>
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* Compact rule toggles */}
      <div
        className="rounded-lg border p-2.5 space-y-2 text-[11px]"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <label className="flex items-center justify-between gap-2 font-medium">
          <span>Hapus Filler (eee / umm / anu)</span>
          <input
            type="checkbox"
            checked={project.roughCut.removeFillers}
            onChange={(e) => updateRoughCut({ removeFillers: e.target.checked }, assetId)}
            className="h-3.5 w-3.5 accent-[var(--accent)]"
          />
        </label>
        <label className="flex items-center justify-between gap-2 font-medium">
          <span>Hapus Retake / Ulang Kalimat</span>
          <input
            type="checkbox"
            checked={project.roughCut.removeRetakes}
            onChange={(e) => updateRoughCut({ removeRetakes: e.target.checked }, assetId)}
            className="h-3.5 w-3.5 accent-[var(--accent)]"
          />
        </label>
        <label className="flex items-center justify-between gap-2 font-medium">
          <span>Auto Punch-In ({Math.round(project.roughCut.punchInScale * 100)}%)</span>
          <input
            type="checkbox"
            checked={project.roughCut.autoPunchIn}
            onChange={(e) => updateRoughCut({ autoPunchIn: e.target.checked })}
            className="h-3.5 w-3.5 accent-[var(--accent)]"
          />
        </label>
      </div>

      {/* Summary & Apply */}
      {summary && (
        <div
          className="rounded-lg border p-2.5 space-y-2"
          style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold">Estimasi Hemat</span>
            <span
              className="font-mono font-bold tabular-nums"
              style={{ color: "var(--success)" }}
            >
              {ticksToSeconds(summary.savedDurationTicks).toFixed(1)}d ({summary.savedPercent}%)
            </span>
          </div>
          <div
            className="grid grid-cols-3 gap-1 text-center font-mono text-[10px] tabular-nums"
            style={{ color: "var(--text-secondary)" }}
          >
            <div className="rounded p-1" style={{ backgroundColor: "var(--bg-app)" }}>
              Jeda {summary.silenceCutCount}
            </div>
            <div className="rounded p-1" style={{ backgroundColor: "var(--bg-app)" }}>
              Filler {summary.fillerCutCount}
            </div>
            <div className="rounded p-1" style={{ backgroundColor: "var(--bg-app)" }}>
              Retake {summary.retakeCutCount}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="smart-story-cut-btn"
              onClick={() => runSmartStoryCut(assetId)}
              className="flex h-8 items-center justify-center gap-1 rounded-md border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
              style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>Story Arc</span>
            </button>
            <button
              type="button"
              data-testid="apply-roughcut-btn"
              onClick={() => applyRoughCut(assetId)}
              className="flex h-8 items-center justify-center gap-1 rounded-md text-[11px] font-bold hover:opacity-90"
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
            >
              <Scissors className="h-3 w-3" aria-hidden="true" />
              <span>Terapkan</span>
            </button>
          </div>
        </div>
      )}

      {/* Interactive Transcript Editor */}
      {transcript && (
        <div
          data-testid="transcript-editor"
          className="rounded-lg border p-2.5 space-y-2"
          style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Editor Transkrip</span>
            <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
              Klik: cut | 2x klik: edit
            </span>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {speechSegments.map((seg) => {
              const segWords = transcript.words.filter((w) => w.segmentId === seg.id);
              if (segWords.length === 0) return null;
              return (
                <div
                  key={seg.id}
                  className="rounded border p-2 space-y-1.5"
                  style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span style={{ color: "var(--text-muted)" }}>
                      {ticksToSeconds(seg.startTicks).toFixed(1)}d
                    </span>
                    {seg.section && (
                      <span
                        className="rounded px-1.5 py-0.5 font-sans font-bold uppercase"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        {seg.section}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {segWords.map((w) => {
                      if (editingWordId === w.id) {
                        return (
                          <input
                            key={w.id}
                            autoFocus
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            onBlur={() => {
                              if (editingText.trim()) editWordText(assetId, w.id, editingText);
                              setEditingWordId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                if (editingText.trim()) editWordText(assetId, w.id, editingText);
                                setEditingWordId(null);
                              } else if (e.key === "Escape") {
                                setEditingWordId(null);
                              }
                            }}
                            className="h-5 w-20 rounded border px-1 text-[11px]"
                            style={{
                              backgroundColor: "var(--bg-elevated)",
                              borderColor: "var(--accent)",
                              color: "var(--text-primary)",
                            }}
                          />
                        );
                      }
                      const isKeep = w.status === "keep";
                      const bg = isKeep
                        ? w.manuallyEdited
                          ? "var(--accent-soft)"
                          : "transparent"
                        : w.status === "cut-retake"
                          ? "var(--warning-soft)"
                          : w.status === "cut-story"
                            ? "var(--accent-soft)"
                            : w.status === "cut-manual"
                              ? "var(--danger-soft)"
                              : "var(--bg-elevated)";
                      const color = isKeep
                        ? "var(--text-primary)"
                        : w.status === "cut-retake"
                          ? "var(--warning)"
                          : w.status === "cut-story"
                            ? "var(--accent)"
                            : w.status === "cut-manual"
                              ? "var(--danger)"
                              : "var(--text-muted)";
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => toggleWordCut(assetId, w.id)}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            setEditingWordId(w.id);
                            setEditingText(w.text);
                          }}
                          title={
                            w.manuallyEdited
                              ? "Diedit manual (dipertahankan saat transkrip ulang)"
                              : w.reason ?? "Klik: potong/pulihkan | 2x klik: edit teks"
                          }
                          className={`rounded px-1 py-0.5 text-[11px] font-medium transition-colors ${isKeep ? "hover:bg-[var(--bg-hover)]" : "line-through"}`}
                          style={{ backgroundColor: bg, color }}
                        >
                          {w.text}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Script / SRT Importer */}
      <div
        className="rounded-lg border overflow-hidden"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <button
          type="button"
          onClick={() => setImportOpen((v) => !v)}
          className="flex h-9 w-full items-center justify-between px-2.5 text-xs font-semibold"
        >
          <span className="flex items-center gap-1">
            {importOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            Import Script / .SRT
          </span>
        </button>
        {importOpen && (
          <div className="space-y-2 border-t p-2.5" style={{ borderColor: "var(--border)" }}>
            <textarea
              rows={4}
              value={scriptInput}
              onChange={(e) => setScriptInput(e.target.value)}
              placeholder="Tempel teks naskah (1 baris per segmen) atau isi file .SRT..."
              className="w-full rounded border p-2 text-[11px]"
              style={{
                backgroundColor: "var(--bg-app)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={busy || !scriptInput.trim()}
                onClick={() => void handleAnalyze("vad-script")}
                className="h-8 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
              >
                Selaraskan VAD
              </button>
              <button
                type="button"
                disabled={busy || !scriptInput.trim()}
                onClick={() => void handleAnalyze("srt-import")}
                className="h-8 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
              >
                Pakai .SRT
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
