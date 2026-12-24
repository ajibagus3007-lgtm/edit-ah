import React, { useRef, useState } from "react";
import {
  COLOR_LOOK_PRESETS,
  ColorLookId,
  createDefaultChromaKey,
  createDefaultColorGrade,
  createDefaultMotion,
  createDefaultVideoFx,
  getDefaultSfxIdForTransition,
  MOTION_PRESET_CATALOG,
  TimelineClip,
  TRANSITION_CATALOG,
  TransitionCategory,
  TransitionType,
  VIDEO_FX_CATALOG,
} from "@editah/core";
import { Film, Layers, Palette, Sparkles, Upload, Volume2, Wand2 } from "lucide-react";
import { uploadCubeLut } from "../api/engineClient";
import { useEditorStore } from "../store/useEditorStore";
import { CreatorStylesAndPolishTab, MotionBrollTab } from "./MotionBrollPanel";

type FxSubTab = "transitions" | "fx" | "color" | "broll" | "gaya";

export function CreativeFxPanel() {
  const project = useEditorStore((s) => s.history.present);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);

  const applyClipTransition = useEditorStore((s) => s.applyClipTransition);
  const applyAllTransitions = useEditorStore((s) => s.applyAllTransitions);
  const clearTransitionSfx = useEditorStore((s) => s.clearTransitionSfx);
  const sfxCatalog = useEditorStore((s) => s.sfxCatalog);
  const applyClipVideoFx = useEditorStore((s) => s.applyClipVideoFx);
  const applyClipColor = useEditorStore((s) => s.applyClipColor);
  const applyClipMotion = useEditorStore((s) => s.applyClipMotion);
  const applyClipChroma = useEditorStore((s) => s.applyClipChroma);
  const registerCustomLut = useEditorStore((s) => s.registerCustomLut);
  const setToast = useEditorStore((s) => s.setToast);

  const [subTab, setSubTab] = useState<FxSubTab>("transitions");
  const [selectedTransition, setSelectedTransition] = useState<TransitionType>("smoothleft");
  const [transitionDur, setTransitionDur] = useState(0.35);
  const [transCategory, setTransCategory] = useState<"all" | TransitionCategory>("all");
  const [transQuery, setTransQuery] = useState("");
  const [autoSfxEnabled, setAutoSfxEnabled] = useState(true);
  const [sfxOverride, setSfxOverride] = useState<string>("auto");
  const [busy, setBusy] = useState(false);
  const lutInputRef = useRef<HTMLInputElement>(null);

  const effectiveSfxId =
    sfxOverride === "auto" ? getDefaultSfxIdForTransition(selectedTransition) : sfxOverride;

  const previewSfx = (sfxId: string) => {
    const found = sfxCatalog.find((s) => s.id === sfxId);
    const fileName = found?.fileName ?? `${sfxId}.m4a`;
    const audio = new Audio(`/sfx/${encodeURIComponent(fileName)}`);
    audio.volume = 0.65;
    void audio.play().catch(() => undefined);
  };

  const filteredTransitions = TRANSITION_CATALOG.filter((item) => {
    if (transCategory !== "all" && item.category !== transCategory) return false;
    if (transQuery.trim()) {
      const q = transQuery.toLowerCase();
      return item.name.toLowerCase().includes(q) || item.type.toLowerCase().includes(q);
    }
    return true;
  });

  // Target selected video clip -> else video clip under playhead -> else first V1 clip
  const mainTrack = project.tracks.find((t) => t.role === "main");
  let targetClip: TimelineClip | null = null;
  for (const t of project.tracks) {
    const found = t.clips.find((c) => c.id === selectedClipId && c.kind !== "audio");
    if (found) {
      targetClip = found;
      break;
    }
  }
  if (!targetClip && mainTrack) {
    targetClip =
      mainTrack.clips.find(
        (c) =>
          playheadTicks >= c.timelineStartTicks &&
          playheadTicks <= c.timelineStartTicks + c.durationTicks
      ) ??
      mainTrack.clips[0] ??
      null;
  }

  const isClipDependent = subTab === "transitions" || subTab === "fx" || subTab === "color";

  const subTabBar = (
    <div
      className="grid grid-cols-5 gap-0.5 rounded-md border p-0.5"
      style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
    >
      {(
        [
          { id: "transitions" as const, label: "Transisi", icon: Layers },
          { id: "fx" as const, label: "Efek", icon: Sparkles },
          { id: "color" as const, label: "Warna", icon: Palette },
          { id: "broll" as const, label: "B-Roll", icon: Film },
          { id: "gaya" as const, label: "Gaya", icon: Wand2 },
        ]
      ).map((item) => {
        const Icon = item.icon;
        const active = subTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            data-testid={`fx-subtab-${item.id}`}
            onClick={() => setSubTab(item.id)}
            className="flex h-10 flex-col items-center justify-center gap-0.5 rounded text-[9px] font-semibold transition-colors"
            style={{
              backgroundColor: active ? "var(--accent-soft)" : "transparent",
              color: active ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <Icon className="h-3 w-3" aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  if (isClipDependent && !targetClip) {
    return (
      <div className="space-y-3" data-testid="creative-fx-panel">
        {subTabBar}
        <div
          className="rounded-lg border border-dashed p-5 text-center space-y-1.5"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-app)" }}
        >
          <p className="text-xs font-semibold">Belum ada klip video</p>
          <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Tambahkan video di tab Media untuk mengatur transisi, efek, dan warna. Tab B-Roll &amp; Gaya sudah siap dipakai langsung.
          </p>
        </div>
      </div>
    );
  }

  const fx = targetClip?.videoFx ?? createDefaultVideoFx();
  const color = targetClip?.colorGrade ?? createDefaultColorGrade();
  const motion = targetClip?.motion ?? createDefaultMotion();
  const chroma = targetClip?.chromaKey ?? createDefaultChromaKey();
  const sceneBoundaryCount = Math.max(0, (mainTrack?.clips.length ?? 0) - 1);

  const handleLutUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !targetClip) return;
    setBusy(true);
    try {
      const lut = await uploadCubeLut(file);
      registerCustomLut(lut, targetClip.id);
      setToast({ kind: "success", text: `LUT "${lut.name}" diterapkan.` });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal mengimpor file LUT.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="creative-fx-panel">
      {/* 5 clean sub-tabs */}
      {subTabBar}

      {subTab === "broll" && <MotionBrollTab />}
      {subTab === "gaya" && <CreatorStylesAndPolishTab />}

      {/* Target clip pill */}
      {isClipDependent && targetClip && (
        <div
          className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-[11px]"
          style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
        >
          <span className="shrink-0" style={{ color: "var(--text-muted)" }}>
            Target:
          </span>
          <span className="truncate font-semibold">{targetClip.label}</span>
        </div>
      )}

      {/* SUBTAB 1: TRANSISI (58 Native + Auto-SFX CC0) */}
      {subTab === "transitions" && targetClip && (
        <div className="space-y-2.5">
          <div
            className="rounded-lg border p-2.5 space-y-2"
            style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
          >
            <div className="space-y-0.5 text-[11px]">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Durasi Transisi</span>
                <span>{transitionDur.toFixed(2)}s</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1.0}
                step={0.05}
                value={transitionDur}
                onChange={(e) => setTransitionDur(Number(e.target.value))}
                className="w-full accent-[var(--accent)]"
              />
            </div>

            {/* Auto-SFX CC0 Selector */}
            <div className="space-y-1.5 rounded border p-2" style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-app)" }}>
              <label className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1">
                  <Volume2 className="h-3 w-3" style={{ color: "var(--accent)" }} aria-hidden="true" />
                  <span>Auto-SFX (CC0 Gratis)</span>
                </span>
                <input
                  type="checkbox"
                  data-testid="auto-sfx-toggle"
                  checked={autoSfxEnabled}
                  onChange={(e) => setAutoSfxEnabled(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
              </label>
              <div className="flex items-center gap-1">
                <select
                  aria-label="Pilih efek suara transisi"
                  value={sfxOverride}
                  onChange={(e) => setSfxOverride(e.target.value)}
                  className="h-7 min-w-0 flex-1 rounded border px-1.5 text-[10px]"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                >
                  <option value="auto">Otomatis ({effectiveSfxId})</option>
                  {sfxCatalog.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({s.durationSec}s)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => previewSfx(effectiveSfxId)}
                  title="Dengar preview SFX"
                  className="h-7 shrink-0 rounded border px-2 text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                >
                  Cek
                </button>
              </div>
              <p className="text-[9px] leading-snug" style={{ color: "var(--text-muted)" }}>
                Otomatis ditempatkan ke track <strong>A3 SFX</strong> tersinkron tepat di titik potong.
              </p>
            </div>

            <button
              type="button"
              data-testid="apply-all-transitions-btn"
              onClick={() =>
                applyAllTransitions(
                  { type: selectedTransition, durationSec: transitionDur },
                  {
                    autoSfx: autoSfxEnabled,
                    sfxIdOverride: sfxOverride === "auto" ? undefined : sfxOverride,
                  }
                )
              }
              className="flex h-8 w-full items-center justify-center rounded-md text-[11px] font-bold hover:opacity-90"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            >
              Terapkan ke Semua Scene ({sceneBoundaryCount})
            </button>

            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() =>
                  applyClipTransition(
                    targetClip.id,
                    { type: selectedTransition, durationSec: transitionDur },
                    {
                      autoSfx: autoSfxEnabled,
                      sfxIdOverride: sfxOverride === "auto" ? undefined : sfxOverride,
                    }
                  )
                }
                className="h-7 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
              >
                Klip Ini
              </button>
              <button
                type="button"
                onClick={clearTransitionSfx}
                className="h-7 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
              >
                Hapus SFX
              </button>
              <button
                type="button"
                onClick={() =>
                  applyAllTransitions({ type: "none", durationSec: transitionDur })
                }
                className="h-7 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
              >
                Hapus Semua
              </button>
            </div>
          </div>

          {/* Search & Category Filter */}
          <input
            type="search"
            value={transQuery}
            onChange={(e) => setTransQuery(e.target.value)}
            placeholder={`Cari ${TRANSITION_CATALOG.length} transisi...`}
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
                { id: "all", label: `Semua (${TRANSITION_CATALOG.length})` },
                { id: "halus", label: "Halus" },
                { id: "gerak", label: "Gerak" },
                { id: "wipe", label: "Wipe" },
                { id: "slice", label: "Slice" },
                { id: "dinamis", label: "Dinamis" },
              ] as const
            ).map((cat) => {
              const active = transCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setTransCategory(cat.id)}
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

          <div className="grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
            {filteredTransitions.map((item) => {
              const active = selectedTransition === item.type;
              return (
                <button
                  key={item.type}
                  type="button"
                  data-testid={`transition-${item.type}`}
                  onClick={() => {
                    setSelectedTransition(item.type);
                    setTransitionDur(item.defaultDurationSec);
                  }}
                  className="flex flex-col items-start rounded-md border px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: active ? "var(--accent)" : "var(--border)",
                    backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                  }}
                >
                  <span
                    className="text-[11px] font-semibold leading-tight"
                    style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                  >
                    {item.name}
                  </span>
                  <span className="text-[9px] capitalize" style={{ color: "var(--text-muted)" }}>
                    {item.category} | {item.defaultDurationSec}s
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTAB 2: EFEK & GERAK */}
      {subTab === "fx" && targetClip && (
        <div className="space-y-3">
          <div
            className="rounded-lg border p-2.5 space-y-2"
            style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Efek Video (CapCut FX)</span>
              <button
                type="button"
                onClick={() => applyClipVideoFx(targetClip.id, { presetId: "none" })}
                className="text-[10px] font-semibold"
                style={{ color: "var(--text-muted)" }}
              >
                Reset
              </button>
            </div>
            <div className="space-y-0.5 text-[11px]">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Intensitas</span>
                <span>{Math.round(fx.intensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={fx.intensity}
                onChange={(e) => applyClipVideoFx(targetClip.id, { intensity: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {VIDEO_FX_CATALOG.map((item) => {
                const active = fx.presetId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`videofx-${item.id}`}
                    onClick={() =>
                      applyClipVideoFx(targetClip.id, {
                        presetId: item.id,
                        intensity: item.defaultIntensity,
                      })
                    }
                    className="flex flex-col items-start rounded-md border px-2 py-1.5 text-left hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: active ? "var(--accent)" : "var(--border)",
                      backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                    }}
                  >
                    <span
                      className="text-[11px] font-semibold"
                      style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                    >
                      {item.name}
                    </span>
                    <span className="truncate w-full text-[9px]" style={{ color: "var(--text-muted)" }}>
                      {item.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Animated B-Roll Motion */}
          <div
            className="rounded-lg border p-2.5 space-y-2 text-[11px]"
            style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
          >
            <p className="text-xs font-bold">Gerak B-Roll / Kamera</p>
            <select
              aria-label="Preset gerak kamera"
              value={motion.presetId}
              onChange={(e) =>
                applyClipMotion(targetClip.id, {
                  presetId: e.target.value as typeof motion.presetId,
                })
              }
              className="h-8 w-full rounded-md border px-2 text-xs"
              style={{
                backgroundColor: "var(--bg-app)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            >
              {MOTION_PRESET_CATALOG.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.description})
                </option>
              ))}
            </select>
            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Kekuatan Gerak</span>
                <span>{Math.round(motion.intensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={motion.intensity}
                onChange={(e) => applyClipMotion(targetClip.id, { intensity: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
            </div>
          </div>

          {/* Chroma Key */}
          <div
            className="rounded-lg border p-2.5 space-y-2 text-[11px]"
            style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
          >
            <label className="flex items-center justify-between text-xs font-bold">
              <span>Chroma Key (Green Screen)</span>
              <input
                type="checkbox"
                checked={chroma.enabled}
                onChange={(e) => applyClipChroma(targetClip.id, { enabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
            </label>
            <div className="flex items-center justify-between">
              <span style={{ color: "var(--text-muted)" }}>Warna Key</span>
              <input
                type="color"
                aria-label="Warna Chroma Key"
                value={chroma.keyColor}
                onChange={(e) => applyClipChroma(targetClip.id, { keyColor: e.target.value })}
                className="h-6 w-10 cursor-pointer rounded border"
                style={{ borderColor: "var(--border)" }}
              />
            </div>
            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Similarity</span>
                <span>{chroma.similarity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.02}
                max={0.45}
                step={0.01}
                value={chroma.similarity}
                onChange={(e) => applyClipChroma(targetClip.id, { similarity: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: WARNA & LUT */}
      {subTab === "color" && targetClip && (
        <div className="space-y-3">
          <div
            className="rounded-lg border p-2.5 space-y-2"
            style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
          >
            <p className="text-xs font-bold">Color Looks (1-Klik)</p>
            <div className="grid grid-cols-1 gap-1">
              {(Object.keys(COLOR_LOOK_PRESETS) as Array<Exclude<ColorLookId, "custom">>).map(
                (lid) => {
                  const preset = COLOR_LOOK_PRESETS[lid];
                  const active = color.lookId === lid;
                  return (
                    <button
                      key={lid}
                      type="button"
                      data-testid={`color-look-${lid}`}
                      onClick={() => applyClipColor(targetClip.id, { lookId: lid })}
                      className="flex h-8 items-center justify-between rounded-md border px-2.5 text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border)",
                        backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                        color: active ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      <span>{preset.name}</span>
                      {active && <span className="text-[10px]">Aktif</span>}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div
            className="rounded-lg border p-2.5 space-y-2 text-[11px]"
            style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Fine-Tune Warna</span>
              <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                {color.lookId}
              </span>
            </div>

            {(
              [
                { key: "brightness" as const, label: "Exposure", min: -0.35, max: 0.35, step: 0.01 },
                { key: "contrast" as const, label: "Contrast", min: 0.6, max: 1.6, step: 0.02 },
                { key: "saturation" as const, label: "Saturation", min: 0, max: 1.8, step: 0.02 },
                { key: "temperature" as const, label: "Warmth / Temp", min: -0.8, max: 0.8, step: 0.02 },
                { key: "tint" as const, label: "Tint", min: -0.6, max: 0.6, step: 0.02 },
              ]
            ).map((row) => (
              <div key={row.key} className="space-y-0.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span style={{ color: "var(--text-muted)" }}>{row.label}</span>
                  <span>{color[row.key].toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  aria-label={row.label}
                  min={row.min}
                  max={row.max}
                  step={row.step}
                  value={color[row.key]}
                  onChange={(e) => applyClipColor(targetClip.id, { [row.key]: Number(e.target.value) })}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            ))}
          </div>

          <div
            className="rounded-lg border p-2.5 space-y-2 text-[11px]"
            style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
          >
            <p className="text-xs font-bold">3D LUT (.cube)</p>
            {project.customLuts.length > 0 && (
              <select
                value={color.lutFileName ?? ""}
                onChange={(e) =>
                  applyClipColor(targetClip.id, {
                    lutFileName: e.target.value || undefined,
                  })
                }
                className="h-8 w-full rounded border px-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-app)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <option value="">Tanpa LUT</option>
                {project.customLuts.map((lut) => (
                  <option key={lut.id} value={lut.fileName}>
                    {lut.name}
                  </option>
                ))}
              </select>
            )}
            <input
              ref={lutInputRef}
              type="file"
              accept=".cube"
              onChange={(e) => void handleLutUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              data-testid="import-lut-btn"
              disabled={busy}
              onClick={() => lutInputRef.current?.click()}
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
              style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>{busy ? "Mengimpor..." : "Import LUT .cube"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
