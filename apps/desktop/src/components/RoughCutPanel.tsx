import { useState } from "react";
import {
  findPrimaryRoughCutAssetId,
  ROUGH_CUT_PACING_PRESETS,
  RoughCutPacingId,
  summarizeRoughCut,
  ticksToSeconds,
} from "@editah/core";
import { ChevronDown, ChevronRight, Scissors, Sparkles, Wand2 } from "lucide-react";
import { analyzeAssetTranscript } from "../api/engineClient";
import { useEditorStore } from "../store/useEditorStore";

export function RoughCutPanel() {
  const project = useEditorStore((s) => s.history.present);
  const whisperLocalAvailable = useEditorStore((s) => s.whisperLocalAvailable);

  const storeAnalyzedTranscript = useEditorStore((s) => s.storeAnalyzedTranscript);
  const updateRoughCut = useEditorStore((s) => s.updateRoughCut);
  const runSmartStoryCut = useEditorStore((s) => s.runSmartStoryCut);
  const toggleWordCut = useEditorStore((s) => s.toggleWordCut);
  const applyRoughCut = useEditorStore((s) => s.applyRoughCut);
  const setToast = useEditorStore((s) => s.setToast);

  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [scriptInput, setScriptInput] = useState("");

  const assetId = findPrimaryRoughCutAssetId(project);
  const asset = assetId ? project.assets[assetId] : null;
  const transcript = assetId ? project.transcripts[assetId] : null;

  const handleAnalyze = async (mode: "vad-sample" | "vad-script" | "srt-import") => {
    if (!assetId) return;
    setBusy(true);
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
    }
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
      {/* Primary VAD analyze action */}
      <div className="space-y-1.5">
        <button
          type="button"
          data-testid="analyze-roughcut-btn"
          disabled={busy}
          onClick={() => void handleAnalyze("vad-sample")}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-xs font-bold transition-opacity hover:opacity-90"
          style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
        >
          <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{busy ? "Menganalisis..." : "Analisis & Transkrip (VAD)"}</span>
        </button>
        <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
          100% lokal (FFmpeg silencedetect). Whisper CLI:{" "}
          {whisperLocalAvailable ? "Terdeteksi" : "Opsional (belum terpasang)"}.
        </p>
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
              Klik kata untuk potong / pulihkan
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
                      const isKeep = w.status === "keep";
                      const bg = isKeep
                        ? "transparent"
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
                          title={w.reason ?? "Klik untuk toggle Keep / Cut"}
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
