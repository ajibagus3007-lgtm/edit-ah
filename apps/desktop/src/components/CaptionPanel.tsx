import React, { useRef, useState } from "react";
import {
  buildActiveCaptionBeats,
  CAPTION_STYLE_LIST,
  CaptionCategory,
  CaptionPosition,
  FREE_GOOGLE_FONT_CATALOG,
  secondsToTicks,
  ticksToSeconds,
} from "@editah/core";
import { Download, Plus, Trash2, Type, Upload } from "lucide-react";
import {
  exportCaptionsFile,
  getCustomFontFileUrl,
  installGoogleFont,
  uploadLocalFont,
} from "../api/engineClient";
import { useEditorStore } from "../store/useEditorStore";

export function CaptionPanel() {
  const project = useEditorStore((s) => s.history.present);
  const systemFonts = useEditorStore((s) => s.systemFonts);

  const updateCaptions = useEditorStore((s) => s.updateCaptions);
  const addCustomFont = useEditorStore((s) => s.addCustomFont);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);
  const addOverlay = useEditorStore((s) => s.addOverlay);
  const updateOverlay = useEditorStore((s) => s.updateOverlay);
  const removeOverlay = useEditorStore((s) => s.removeOverlay);
  const setToast = useEditorStore((s) => s.setToast);

  const fontInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [installingFontId, setInstallingFontId] = useState<string | null>(null);
  const [capCategory, setCapCategory] = useState<"all" | CaptionCategory>("all");
  const [capQuery, setCapQuery] = useState("");

  const beats = buildActiveCaptionBeats(project);
  const cap = project.captions;
  const overlays = project.overlays ?? [];

  const filteredStyles = CAPTION_STYLE_LIST.filter((p) => {
    if (capCategory !== "all" && p.category !== capCategory) return false;
    if (capQuery.trim()) {
      const q = capQuery.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    }
    return true;
  });

  const handleInstallGoogleFont = async (fontId: string) => {
    setInstallingFontId(fontId);
    try {
      const font = await installGoogleFont(fontId);
      if (typeof FontFace !== "undefined") {
        const ff = new FontFace(font.familyName, `url(${getCustomFontFileUrl(font.fileName)})`);
        await ff.load();
        document.fonts.add(ff);
      }
      addCustomFont(font);
      setToast({ kind: "success", text: `Font gratis "${font.familyName}" terpasang & aktif.` });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal memasang font Google.",
      });
    } finally {
      setInstallingFontId(null);
    }
  };

  const handleUploadFont = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const font = await uploadLocalFont(file);
      // Register FontFace live in browser for immediate preview parity
      if (typeof FontFace !== "undefined") {
        const ff = new FontFace(font.familyName, `url(${getCustomFontFileUrl(font.fileName)})`);
        await ff.load();
        document.fonts.add(ff);
      }
      addCustomFont(font);
      setToast({ kind: "success", text: `Font lokal "${font.familyName}" siap dipakai.` });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal mengimpor font.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSubtitle = async (format: "srt" | "ass") => {
    try {
      const out = await exportCaptionsFile(project, format);
      const blob = new Blob([out.content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = out.fileName;
      a.click();
      URL.revokeObjectURL(url);
      setToast({ kind: "success", text: `File ${out.fileName} diunduh.` });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal mengekspor subtitle.",
      });
    }
  };

  return (
    <div className="space-y-3" data-testid="caption-panel">
      {/* Master Enable Toggle */}
      <div
        className="rounded-lg border p-2.5 space-y-1.5"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <label className="flex items-center justify-between gap-2 text-xs font-bold">
          <span className="flex items-center gap-1.5">
            <Type className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} aria-hidden="true" />
            Auto Captions Per-Kata
          </span>
          <input
            type="checkbox"
            data-testid="captions-enable-toggle"
            checked={cap.enabled}
            onChange={(e) => updateCaptions({ enabled: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>
        <p className="text-[10px] font-mono tabular-nums" style={{ color: "var(--text-muted)" }}>
          {beats.length} beat aktif mengikuti timeline (sinkron dengan Rough Cut).
        </p>
        {beats.length === 0 && (
          <p className="text-[10px] leading-snug" style={{ color: "var(--warning)" }}>
            Jalankan Analisis & Transkrip di tab Cut terlebih dahulu untuk memunculkan caption kata per kata.
          </p>
        )}
      </div>

      {/* 30 Viral Caption Style Presets with Search & Category Filter */}
      <div
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold">Template Caption Kekinian</p>
          <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
            {CAPTION_STYLE_LIST.length} style
          </span>
        </div>

        <input
          type="search"
          value={capQuery}
          onChange={(e) => setCapQuery(e.target.value)}
          placeholder="Cari Hormozi, Karaoke, Neon..."
          className="h-7 w-full rounded-md border px-2 text-[11px]"
          style={{
            backgroundColor: "var(--bg-app)",
            borderColor: "var(--border)",
            color: "var(--text-primary)",
          }}
        />

        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: "all", label: `Semua (${CAPTION_STYLE_LIST.length})` },
              { id: "viral", label: "Viral" },
              { id: "box", label: "Box" },
              { id: "minimal", label: "Minimal" },
              { id: "neon", label: "Neon" },
              { id: "retro", label: "Retro" },
              { id: "karaoke", label: "Karaoke" },
            ] as const
          ).map((cat) => {
            const active = capCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCapCategory(cat.id)}
                className="rounded-full border px-2 py-0.5 text-[9px] font-semibold"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  backgroundColor: active ? "var(--accent-soft)" : "transparent",
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
          {filteredStyles.map((preset) => {
            const active = cap.styleId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`caption-style-${preset.id}`}
                onClick={() => updateCaptions({ styleId: preset.id })}
                className="flex flex-col gap-1 rounded-md border p-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                }}
              >
                <div
                  className="flex h-7 w-full items-center justify-center rounded px-1 text-[10px] font-extrabold leading-none"
                  style={{
                    backgroundColor:
                      preset.boxMode === "box" ? preset.bgColor : "#111318",
                    letterSpacing: preset.letterSpacing ? `${preset.letterSpacing * 0.3}px` : undefined,
                    fontStyle: preset.italic ? "italic" : "normal",
                    textTransform: preset.uppercase ? "uppercase" : "none",
                  }}
                >
                  <span style={{ color: preset.primaryColor }}>Kata</span>
                  <span className="ml-1" style={{ color: preset.activeColor }}>
                    Pop
                  </span>
                </div>
                <span
                  className="truncate text-[10px] font-semibold leading-tight"
                  style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                >
                  {preset.name}
                </span>
                <span className="text-[9px] capitalize" style={{ color: "var(--text-muted)" }}>
                  {preset.animation} | {preset.wordsPerBeat} kata
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Typography & Safe Zone */}
      <div
        className="rounded-lg border p-2.5 space-y-2.5 text-[11px]"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="space-y-1">
          <label htmlFor="caption-font-select" className="block font-semibold">
            Font Lokal
          </label>
          <select
            id="caption-font-select"
            value={cap.fontFamily}
            onChange={(e) => {
              const fam = e.target.value;
              const custom = project.customFonts.find((f) => f.familyName === fam);
              updateCaptions({
                fontFamily: fam,
                customFontFile: custom?.fileName,
              });
            }}
            className="h-8 w-full rounded-md border px-2 text-xs"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            {project.customFonts.length > 0 && (
              <optgroup label="Font Import Lokal">
                {project.customFonts.map((f) => (
                  <option key={f.id} value={f.familyName}>
                    {f.familyName}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Font Sistem Laptop">
              {systemFonts.map((fam) => (
                <option key={fam} value={fam}>
                  {fam}
                </option>
              ))}
            </optgroup>
          </select>

          <input
            ref={fontInputRef}
            type="file"
            accept=".ttf,.otf,.woff2"
            onChange={(e) => void handleUploadFont(e)}
            className="hidden"
          />
          <button
            type="button"
            data-testid="import-font-btn"
            disabled={busy}
            onClick={() => fontInputRef.current?.click()}
            className="flex h-8 w-full items-center justify-center gap-1.5 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            <Upload className="h-3 w-3" aria-hidden="true" />
            <span>{busy ? "Mengimpor..." : "Import Font (.ttf/.otf/.woff2)"}</span>
          </button>

          <div className="pt-1 space-y-1">
            <p className="text-[10px] font-semibold" style={{ color: "var(--text-secondary)" }}>
              1-Klik Font Viral (Gratis OFL):
            </p>
            <div className="grid grid-cols-2 gap-1">
              {FREE_GOOGLE_FONT_CATALOG.map((gf) => {
                const installed = project.customFonts.some((f) => f.fileName === gf.fileName);
                const loading = installingFontId === gf.id;
                return (
                  <button
                    key={gf.id}
                    type="button"
                    data-testid={`install-font-${gf.id}`}
                    disabled={loading}
                    onClick={() => void handleInstallGoogleFont(gf.id)}
                    className="flex h-7 items-center justify-between rounded border px-1.5 text-[10px] font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    style={{
                      borderColor: installed ? "var(--success)" : "var(--border)",
                      backgroundColor: installed ? "var(--success-soft)" : "var(--bg-app)",
                      color: installed ? "var(--success)" : "var(--text-primary)",
                    }}
                  >
                    <span className="truncate">{loading ? "Unduh..." : gf.familyName}</span>
                    {installed && <span className="ml-1 shrink-0 text-[9px]">OK</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="flex justify-between font-mono tabular-nums">
            <span style={{ color: "var(--text-muted)" }}>Kata per Beat</span>
            <span>{cap.wordsPerBeat} kata</span>
          </div>
          <input
            type="range"
            min={1}
            max={4}
            step={1}
            value={cap.wordsPerBeat}
            onChange={(e) => updateCaptions({ wordsPerBeat: Number(e.target.value) })}
            className="w-full accent-[var(--accent)]"
          />
        </div>

        <div className="space-y-0.5">
          <div className="flex justify-between font-mono tabular-nums">
            <span style={{ color: "var(--text-muted)" }}>Ukuran Font</span>
            <span>{cap.fontSizePx} px</span>
          </div>
          <input
            type="range"
            min={28}
            max={72}
            step={2}
            value={cap.fontSizePx}
            onChange={(e) => updateCaptions({ fontSizePx: Number(e.target.value) })}
            className="w-full accent-[var(--accent)]"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="caption-position-select" className="block font-semibold">
            Posisi Layar
          </label>
          <select
            id="caption-position-select"
            value={cap.position}
            onChange={(e) => updateCaptions({ position: e.target.value as CaptionPosition })}
            className="h-8 w-full rounded-md border px-2 text-xs"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="bottom-safe">Bawah (Safe Zone 9:16)</option>
            <option value="center">Tengah Layar</option>
            <option value="top-safe">Atas (Safe Zone)</option>
          </select>
        </div>

        <label className="flex items-center justify-between font-medium">
          <span>HURUF KAPITAL</span>
          <input
            type="checkbox"
            checked={cap.uppercase}
            onChange={(e) => updateCaptions({ uppercase: e.target.checked })}
            className="h-3.5 w-3.5 accent-[var(--accent)]"
          />
        </label>
      </div>

      {/* Export SRT / ASS */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          data-testid="export-srt-btn"
          disabled={beats.length === 0}
          onClick={() => void handleDownloadSubtitle("srt")}
          className="flex h-8 items-center justify-center gap-1 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
          style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
        >
          <Download className="h-3 w-3" aria-hidden="true" />
          <span>Unduh .SRT</span>
        </button>
        <button
          type="button"
          data-testid="export-ass-btn"
          disabled={beats.length === 0}
          onClick={() => void handleDownloadSubtitle("ass")}
          className="flex h-8 items-center justify-center gap-1 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
          style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
        >
          <Download className="h-3 w-3" aria-hidden="true" />
          <span>Unduh .ASS</span>
        </button>
      </div>

      {/* Standalone Title & Shape Overlays (MOT-002) */}
      <div
        data-testid="graphic-overlays-section"
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold">Layer Judul &amp; Bentuk</span>
          <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
            {overlays.length} layer
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="add-title-overlay-btn"
            onClick={() =>
              addOverlay({
                kind: "text",
                label: "Judul",
                text: "Judul Video",
                shapeType: "rect",
                startTicks: playheadTicks,
                durationTicks: secondsToTicks(3),
                x: 0,
                y: -0.45,
                widthPct: 78,
                fontSizePx: 44,
                color: "#FFFDF9",
                bgColor: "#111318",
                opacity: 0.92,
              })
            }
            className="flex h-8 items-center justify-center gap-1 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>+ Judul</span>
          </button>
          <button
            type="button"
            data-testid="add-badge-overlay-btn"
            onClick={() =>
              addOverlay({
                kind: "shape",
                label: "Badge",
                text: "PENTING",
                shapeType: "badge",
                startTicks: playheadTicks,
                durationTicks: secondsToTicks(2.5),
                x: 0.28,
                y: -0.58,
                widthPct: 28,
                fontSizePx: 26,
                color: "#111318",
                bgColor: "#FF6B1A",
                opacity: 1,
              })
            }
            className="flex h-8 items-center justify-center gap-1 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>+ Badge</span>
          </button>
        </div>

        {overlays.length > 0 && (
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {overlays.map((ov) => (
              <div
                key={ov.id}
                className="rounded border p-2 space-y-1.5 text-[11px]"
                style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">
                    {ov.kind === "text" ? "Judul" : "Badge"} ({ticksToSeconds(ov.startTicks).toFixed(1)}d)
                  </span>
                  <button
                    type="button"
                    aria-label="Hapus layer overlay"
                    onClick={() => removeOverlay(ov.id)}
                    className="hover:opacity-75"
                    style={{ color: "var(--danger)" }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
                <input
                  type="text"
                  aria-label="Teks overlay"
                  value={ov.text}
                  onChange={(e) => updateOverlay(ov.id, { text: e.target.value })}
                  className="h-7 w-full rounded border px-2 text-[11px]"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                />
                <div className="grid grid-cols-3 gap-1.5 items-center">
                  <label className="flex items-center gap-1 text-[10px]">
                    <span style={{ color: "var(--text-muted)" }}>BG</span>
                    <input
                      type="color"
                      aria-label="Warna latar overlay"
                      value={ov.bgColor}
                      onChange={(e) => updateOverlay(ov.id, { bgColor: e.target.value })}
                      className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                  </label>
                  <label className="flex items-center gap-1 text-[10px]">
                    <span style={{ color: "var(--text-muted)" }}>Teks</span>
                    <input
                      type="color"
                      aria-label="Warna teks overlay"
                      value={ov.color}
                      onChange={(e) => updateOverlay(ov.id, { color: e.target.value })}
                      className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                  </label>
                  <input
                    type="number"
                    aria-label="Durasi overlay (detik)"
                    min={0.5}
                    max={60}
                    step={0.5}
                    value={Number(ticksToSeconds(ov.durationTicks).toFixed(1))}
                    onChange={(e) =>
                      updateOverlay(ov.id, {
                        durationTicks: secondsToTicks(Math.max(0.5, Number(e.target.value) || 2)),
                      })
                    }
                    className="h-6 rounded border px-1 font-mono text-[10px]"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span style={{ color: "var(--text-muted)" }}>Posisi Y</span>
                  <input
                    type="range"
                    aria-label="Posisi Y overlay"
                    min={-0.8}
                    max={0.8}
                    step={0.05}
                    value={ov.y}
                    onChange={(e) => updateOverlay(ov.id, { y: Number(e.target.value) })}
                    className="flex-1 accent-[var(--accent)]"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
