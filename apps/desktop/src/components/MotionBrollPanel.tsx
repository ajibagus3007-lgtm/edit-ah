import { useEffect, useMemo, useRef, useState } from "react";
import {
  MOTION_BROLL_CATALOG,
  MOTION_BROLL_CATEGORIES,
  MotionBrollCategory,
  MotionBrollSuggestion,
  MotionBrollTemplate,
  suggestMotionBrollFromTranscript,
  ticksToSeconds,
} from "@editah/core";
import { BookmarkPlus, Music, Sparkles, Trash2, Wand2 } from "lucide-react";
import { bakeMotionBrollVideo } from "../api/engineClient";
import {
  bakeMotionBrollToBlob,
  getBrollBakeDimensions,
  renderMotionBrollFrame,
} from "../preview/motionBrollRenderer";
import { useEditorStore } from "../store/useEditorStore";

export function MotionBrollTab() {
  const project = useEditorStore((s) => s.history.present);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);
  const importAssetAtStart = useEditorStore((s) => s.importAssetAtStart);
  const setToast = useEditorStore((s) => s.setToast);

  const [category, setCategory] = useState<"all" | MotionBrollCategory>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(MOTION_BROLL_CATALOG[0].id);
  const [headline, setHeadline] = useState(MOTION_BROLL_CATALOG[0].defaultHeadline);
  const [subtext, setSubtext] = useState(MOTION_BROLL_CATALOG[0].defaultSubtext);
  const [metric, setMetric] = useState(MOTION_BROLL_CATALOG[0].defaultMetric);
  const [durationSec, setDurationSec] = useState(MOTION_BROLL_CATALOG[0].defaultDurationSec);
  const [baking, setBaking] = useState(false);
  const [suggestions, setSuggestions] = useState<MotionBrollSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const previewRef = useRef<HTMLCanvasElement>(null);

  const selectedTpl: MotionBrollTemplate = useMemo(
    () => MOTION_BROLL_CATALOG.find((t) => t.id === selectedId) ?? MOTION_BROLL_CATALOG[0],
    [selectedId]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MOTION_BROLL_CATALOG.filter((t) => {
      if (category !== "all" && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  // Smooth live animated mini preview
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dims = getBrollBakeDimensions(project.settings.aspectRatio);
    const scale = Math.min(240 / dims.width, 136 / dims.height);
    const cw = Math.max(80, Math.round(dims.width * scale));
    const ch = Math.max(80, Math.round(dims.height * scale));
    canvas.width = cw;
    canvas.height = ch;

    let rafId = 0;
    const startTs = performance.now();
    const cycleMs = Math.max(1800, durationSec * 1000);

    const tick = (now: number) => {
      const p = ((now - startTs) % cycleMs) / cycleMs;
      renderMotionBrollFrame(
        ctx,
        selectedTpl,
        {
          headline,
          subtext,
          metric,
          items: selectedTpl.defaultItems,
        },
        p,
        cw,
        ch
      );
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [selectedTpl, headline, subtext, metric, durationSec, project.settings.aspectRatio]);

  const bakeAndInsert = async (
    tpl: MotionBrollTemplate,
    payload: { headline: string; subtext: string; metric: string; items: string[] },
    durSec: number,
    startTicks: number
  ) => {
    const dims = getBrollBakeDimensions(project.settings.aspectRatio);
    const fps = project.settings.fps === 24 || project.settings.fps === 60 ? project.settings.fps : 30;
    const mjpeg = await bakeMotionBrollToBlob(tpl, payload, {
      width: dims.width,
      height: dims.height,
      fps,
      durationSec: durSec,
    });
    const res = await bakeMotionBrollVideo(mjpeg, fps, `B-Roll: ${tpl.name}`);
    importAssetAtStart(res.asset, res.peaks, "v2-overlay", startTicks);
  };

  const handleInsertSelected = async () => {
    setBaking(true);
    try {
      await bakeAndInsert(
        selectedTpl,
        { headline, subtext, metric, items: selectedTpl.defaultItems },
        durationSec,
        playheadTicks
      );
      setToast({
        kind: "success",
        text: `B-Roll "${selectedTpl.name}" dirender & dipasang ke V2 Overlay.`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal membuat Motion B-Roll.",
      });
    } finally {
      setBaking(false);
    }
  };

  const handleAnalyzeTranscript = () => {
    const res = suggestMotionBrollFromTranscript(project, 4);
    setSuggestions(res);
    setShowSuggestions(true);
    if (res.length === 0) {
      setToast({
        kind: "info",
        text: "Tambahkan video di V1 Utama atau jalankan transkrip untuk saran B-Roll.",
      });
    }
  };

  const handleInsertAllSuggestions = async () => {
    if (suggestions.length === 0) return;
    setBaking(true);
    try {
      let count = 0;
      for (const s of suggestions) {
        const tpl = MOTION_BROLL_CATALOG.find((t) => t.id === s.templateId);
        if (!tpl) continue;
        await bakeAndInsert(
          tpl,
          { headline: s.headline, subtext: s.subtext, metric: s.metric, items: s.items },
          ticksToSeconds(s.durationTicks),
          s.startTicks
        );
        count += 1;
      }
      setToast({
        kind: "success",
        text: `${count} Motion B-Roll otomatis dirender & dipasang ke V2 Overlay.`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal memasang saran B-Roll.",
      });
    } finally {
      setBaking(false);
    }
  };

  return (
    <div className="space-y-2.5" data-testid="motion-broll-panel">
      {/* Live Animated Mini Preview */}
      <div
        className="flex flex-col items-center gap-2 rounded-lg border p-2.5"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex w-full items-center justify-between text-[11px]">
          <span className="truncate font-bold">{selectedTpl.name}</span>
          <span className="shrink-0 font-mono text-[9px]" style={{ color: "var(--text-muted)" }}>
            {selectedTpl.motionStyle}
          </span>
        </div>
        <canvas
          ref={previewRef}
          className="rounded border bg-black"
          style={{ borderColor: "var(--border)", maxHeight: "136px" }}
        />

        <div className="w-full space-y-1.5 text-[11px]">
          <input
            type="text"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="Judul utama..."
            className="h-7 w-full rounded border px-2 text-[11px]"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={subtext}
              onChange={(e) => setSubtext(e.target.value)}
              placeholder="Subteks..."
              className="h-7 w-full rounded border px-2 text-[10px]"
              style={{
                backgroundColor: "var(--bg-app)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            />
            <input
              type="text"
              value={metric}
              onChange={(e) => setMetric(e.target.value)}
              placeholder="Angka / Label"
              className="h-7 w-full rounded border px-2 font-mono text-[10px]"
              style={{
                backgroundColor: "var(--bg-app)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
            <span style={{ color: "var(--text-muted)" }}>Durasi</span>
            <span>{durationSec.toFixed(1)}d</span>
          </div>
          <input
            type="range"
            min={1.5}
            max={6.0}
            step={0.5}
            value={durationSec}
            onChange={(e) => setDurationSec(Number(e.target.value))}
            className="w-full accent-[var(--accent)]"
          />
        </div>

        <button
          type="button"
          data-testid="insert-broll-btn"
          disabled={baking}
          onClick={() => void handleInsertSelected()}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-[11px] font-bold hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{baking ? "Merender MP4..." : "Buat & Pasang ke V2 Overlay"}</span>
        </button>
      </div>

      {/* Auto-Suggest from Transcript */}
      <div
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-[11px] font-bold">Auto-Saran dari Transkrip</span>
          <button
            type="button"
            data-testid="suggest-broll-btn"
            onClick={handleAnalyzeTranscript}
            className="h-6 rounded border px-2 text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--accent)" }}
          >
            Analisis
          </button>
        </div>

        {showSuggestions && suggestions.length > 0 && (
          <div className="space-y-1.5">
            {suggestions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-[10px]"
                style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.templateName}</p>
                  <p className="truncate" style={{ color: "var(--text-muted)" }}>
                    {ticksToSeconds(s.startTicks).toFixed(1)}d | {s.reason}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={baking}
                  onClick={() => {
                    const tpl = MOTION_BROLL_CATALOG.find((t) => t.id === s.templateId);
                    if (!tpl) return;
                    setBaking(true);
                    void bakeAndInsert(
                      tpl,
                      { headline: s.headline, subtext: s.subtext, metric: s.metric, items: s.items },
                      ticksToSeconds(s.durationTicks),
                      s.startTicks
                    )
                      .then(() => setToast({ kind: "success", text: `B-Roll "${tpl.name}" dipasang.` }))
                      .catch(() => setToast({ kind: "error", text: "Gagal memasang B-Roll." }))
                      .finally(() => setBaking(false));
                  }}
                  className="shrink-0 rounded border px-1.5 py-0.5 font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                >
                  Pasang
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={baking}
              onClick={() => void handleInsertAllSuggestions()}
              className="flex h-7 w-full items-center justify-center rounded border text-[10px] font-bold hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{ borderColor: "var(--accent)", color: "var(--accent)", backgroundColor: "var(--accent-soft)" }}
            >
              {baking ? "Merender Semua..." : `Pasang Semua Saran (${suggestions.length})`}
            </button>
          </div>
        )}
      </div>

      {/* Browse 120 Styles */}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={`Cari ${MOTION_BROLL_CATALOG.length} style B-Roll...`}
        className="h-7 w-full rounded-md border px-2 text-[11px]"
        style={{
          backgroundColor: "var(--bg-app)",
          borderColor: "var(--border)",
          color: "var(--text-primary)",
        }}
      />

      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className="rounded-full border px-2 py-0.5 text-[9px] font-semibold"
          style={{
            borderColor: category === "all" ? "var(--accent)" : "var(--border)",
            backgroundColor: category === "all" ? "var(--accent-soft)" : "transparent",
            color: category === "all" ? "var(--accent)" : "var(--text-secondary)",
          }}
        >
          Semua ({MOTION_BROLL_CATALOG.length})
        </button>
        {MOTION_BROLL_CATEGORIES.map((c) => {
          const active = category === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className="rounded-full border px-2 py-0.5 text-[9px] font-semibold"
              style={{
                borderColor: active ? "var(--accent)" : "var(--border)",
                backgroundColor: active ? "var(--accent-soft)" : "transparent",
                color: active ? "var(--accent)" : "var(--text-secondary)",
              }}
            >
              {c.label}
            </button>
          );
        })}
      </div>

      <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
        {filtered.map((tpl) => {
          const active = selectedId === tpl.id;
          return (
            <button
              key={tpl.id}
              type="button"
              data-testid={`broll-tpl-${tpl.id}`}
              onClick={() => {
                setSelectedId(tpl.id);
                setHeadline(tpl.defaultHeadline);
                setSubtext(tpl.defaultSubtext);
                setMetric(tpl.defaultMetric);
                setDurationSec(tpl.defaultDurationSec);
              }}
              className="flex flex-col gap-1 rounded-md border p-1.5 text-left hover:bg-[var(--bg-hover)]"
              style={{
                borderColor: active ? "var(--accent)" : "var(--border)",
                backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elevated)",
              }}
            >
              <div
                className="flex h-6 w-full items-center justify-between rounded px-1.5"
                style={{ backgroundColor: tpl.palette.bg }}
              >
                <span className="truncate text-[9px] font-bold" style={{ color: tpl.palette.text }}>
                  {tpl.defaultMetric}
                </span>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: tpl.palette.primary }}
                  aria-hidden="true"
                />
              </div>
              <span
                className="truncate text-[10px] font-semibold leading-tight"
                style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
              >
                {tpl.name}
              </span>
              <span className="text-[8px] uppercase" style={{ color: "var(--text-muted)" }}>
                {tpl.category.split("-")[0]} | {tpl.motionStyle}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CreatorStylesAndPolishTab() {
  const project = useEditorStore((s) => s.history.present);
  const myStyles = useEditorStore((s) => s.myStyles);
  const saveCurrentAsMyStyle = useEditorStore((s) => s.saveCurrentAsMyStyle);
  const deleteMyStyle = useEditorStore((s) => s.deleteMyStyle);
  const applyMyStyle = useEditorStore((s) => s.applyMyStyle);
  const musicBeatTicks = useEditorStore((s) => s.musicBeatTicks);
  const musicBpm = useEditorStore((s) => s.musicBpm);
  const detectMusicBeats = useEditorStore((s) => s.detectMusicBeats);
  const clearMusicBeats = useEditorStore((s) => s.clearMusicBeats);
  const importAssetAtStart = useEditorStore((s) => s.importAssetAtStart);
  const setToast = useEditorStore((s) => s.setToast);

  const [newStyleName, setNewStyleName] = useState("");
  const [selectedStyleId, setSelectedStyleId] = useState(myStyles[0]?.id ?? "");
  const [includeBroll, setIncludeBroll] = useState(true);
  const [polishing, setPolishing] = useState(false);
  const [detectingBeats, setDetectingBeats] = useState(false);

  const handleAutoPolish = async () => {
    const targetStyle = myStyles.find((s) => s.id === selectedStyleId) ?? myStyles[0];
    if (!targetStyle) return;
    setPolishing(true);
    try {
      applyMyStyle(targetStyle.id);
      if (includeBroll) {
        const sugs = suggestMotionBrollFromTranscript(useEditorStore.getState().history.present, 2);
        const dims = getBrollBakeDimensions(project.settings.aspectRatio);
        const fps = project.settings.fps === 24 || project.settings.fps === 60 ? project.settings.fps : 30;
        for (const s of sugs) {
          const tpl = MOTION_BROLL_CATALOG.find((t) => t.id === s.templateId);
          if (!tpl) continue;
          const mjpeg = await bakeMotionBrollToBlob(
            tpl,
            { headline: s.headline, subtext: s.subtext, metric: s.metric, items: s.items },
            { width: dims.width, height: dims.height, fps, durationSec: ticksToSeconds(s.durationTicks) }
          );
          const baked = await bakeMotionBrollVideo(mjpeg, fps, `B-Roll: ${tpl.name}`);
          importAssetAtStart(baked.asset, baked.peaks, "v2-overlay", s.startTicks);
        }
      }
      setToast({
        kind: "success",
        text: `Auto Polish "${targetStyle.name}" selesai diterapkan!`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Auto Polish gagal.",
      });
    } finally {
      setPolishing(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="creator-styles-panel">
      {/* 1-Klik Auto Polish */}
      <div
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--accent)" }}
      >
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Wand2 className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} aria-hidden="true" />
          <span>1-Klik Auto Polish</span>
        </div>
        <p className="text-[10px] leading-snug" style={{ color: "var(--text-secondary)" }}>
          Otomatis aktifkan Caption, Transisi + SFX CC0, Color Look, Efek, dan saran B-Roll sesuai preset pilihan.
        </p>
        <select
          aria-label="Pilih preset Auto Polish"
          value={selectedStyleId}
          onChange={(e) => setSelectedStyleId(e.target.value)}
          className="h-8 w-full rounded border px-2 text-[11px]"
          style={{
            backgroundColor: "var(--bg-app)",
            borderColor: "var(--border)",
            color: "var(--text-primary)",
          }}
        >
          {myStyles.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
        <label className="flex items-center justify-between text-[10px]">
          <span>Sertakan Auto Motion B-Roll (maks 2)</span>
          <input
            type="checkbox"
            checked={includeBroll}
            onChange={(e) => setIncludeBroll(e.target.checked)}
            className="accent-[var(--accent)]"
          />
        </label>
        <button
          type="button"
          data-testid="auto-polish-btn"
          disabled={polishing}
          onClick={() => void handleAutoPolish()}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-xs font-bold hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
        >
          <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{polishing ? "Memproses Auto Polish..." : "Jalankan Auto Polish"}</span>
        </button>
      </div>

      {/* Auto-Beat Sync Musik */}
      <div
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between text-xs font-bold">
          <span className="inline-flex items-center gap-1.5">
            <Music className="h-3.5 w-3.5" style={{ color: "#FFB703" }} aria-hidden="true" />
            <span>Auto-Beat Sync Musik</span>
          </span>
          {musicBpm && (
            <span className="rounded px-1.5 py-0.5 font-mono text-[10px]" style={{ backgroundColor: "var(--warning-soft)", color: "var(--warning)" }}>
              {musicBpm} BPM
            </span>
          )}
        </div>
        <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
          Deteksi ketukan musik lokal di track A2 Musik dan pasang marker diamond kuning di ruler timeline untuk snapping.
        </p>
        <div className="flex gap-1.5">
          <button
            type="button"
            data-testid="detect-beats-btn"
            disabled={detectingBeats}
            onClick={() => {
              setDetectingBeats(true);
              void detectMusicBeats().finally(() => setDetectingBeats(false));
            }}
            className="h-8 flex-1 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-50"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            {detectingBeats ? "Menganalisis..." : "Deteksi Beat"}
          </button>
          {musicBeatTicks.length > 0 && (
            <button
              type="button"
              onClick={clearMusicBeats}
              className="h-8 rounded border px-2.5 text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
              style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
            >
              Hapus ({musicBeatTicks.length})
            </button>
          )}
        </div>
      </div>

      {/* Preset Gaya Saya */}
      <div
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <p className="text-xs font-bold">Preset Gaya Saya</p>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={newStyleName}
            onChange={(e) => setNewStyleName(e.target.value)}
            placeholder="Nama gaya baru..."
            className="h-7 min-w-0 flex-1 rounded border px-2 text-[11px]"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          />
          <button
            type="button"
            data-testid="save-my-style-btn"
            onClick={() => {
              saveCurrentAsMyStyle(newStyleName);
              setNewStyleName("");
            }}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded border px-2 text-[10px] font-bold hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
          >
            <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
            <span>Simpan</span>
          </button>
        </div>

        <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
          {myStyles.map((st) => (
            <div
              key={st.id}
              className="flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-[11px]"
              style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
            >
              <div className="min-w-0">
                <p className="truncate font-semibold">{st.name}</p>
                <p className="truncate text-[9px]" style={{ color: "var(--text-muted)" }}>
                  {st.captionStyleId} | {st.transitionType} | {st.colorLookId}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => applyMyStyle(st.id)}
                  className="rounded border px-2 py-0.5 text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                >
                  Pakai
                </button>
                {!st.builtIn && (
                  <button
                    type="button"
                    aria-label={`Hapus preset ${st.name}`}
                    onClick={() => deleteMyStyle(st.id)}
                    className="rounded p-1 hover:bg-[var(--danger-soft)]"
                    style={{ color: "var(--danger)" }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
