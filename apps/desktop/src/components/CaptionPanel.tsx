import React, { useMemo, useRef, useState } from "react";
import {
  buildActiveCaptionBeats,
  CAPTION_STYLE_LIST,
  CaptionCategory,
  CaptionPosition,
  FREE_GOOGLE_FONT_CATALOG,
  OVERLAY_IN_OUT_ANIMATIONS,
  OVERLAY_LOOP_ANIMATIONS,
  OverlayInOutAnimation,
  OverlayLoopAnimation,
  secondsToTicks,
  STICKER_CATALOG,
  StickerCategory,
  ticksToSeconds,
} from "@editah/core";
import {
  BookmarkPlus,
  Download,
  Layers,
  LayoutGrid,
  Plus,
  SlidersHorizontal,
  Smile,
  SpellCheck,
  Trash2,
  Type,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import {
  analyzeAssetTranscript,
  exportCaptionsFile,
  getCustomFontFileUrl,
  installGoogleFont,
  uploadLocalFont,
  uploadMediaFile,
} from "../api/engineClient";
import { useEditorStore } from "../store/useEditorStore";

type TextSubTab = "template" | "caption" | "typo" | "ukuran" | "overlay" | "stiker";

export function CaptionPanel() {
  const project = useEditorStore((s) => s.history.present);
  const systemFonts = useEditorStore((s) => s.systemFonts);
  const myStyles = useEditorStore((s) => s.myStyles);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);

  const updateCaptions = useEditorStore((s) => s.updateCaptions);
  const addCustomFont = useEditorStore((s) => s.addCustomFont);
  const addOverlay = useEditorStore((s) => s.addOverlay);
  const updateOverlay = useEditorStore((s) => s.updateOverlay);
  const removeOverlay = useEditorStore((s) => s.removeOverlay);
  const selectOverlay = useEditorStore((s) => s.selectOverlay);
  const selectedOverlayId = useEditorStore((s) => s.selectedOverlayId);
  const importAsset = useEditorStore((s) => s.importAsset);
  const saveCurrentAsMyStyle = useEditorStore((s) => s.saveCurrentAsMyStyle);
  const deleteMyStyle = useEditorStore((s) => s.deleteMyStyle);
  const applyMyStyle = useEditorStore((s) => s.applyMyStyle);
  const applyCaptionTextSfx = useEditorStore((s) => s.applyCaptionTextSfx);
  const clearCaptionTextSfx = useEditorStore((s) => s.clearCaptionTextSfx);
  const editWordText = useEditorStore((s) => s.editWordText);
  const importSubtitleText = useEditorStore((s) => s.importSubtitleText);
  const cleanBracketedNotes = useEditorStore((s) => s.cleanBracketedNotes);
  const storeAnalyzedTranscript = useEditorStore((s) => s.storeAnalyzedTranscript);
  const setLeftTab = useEditorStore((s) => s.setLeftTab);
  const setFootageSubTab = useEditorStore((s) => s.setFootageSubTab);
  const setPlayheadTicks = useEditorStore((s) => s.setPlayheadTicks);
  const setToast = useEditorStore((s) => s.setToast);

  const fontInputRef = useRef<HTMLInputElement>(null);
  const subInputRef = useRef<HTMLInputElement>(null);
  const stickerInputRef = useRef<HTMLInputElement>(null);
  const [subTab, setSubTab] = useState<TextSubTab>("template");
  const [busy, setBusy] = useState(false);
  const [stickerBusy, setStickerBusy] = useState(false);
  const [stickerCategory, setStickerCategory] = useState<"all" | StickerCategory>("all");
  const [stickerQuery, setStickerQuery] = useState("");
  const [scriptText, setScriptText] = useState("");
  const [scriptSyncBusy, setScriptSyncBusy] = useState(false);
  const [installingFontId, setInstallingFontId] = useState<string | null>(null);
  const [capCategory, setCapCategory] = useState<"all" | CaptionCategory>("all");
  const [capQuery, setCapQuery] = useState("");
  const [savingStyleOpen, setSavingStyleOpen] = useState(false);
  const [newStyleName, setNewStyleName] = useState("");
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [editingWordVal, setEditingWordVal] = useState("");
  const [textSfxId, setTextSfxId] = useState("pop-medium-in");
  const [textSfxBusy, setTextSfxBusy] = useState(false);

  const TEXT_SFX_OPTIONS = [
    { id: "pop-medium-in", label: "Pop Masuk (0.06s)", fileName: "pop-medium-in.m4a" },
    { id: "swish-soft", label: "Swish Lembut (0.22s)", fileName: "swish-soft.m4a" },
    { id: "mechanical-shutter-heavy", label: "Shutter Kamera (0.18s)", fileName: "mechanical-shutter-heavy.m4a" },
    { id: "shimmer-short-soft", label: "Shimmer Lembut (0.48s)", fileName: "shimmer-short-soft.m4a" },
  ];

  const previewTextSfx = (id: string) => {
    const found = TEXT_SFX_OPTIONS.find((s) => s.id === id);
    const audio = new Audio(`/sfx/${encodeURIComponent(found?.fileName ?? `${id}.m4a`)}`);
    audio.volume = 0.6;
    void audio.play().catch(() => undefined);
  };

  const textSfxCount =
    project.tracks
      .find((t) => t.role === "sfx")
      ?.clips.filter((c) => c.label.startsWith("SFX Teks:")).length ?? 0;

  const beats = buildActiveCaptionBeats(project);
  const cap = project.captions;
  const overlays = project.overlays ?? [];

  const transcriptEntries = Object.entries(project.transcripts ?? {});
  const [selectedTranscriptId, setSelectedTranscriptId] = useState<string>("");
  const activeTranscript = useMemo(() => {
    if (selectedTranscriptId && project.transcripts[selectedTranscriptId]) {
      return project.transcripts[selectedTranscriptId];
    }
    return transcriptEntries[0]?.[1] ?? null;
  }, [selectedTranscriptId, project.transcripts, transcriptEntries]);

  const filteredStyles = CAPTION_STYLE_LIST.filter((p) => {
    if (capCategory !== "all" && p.category !== capCategory) return false;
    if (capQuery.trim()) {
      const q = capQuery.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    }
    return true;
  });

  const resolvePrimaryTextAssetId = (): string | null => {
    const mainClip = project.tracks.find((t) => t.role === "main")?.clips[0];
    if (mainClip) return mainClip.assetId;
    const dlgClip = project.tracks.find((t) => t.role === "dialogue")?.clips[0];
    if (dlgClip) return dlgClip.assetId;
    const firstAsset = Object.values(project.assets).find(
      (a) => a.kind === "video" || a.kind === "audio"
    );
    return firstAsset?.id ?? null;
  };

  const handleImportSubtitleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const assetId = resolvePrimaryTextAssetId();
    if (!assetId) {
      setToast({
        kind: "info",
        text: "Tambahkan minimal satu video/audio dulu sebelum impor .SRT/.LRC.",
      });
      return;
    }
    try {
      const raw = await file.text();
      const lowerName = file.name.toLowerCase();
      const format: "srt" | "lrc" =
        lowerName.endsWith(".lrc") || (!raw.includes("-->") && /\[\d{1,3}:\d{2}/.test(raw))
          ? "lrc"
          : "srt";
      importSubtitleText(assetId, raw, format);
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal membaca file subtitle.",
      });
    }
  };

  const handleScriptSync = async () => {
    const trimmed = scriptText.trim();
    if (!trimmed) {
      setToast({ kind: "info", text: "Tempel naskah atau lirik terlebih dahulu." });
      return;
    }
    const assetId = resolvePrimaryTextAssetId();
    if (!assetId) {
      setToast({
        kind: "info",
        text: "Tambahkan video/audio di timeline dulu untuk sinkronisasi naskah.",
      });
      return;
    }
    setScriptSyncBusy(true);
    try {
      const tr = await analyzeAssetTranscript({
        assetId,
        mode: "vad-script",
        scriptText: trimmed,
      });
      storeAnalyzedTranscript(assetId, tr);
      updateCaptions({ enabled: true });
      setToast({
        kind: "success",
        text: `Script Sync selesai (${tr.words.length} kata disinkronkan ke suara).`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal menyinkronkan naskah.",
      });
    } finally {
      setScriptSyncBusy(false);
    }
  };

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

  const handleSaveMyStyle = () => {
    const trimmed = newStyleName.trim();
    if (!trimmed) return;
    saveCurrentAsMyStyle(trimmed);
    setNewStyleName("");
    setSavingStyleOpen(false);
  };

  const handleReplaceAllWords = () => {
    if (!activeTranscript || !findText.trim()) return;
    const needle = findText.trim().toLowerCase();
    let count = 0;
    for (const w of activeTranscript.words) {
      if (w.text.toLowerCase().includes(needle)) {
        const re = new RegExp(findText.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
        const nextWord = w.text.replace(re, replaceText);
        if (nextWord !== w.text) {
          editWordText(activeTranscript.assetId, w.id, nextWord);
          count += 1;
        }
      }
    }
    setToast({
      kind: count > 0 ? "success" : "info",
      text:
        count > 0
          ? `${count} kata diperbarui.`
          : `Kata "${findText.trim()}" tidak ditemukan.`,
    });
  };

  const railItems: Array<{
    id: TextSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "template", label: "Template", icon: LayoutGrid },
    { id: "caption", label: "Caption", icon: Type },
    { id: "typo", label: "Fix Typo", icon: SpellCheck },
    { id: "ukuran", label: "Ukuran", icon: SlidersHorizontal },
    { id: "overlay", label: "Overlay", icon: Layers },
    { id: "stiker", label: "Stiker", icon: Smile },
  ];

  const handleUploadSticker = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setStickerBusy(true);
    try {
      const { asset, peaks } = await uploadMediaFile(file);
      importAsset(asset, peaks, false);
      addOverlay({
        kind: "sticker",
        stickerAssetId: asset.id,
        label: asset.name,
        text: "",
        startTicks: playheadTicks,
        durationTicks: secondsToTicks(3),
        x: 0,
        y: 0,
        widthPct: 32,
        fontSizePx: 28,
        color: "#FFFFFF",
        bgColor: "transparent",
        opacity: 1,
        inAnimation: "pop-bounce",
        outAnimation: "fade",
        loopAnimation: "static",
        animDurationSec: 0.45,
      });
      setToast({ kind: "success", text: `Stiker "${asset.name}" ditambahkan ke layar.` });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal mengunggah stiker.",
      });
    } finally {
      setStickerBusy(false);
    }
  };

  const filteredStickers = STICKER_CATALOG.filter((s) => {
    if (stickerCategory !== "all" && s.category !== stickerCategory) return false;
    if (stickerQuery.trim()) {
      const q = stickerQuery.toLowerCase();
      return s.name.toLowerCase().includes(q) || s.defaultText.toLowerCase().includes(q);
    }
    return true;
  });

  const stickerOverlays = overlays.filter((o) => o.kind === "sticker");
  const textShapeOverlays = overlays.filter((o) => o.kind !== "sticker");

  return (
    <div className="flex h-full w-full min-h-0" data-testid="caption-panel">
      {/* Vertical Left Sub-Rail (Klipin-style) */}
      <nav
        aria-label="Sub-menu Teks"
        className="flex w-[56px] shrink-0 flex-col gap-1 border-r p-1"
        style={{
          backgroundColor: "var(--bg-app)",
          borderColor: "var(--border)",
        }}
      >
        {railItems.map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`text-subtab-${item.id}`}
              onClick={() => setSubTab(item.id)}
              className="flex flex-col items-center justify-center gap-0.5 rounded-md py-2 text-[9px] font-semibold leading-tight transition-colors"
              style={{
                backgroundColor: active ? "var(--accent-soft)" : "transparent",
                color: active ? "var(--accent)" : "var(--text-secondary)",
              }}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="text-center">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Scrollable Sub-Panel Content */}
      <div className="flex-1 min-w-0 overflow-y-auto p-2.5 space-y-3">
        {subTab === "template" && (
          <>
            {/* Save Current Style Button */}
            <div className="space-y-1.5">
              {!savingStyleOpen ? (
                <button
                  type="button"
                  data-testid="save-current-style-btn"
                  onClick={() => setSavingStyleOpen(true)}
                  className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                >
                  <BookmarkPlus className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} aria-hidden="true" />
                  <span>Simpan gaya sekarang</span>
                </button>
              ) : (
                <div
                  className="flex items-center gap-1 rounded-md border p-1"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--accent)" }}
                >
                  <input
                    type="text"
                    autoFocus
                    placeholder="Nama gaya..."
                    value={newStyleName}
                    onChange={(e) => setNewStyleName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveMyStyle();
                      if (e.key === "Escape") setSavingStyleOpen(false);
                    }}
                    className="h-6 min-w-0 flex-1 bg-transparent px-1.5 text-[11px] outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveMyStyle}
                    className="h-6 rounded px-2 text-[10px] font-bold"
                    style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                  >
                    Simpan
                  </button>
                  <button
                    type="button"
                    aria-label="Batal simpan gaya"
                    onClick={() => setSavingStyleOpen(false)}
                    className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Punya saya (Saved & Built-in Creator Styles) */}
            {myStyles.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold" style={{ color: "var(--text-secondary)" }}>
                  Punya saya
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {myStyles.map((style) => (
                    <div
                      key={style.id}
                      className="group relative flex flex-col gap-1 rounded-md border p-1.5 transition-colors hover:border-[var(--accent)]"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border)",
                      }}
                    >
                      {!style.builtIn && (
                        <button
                          type="button"
                          aria-label={`Hapus gaya ${style.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteMyStyle(style.id);
                          }}
                          className="absolute top-1 right-1 inline-flex h-4 w-4 items-center justify-center rounded opacity-70 hover:opacity-100"
                          style={{ backgroundColor: "var(--bg-app)", color: "var(--text-secondary)" }}
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => applyMyStyle(style.id)}
                        className="flex flex-col gap-1 text-left"
                      >
                        <div
                          className="flex h-10 w-full flex-col items-center justify-center rounded px-1 leading-none"
                          style={{ backgroundColor: "#111318" }}
                        >
                          <span className="text-[8px] font-semibold text-zinc-200">Bahwa gue</span>
                          <span
                            className="text-[11px] font-black"
                            style={{ color: "var(--accent)" }}
                          >
                            lihat
                          </span>
                        </div>
                        <span className="truncate text-[10px] font-semibold">
                          {style.name}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Category Pills & Search */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: "all", label: `Semua` },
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
                        backgroundColor: active ? "var(--accent)" : "transparent",
                        color: active ? "var(--accent-ink)" : "var(--text-secondary)",
                      }}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <input
                type="search"
                value={capQuery}
                onChange={(e) => setCapQuery(e.target.value)}
                placeholder="Cari template caption..."
                className="h-7 w-full rounded-md border px-2 text-[11px]"
                style={{
                  backgroundColor: "var(--bg-app)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            {/* Multi-line Rich Visual Template Cards (30 presets) */}
            <div className="grid grid-cols-2 gap-1.5">
              {filteredStyles.map((preset) => {
                const active = cap.styleId === preset.id;
                const isBox = preset.boxMode === "box";
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`caption-style-${preset.id}`}
                    onClick={() => updateCaptions({ styleId: preset.id, enabled: true })}
                    className="flex flex-col gap-1 rounded-lg border p-1.5 text-left transition-colors hover:border-[var(--accent)]"
                    style={{
                      borderColor: active ? "var(--accent)" : "var(--border)",
                      backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                    }}
                  >
                    <div
                      className="flex h-16 w-full flex-col items-center justify-center rounded-md px-1 text-center leading-tight"
                      style={{
                        backgroundColor: isBox ? preset.bgColor : "#111318",
                        letterSpacing: preset.letterSpacing ? `${preset.letterSpacing * 0.25}px` : undefined,
                        fontStyle: preset.italic ? "italic" : "normal",
                        textTransform: preset.uppercase ? "uppercase" : "none",
                      }}
                    >
                      <span
                        className="text-[8px] font-bold"
                        style={{ color: preset.primaryColor, opacity: 0.9 }}
                      >
                        Bahwa gue
                      </span>
                      <span
                        className="text-[13px] font-black leading-none"
                        style={{ color: preset.activeColor }}
                      >
                        lihat
                      </span>
                      <span
                        className="mt-0.5 text-[7px] font-semibold"
                        style={{ color: preset.primaryColor, opacity: 0.78 }}
                      >
                        proyeksi gue
                      </span>
                    </div>
                    <span
                      className="truncate px-0.5 text-[10px] font-semibold leading-tight"
                      style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                    >
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {subTab === "caption" && (
          <div className="space-y-3">
            <div
              className="rounded-lg border p-2.5 space-y-2"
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
                {beats.length} beat aktif mengikuti timeline (sinkron dengan Auto Cut).
              </p>
              {beats.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setLeftTab("footage");
                    setFootageSubTab("cut");
                  }}
                  className="flex h-8 w-full items-center justify-center rounded-md text-[11px] font-bold"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  Buka Auto Cut / Whisper Lokal
                </button>
              )}
            </div>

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

            {/* Subtitle .SRT / .LRC Import, Clean [ ], & Hide Brackets */}
            <div
              className="rounded-lg border p-2.5 space-y-2"
              style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
            >
              <input
                ref={subInputRef}
                type="file"
                accept=".srt,.lrc,.txt"
                onChange={(e) => void handleImportSubtitleFile(e)}
                className="hidden"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="import-sub-btn"
                  onClick={() => subInputRef.current?.click()}
                  className="flex h-8 items-center justify-center gap-1 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Impor .SRT/.LRC</span>
                </button>
                <button
                  type="button"
                  data-testid="clean-brackets-btn"
                  onClick={() => cleanBracketedNotes()}
                  className="flex h-8 items-center justify-center gap-1 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                >
                  <span>Clean [ ]</span>
                </button>
              </div>
              <label className="flex items-center justify-between gap-2 text-[10px]">
                <span style={{ color: "var(--text-secondary)" }}>
                  Sembunyikan [Chorus] &amp; (catatan)
                </span>
                <input
                  type="checkbox"
                  data-testid="hide-brackets-toggle"
                  checked={Boolean(cap.hideBracketedNotes)}
                  onChange={(e) => updateCaptions({ hideBracketedNotes: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
              </label>
            </div>

            {/* Inline Script Sync */}
            <div
              data-testid="caption-script-sync-card"
              className="rounded-lg border p-2.5 space-y-2"
              style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
            >
              <span className="block text-xs font-bold">Script Sync (Lirik / Naskah)</span>
              <textarea
                rows={3}
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                placeholder="Tempel naskah atau lirik lagu di sini untuk disinkronkan otomatis ke audio..."
                className="w-full rounded border p-2 text-[11px] outline-none resize-none"
                style={{
                  backgroundColor: "var(--bg-app)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              />
              <button
                type="button"
                data-testid="caption-script-sync-btn"
                disabled={scriptSyncBusy || !scriptText.trim()}
                onClick={() => void handleScriptSync()}
                className="flex h-8 w-full items-center justify-center rounded text-[11px] font-bold hover:opacity-90 disabled:opacity-50"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                {scriptSyncBusy ? "Menyinkronkan..." : "Sinkronkan Naskah"}
              </button>
            </div>

            {/* Auto-SFX Teks (CC0 local micro-pop/click synced to caption beats) */}
            <div
              data-testid="auto-text-sfx-card"
              className="rounded-lg border p-2.5 space-y-2"
              style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold">
                  <Volume2 className="h-3.5 w-3.5" style={{ color: "#22c55e" }} aria-hidden="true" />
                  Auto-SFX Teks
                </span>
                <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                  {textSfxCount} klip
                </span>
              </div>
              <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
                Pasang efek suara halus CC0 otomatis tiap beat caption masuk di track A3 SFX.
              </p>
              <div className="flex items-center gap-1">
                <select
                  aria-label="Pilih SFX teks"
                  value={textSfxId}
                  onChange={(e) => setTextSfxId(e.target.value)}
                  className="h-7 min-w-0 flex-1 rounded border px-1.5 text-[10px]"
                  style={{
                    backgroundColor: "var(--bg-app)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                >
                  {TEXT_SFX_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => previewTextSfx(textSfxId)}
                  className="h-7 shrink-0 rounded border px-2 text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                >
                  Cek
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="apply-text-sfx-btn"
                  disabled={textSfxBusy || beats.length === 0}
                  onClick={async () => {
                    setTextSfxBusy(true);
                    try {
                      await applyCaptionTextSfx(textSfxId);
                    } finally {
                      setTextSfxBusy(false);
                    }
                  }}
                  className="h-8 rounded text-[10px] font-bold transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  {textSfxBusy ? "Memasang..." : "Pasang Otomatis"}
                </button>
                <button
                  type="button"
                  data-testid="clear-text-sfx-btn"
                  disabled={textSfxCount === 0}
                  onClick={clearCaptionTextSfx}
                  className="h-8 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-40"
                  style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
                >
                  Hapus SFX Teks
                </button>
              </div>
            </div>
          </div>
        )}

        {subTab === "typo" && (
          <div className="space-y-2.5">
            {transcriptEntries.length > 1 && (
              <select
                aria-label="Pilih transkrip"
                value={activeTranscript?.assetId ?? ""}
                onChange={(e) => setSelectedTranscriptId(e.target.value)}
                className="h-7 w-full rounded border px-2 text-[11px]"
                style={{
                  backgroundColor: "var(--bg-app)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                {transcriptEntries.map(([assetId]) => (
                  <option key={assetId} value={assetId}>
                    {project.assets[assetId]?.name ?? assetId}
                  </option>
                ))}
              </select>
            )}

            {!activeTranscript ? (
              <div
                className="rounded-lg border border-dashed p-4 text-center space-y-2"
                style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-app)" }}
              >
                <p className="text-[11px] font-semibold">Belum ada transkrip</p>
                <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                  Jalankan Whisper Lokal atau VAD di Footage lalu Auto Cut untuk memperbaiki typo per-kata.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setLeftTab("footage");
                    setFootageSubTab("cut");
                  }}
                  className="inline-flex h-7 items-center rounded px-3 text-[10px] font-bold"
                  style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  Ke Auto Cut
                </button>
              </div>
            ) : (
              <>
                <div
                  className="rounded-lg border p-2 space-y-1.5"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
                >
                  <p className="text-[10px] font-bold">Cari &amp; Ganti Kata</p>
                  <div className="grid grid-cols-2 gap-1">
                    <input
                      type="text"
                      placeholder="Cari..."
                      value={findText}
                      onChange={(e) => setFindText(e.target.value)}
                      className="h-7 rounded border px-1.5 text-[11px]"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Ganti jadi..."
                      value={replaceText}
                      onChange={(e) => setReplaceText(e.target.value)}
                      className="h-7 rounded border px-1.5 text-[11px]"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!findText.trim()}
                    onClick={handleReplaceAllWords}
                    className="flex h-7 w-full items-center justify-center rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                  >
                    Ganti Semua
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {activeTranscript.words.map((word) => {
                    const isEditing = editingWordId === word.id;
                    if (isEditing) {
                      return (
                        <input
                          key={word.id}
                          type="text"
                          autoFocus
                          value={editingWordVal}
                          onChange={(e) => setEditingWordVal(e.target.value)}
                          onBlur={() => {
                            const cleaned = editingWordVal.trim();
                            if (cleaned && cleaned !== word.text) {
                              editWordText(activeTranscript.assetId, word.id, cleaned);
                            }
                            setEditingWordId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const cleaned = editingWordVal.trim();
                              if (cleaned && cleaned !== word.text) {
                                editWordText(activeTranscript.assetId, word.id, cleaned);
                              }
                              setEditingWordId(null);
                            } else if (e.key === "Escape") {
                              setEditingWordId(null);
                            }
                          }}
                          className="h-6 w-20 rounded border px-1.5 text-[11px]"
                          style={{
                            borderColor: "var(--accent)",
                            backgroundColor: "var(--bg-app)",
                            color: "var(--text-primary)",
                          }}
                        />
                      );
                    }
                    return (
                      <button
                        key={word.id}
                        type="button"
                        onClick={() => {
                          setPlayheadTicks(word.startTicks);
                          setEditingWordId(word.id);
                          setEditingWordVal(word.text);
                        }}
                        title="Klik untuk edit ejaan & lompat playhead"
                        className="rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors hover:border-[var(--accent)]"
                        style={{
                          borderColor: word.manuallyEdited ? "var(--accent)" : "var(--border)",
                          backgroundColor: word.status !== "keep" ? "var(--danger-soft)" : "var(--bg-elevated)",
                          color: word.status !== "keep" ? "var(--text-muted)" : "var(--text-primary)",
                          textDecoration: word.status !== "keep" ? "line-through" : "none",
                        }}
                      >
                        {word.text}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {subTab === "ukuran" && (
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

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <label className="flex items-center justify-between text-[10px]">
                <span style={{ color: "var(--text-muted)" }}>Teks</span>
                <input
                  type="color"
                  aria-label="Warna teks caption"
                  value={cap.primaryColor.startsWith("#") ? cap.primaryColor : "#FFFFFF"}
                  onChange={(e) => updateCaptions({ primaryColor: e.target.value })}
                  className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </label>
              <label className="flex items-center justify-between text-[10px]">
                <span style={{ color: "var(--text-muted)" }}>Aktif</span>
                <input
                  type="color"
                  aria-label="Warna kata aktif caption"
                  value={cap.activeColor.startsWith("#") ? cap.activeColor : "#FF6B1A"}
                  onChange={(e) => updateCaptions({ activeColor: e.target.value })}
                  className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </label>
              <label className="flex items-center justify-between text-[10px]">
                <span style={{ color: "var(--text-muted)" }}>Outline</span>
                <input
                  type="color"
                  aria-label="Warna outline caption"
                  value={cap.outlineColor.startsWith("#") ? cap.outlineColor : "#111318"}
                  onChange={(e) => updateCaptions({ outlineColor: e.target.value })}
                  className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </label>
              <label className="flex items-center justify-between text-[10px]">
                <span style={{ color: "var(--text-muted)" }}>Latar</span>
                <input
                  type="color"
                  aria-label="Warna latar caption"
                  value={cap.bgColor.startsWith("#") ? cap.bgColor : "#111318"}
                  onChange={(e) => updateCaptions({ bgColor: e.target.value })}
                  className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                />
              </label>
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

            <label className="flex items-center justify-between font-medium">
              <span>Hormati Batas Aman</span>
              <input
                type="checkbox"
                checked={cap.safeZoneRespect}
                onChange={(e) => updateCaptions({ safeZoneRespect: e.target.checked })}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
            </label>
          </div>
        )}

        {subTab === "overlay" && (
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
                    inAnimation: "pop-bounce",
                    outAnimation: "fade",
                    loopAnimation: "static",
                    animDurationSec: 0.45,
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
                    inAnimation: "slam",
                    outAnimation: "fade",
                    loopAnimation: "pulse",
                    animDurationSec: 0.35,
                  })
                }
                className="flex h-8 items-center justify-center gap-1 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>+ Badge</span>
              </button>
            </div>

            {/* 6 Quick Animated Text Presets */}
            <div className="space-y-1">
              <span className="block text-[10px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                Template Teks Animasi Cepat
              </span>
              <div className="grid grid-cols-2 gap-1">
                {[
                  { label: "Bold Title", text: "JUDUL BESAR", bg: "#111318", col: "#FFFDF9", grad: ["#FF6B1A", "#F59E0B"] as [string, string], inA: "slam" as OverlayInOutAnimation, loopA: "static" as OverlayLoopAnimation, shape: "rect" as const, y: -0.35 },
                  { label: "Lower Third", text: "Nama Pembicara", bg: "#1E293B", col: "#F8FAFC", grad: undefined, inA: "slide-left" as OverlayInOutAnimation, loopA: "static" as OverlayLoopAnimation, shape: "rect" as const, y: 0.48 },
                  { label: "Quote", text: "\"Fokus pada proses\"", bg: "#0F172A", col: "#FDE047", grad: undefined, inA: "typewriter" as OverlayInOutAnimation, loopA: "float" as OverlayLoopAnimation, shape: "pill" as const, y: 0 },
                  { label: "Promo Badge", text: "DISKON 50%", bg: "#DC2626", col: "#FFFFFF", grad: ["#DC2626", "#EA580C"] as [string, string], inA: "pop-bounce" as OverlayInOutAnimation, loopA: "pulse" as OverlayLoopAnimation, shape: "badge" as const, y: -0.52 },
                  { label: "Cyber HUD", text: "DATA LIVE", bg: "#083344", col: "#38BDF8", grad: undefined, inA: "glitch-snap" as OverlayInOutAnimation, loopA: "flicker" as OverlayLoopAnimation, shape: "rect" as const, y: -0.45 },
                  { label: "Breaking Bar", text: "BREAKING NEWS", bg: "#991B1B", col: "#FEF08A", grad: undefined, inA: "wipe-linear" as OverlayInOutAnimation, loopA: "shimmer" as OverlayLoopAnimation, shape: "rect" as const, y: 0.56 },
                ].map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() =>
                      addOverlay({
                        kind: "text",
                        label: tpl.label,
                        text: tpl.text,
                        shapeType: tpl.shape,
                        startTicks: playheadTicks,
                        durationTicks: secondsToTicks(3),
                        x: 0,
                        y: tpl.y,
                        widthPct: 68,
                        fontSizePx: 36,
                        color: tpl.col,
                        bgColor: tpl.bg,
                        opacity: 0.95,
                        inAnimation: tpl.inA,
                        outAnimation: "fade",
                        loopAnimation: tpl.loopA,
                        animDurationSec: 0.45,
                        outlineWidth: 2,
                        outlineColor: "#000000",
                        shadowBlur: 6,
                        ...(tpl.grad ? { gradientColors: tpl.grad } : {}),
                      })
                    }
                    className="rounded border px-2 py-1 text-left text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: "var(--border)",
                      backgroundColor: "var(--bg-app)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            {textShapeOverlays.length > 0 && (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {textShapeOverlays.map((ov) => (
                  <div
                    key={ov.id}
                    onClick={() => selectOverlay(ov.id)}
                    className="rounded border p-2 space-y-1.5 text-[11px]"
                    style={{
                      backgroundColor: "var(--bg-app)",
                      borderColor: selectedOverlayId === ov.id ? "var(--accent)" : "var(--border)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">
                        {ov.label} ({ticksToSeconds(ov.startTicks).toFixed(1)}d)
                      </span>
                      <button
                        type="button"
                        aria-label="Hapus layer overlay"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeOverlay(ov.id);
                        }}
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
                    <div className="grid grid-cols-3 gap-1">
                      <select
                        aria-label="Animasi masuk"
                        value={ov.inAnimation ?? "none"}
                        onChange={(e) =>
                          updateOverlay(ov.id, { inAnimation: e.target.value as OverlayInOutAnimation })
                        }
                        className="h-6 rounded border px-1 text-[9px]"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {OVERLAY_IN_OUT_ANIMATIONS.map((a) => (
                          <option key={a.id} value={a.id}>
                            In: {a.label}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Animasi keluar"
                        value={ov.outAnimation ?? "none"}
                        onChange={(e) =>
                          updateOverlay(ov.id, { outAnimation: e.target.value as OverlayInOutAnimation })
                        }
                        className="h-6 rounded border px-1 text-[9px]"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {OVERLAY_IN_OUT_ANIMATIONS.map((a) => (
                          <option key={a.id} value={a.id}>
                            Out: {a.label}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Animasi loop"
                        value={ov.loopAnimation ?? "static"}
                        onChange={(e) =>
                          updateOverlay(ov.id, { loopAnimation: e.target.value as OverlayLoopAnimation })
                        }
                        className="h-6 rounded border px-1 text-[9px]"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {OVERLAY_LOOP_ANIMATIONS.map((a) => (
                          <option key={a.id} value={a.id}>
                            Loop: {a.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 items-center">
                      <label className="flex items-center gap-1 text-[10px]">
                        <span style={{ color: "var(--text-muted)" }}>BG</span>
                        <input
                          type="color"
                          aria-label="Warna latar overlay"
                          value={ov.bgColor.startsWith("#") ? ov.bgColor : "#111318"}
                          onChange={(e) => updateOverlay(ov.id, { bgColor: e.target.value })}
                          className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                      </label>
                      <label className="flex items-center gap-1 text-[10px]">
                        <span style={{ color: "var(--text-muted)" }}>Teks</span>
                        <input
                          type="color"
                          aria-label="Warna teks overlay"
                          value={ov.color.startsWith("#") ? ov.color : "#FFFDF9"}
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
                    <div className="grid grid-cols-2 gap-1.5 text-[9px]">
                      <label className="flex items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>Rot</span>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          value={ov.rotationDeg ?? 0}
                          onChange={(e) => updateOverlay(ov.id, { rotationDeg: Number(e.target.value) })}
                          className="flex-1 accent-[var(--accent)]"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>Anim</span>
                        <input
                          type="range"
                          min={0.15}
                          max={1.5}
                          step={0.05}
                          value={ov.animDurationSec ?? 0.45}
                          onChange={(e) => updateOverlay(ov.id, { animDurationSec: Number(e.target.value) })}
                          className="flex-1 accent-[var(--accent)]"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>Outl</span>
                        <input
                          type="range"
                          min={0}
                          max={8}
                          step={1}
                          value={ov.outlineWidth ?? 0}
                          onChange={(e) => updateOverlay(ov.id, { outlineWidth: Number(e.target.value) })}
                          className="flex-1 accent-[var(--accent)]"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>Shdw</span>
                        <input
                          type="range"
                          min={0}
                          max={24}
                          step={2}
                          value={ov.shadowBlur ?? 0}
                          onChange={(e) => updateOverlay(ov.id, { shadowBlur: Number(e.target.value) })}
                          className="flex-1 accent-[var(--accent)]"
                        />
                      </label>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={Boolean(ov.gradientColors)}
                          onChange={(e) =>
                            updateOverlay(ov.id, {
                              gradientColors: e.target.checked
                                ? [ov.bgColor.startsWith("#") ? ov.bgColor : "#FF6B1A", "#6D28D9"]
                                : undefined,
                            })
                          }
                          className="h-3 w-3 accent-[var(--accent)]"
                        />
                        <span style={{ color: "var(--text-muted)" }}>Gradient</span>
                      </label>
                      {ov.gradientColors && (
                        <input
                          type="color"
                          aria-label="Warna gradient kedua"
                          value={ov.gradientColors[1]}
                          onChange={(e) =>
                            updateOverlay(ov.id, {
                              gradientColors: [ov.gradientColors![0], e.target.value],
                            })
                          }
                          className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {subTab === "stiker" && (
          <div data-testid="stickers-section" className="space-y-2.5">
            <input
              ref={stickerInputRef}
              type="file"
              accept=".png,.webp,.gif,image/png,image/webp,image/gif"
              onChange={(e) => void handleUploadSticker(e)}
              className="hidden"
            />
            <button
              type="button"
              data-testid="upload-sticker-btn"
              disabled={stickerBusy}
              onClick={() => stickerInputRef.current?.click()}
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-[11px] font-bold hover:opacity-90 disabled:opacity-50"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{stickerBusy ? "Mengunggah..." : "Upload Stiker (PNG / WebP / GIF)"}</span>
            </button>

            <input
              type="search"
              value={stickerQuery}
              onChange={(e) => setStickerQuery(e.target.value)}
              placeholder="Cari 24 stiker animasi..."
              className="h-7 w-full rounded border px-2 text-[11px] outline-none"
              style={{
                backgroundColor: "var(--bg-app)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            />

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: "all", label: "Semua" },
                  { id: "social", label: "Sosial" },
                  { id: "engage", label: "Engage" },
                  { id: "badge", label: "Badge" },
                  { id: "creator", label: "Kreator" },
                  { id: "arrow", label: "Panah" },
                  { id: "motion", label: "Motion" },
                ] as const
              ).map((cat) => {
                const active = stickerCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setStickerCategory(cat.id)}
                    className="rounded px-1.5 py-0.5 text-[9px] font-semibold"
                    style={{
                      backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                      color: active ? "var(--accent)" : "var(--text-secondary)",
                      border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
                    }}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-0.5">
              {filteredStickers.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`sticker-preset-${preset.id}`}
                  onClick={() => {
                    addOverlay({
                      kind: "sticker",
                      stickerPresetId: preset.id,
                      label: preset.name,
                      text: preset.defaultText,
                      shapeType: preset.shape === "badge" ? "badge" : "pill",
                      startTicks: playheadTicks,
                      durationTicks: secondsToTicks(3),
                      x: 0,
                      y: -0.25,
                      widthPct: preset.widthPct,
                      fontSizePx: 28,
                      color: preset.textColor,
                      bgColor: preset.bgColor,
                      opacity: 1,
                      inAnimation: preset.defaultIn,
                      outAnimation: "fade",
                      loopAnimation: preset.defaultLoop,
                      animDurationSec: 0.4,
                    });
                    setToast({ kind: "success", text: `Stiker "${preset.name}" ditambahkan.` });
                  }}
                  className="flex flex-col items-center justify-center gap-1 rounded-md border p-2 hover:border-[var(--accent)] transition-colors"
                  style={{
                    borderColor: "var(--border)",
                    backgroundImage:
                      "linear-gradient(45deg, rgba(255,255,255,0.04) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.04) 25%, transparent 25%)",
                    backgroundSize: "10px 10px",
                    backgroundColor: "var(--bg-app)",
                  }}
                >
                  <span
                    className="inline-flex items-center justify-center rounded px-1.5 py-0.5 text-[9px] font-extrabold max-w-full truncate"
                    style={{
                      backgroundColor: preset.bgColor === "transparent" ? "rgba(255,255,255,0.08)" : preset.bgColor,
                      color: preset.accentColor,
                      borderRadius: preset.shape === "pill" ? "999px" : "4px",
                    }}
                  >
                    {preset.defaultText || preset.glyph}
                  </span>
                  <span className="text-[9px] truncate w-full text-center" style={{ color: "var(--text-secondary)" }}>
                    {preset.name}
                  </span>
                </button>
              ))}
            </div>

            {stickerOverlays.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t" style={{ borderColor: "var(--border)" }}>
                <span className="block text-[10px] font-bold">
                  Stiker Aktif ({stickerOverlays.length})
                </span>
                {stickerOverlays.map((stk) => (
                  <div
                    key={stk.id}
                    className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-[10px]"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: selectedOverlayId === stk.id ? "var(--accent)" : "var(--border)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => selectOverlay(stk.id)}
                      className="truncate text-left flex-1 font-semibold"
                    >
                      {stk.label} ({ticksToSeconds(stk.durationTicks).toFixed(1)}d)
                    </button>
                    <button
                      type="button"
                      aria-label="Hapus stiker"
                      onClick={() => removeOverlay(stk.id)}
                      style={{ color: "var(--danger)" }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
