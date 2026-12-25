import React, { useRef, useState } from "react";
import {
  COLOR_LOOK_PRESETS,
  ColorLookId,
  computeTimelineDurationTicks,
  createDefaultChromaKey,
  createDefaultColorGrade,
  createDefaultMotion,
  createDefaultVideoFx,
  getDefaultSfxIdForTransition,
  MOTION_PRESET_CATALOG,
  PARTICLE_PRESET_CATALOG,
  secondsToTicks,
  SPECTRUM_PRESET_CATALOG,
  ticksToSeconds,
  TimelineClip,
  TRANSITION_CATALOG,
  TransitionCategory,
  TransitionType,
  VIDEO_FX_CATALOG,
} from "@editah/core";
import { Activity, Film, Layers, Palette, Snowflake, Sparkles, Trash2, Upload, Volume2, Wand2 } from "lucide-react";
import { uploadCubeLut, uploadMediaFile } from "../api/engineClient";
import { useEditorStore } from "../store/useEditorStore";
import { ColorCurveEditor } from "./ColorCurveEditor";
import { CreatorStylesAndPolishTab, MotionBrollTab } from "./MotionBrollPanel";

type FxSubTab = "transitions" | "fx" | "color" | "broll" | "gaya" | "spectrum" | "particles";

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
  const addSpectrum = useEditorStore((s) => s.addSpectrum);
  const updateSpectrum = useEditorStore((s) => s.updateSpectrum);
  const removeSpectrum = useEditorStore((s) => s.removeSpectrum);
  const addParticle = useEditorStore((s) => s.addParticle);
  const updateParticle = useEditorStore((s) => s.updateParticle);
  const removeParticle = useEditorStore((s) => s.removeParticle);
  const importAsset = useEditorStore((s) => s.importAsset);
  const setToast = useEditorStore((s) => s.setToast);

  const [subTab, setSubTab] = useState<FxSubTab>("transitions");
  const [selectedTransition, setSelectedTransition] = useState<TransitionType>("smoothleft");
  const [transitionDur, setTransitionDur] = useState(0.35);
  const [transCategory, setTransCategory] = useState<"all" | TransitionCategory>("all");
  const [transQuery, setTransQuery] = useState("");
  const [autoSfxEnabled, setAutoSfxEnabled] = useState(true);
  const [sfxOverride, setSfxOverride] = useState<string>("auto");
  const [busy, setBusy] = useState(false);
  const [logoTargetId, setLogoTargetId] = useState<string | null>(null);
  const lutInputRef = useRef<HTMLInputElement>(null);
  const specLogoInputRef = useRef<HTMLInputElement>(null);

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
      className="grid grid-cols-4 gap-0.5 rounded-md border p-0.5"
      style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
    >
      {(
        [
          { id: "transitions" as const, label: "Transisi", icon: Layers },
          { id: "fx" as const, label: "Efek", icon: Sparkles },
          { id: "color" as const, label: "Warna", icon: Palette },
          { id: "broll" as const, label: "B-Roll", icon: Film },
          { id: "gaya" as const, label: "Gaya", icon: Wand2 },
          { id: "spectrum" as const, label: "Spectrum", icon: Activity },
          { id: "particles" as const, label: "Partikel", icon: Snowflake },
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
            className="flex h-9 flex-col items-center justify-center gap-0.5 rounded text-[9px] font-semibold transition-colors"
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

      {subTab === "spectrum" && (
        <div data-testid="spectrum-panel" className="space-y-2.5">
          <input
            ref={specLogoInputRef}
            type="file"
            accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file || !logoTargetId) return;
              try {
                const { asset, peaks } = await uploadMediaFile(file);
                importAsset(asset, peaks, false);
                updateSpectrum(logoTargetId, { centerLogoAssetId: asset.id });
                setToast({ kind: "success", text: `Logo "${asset.name}" dipasang di tengah spectrum.` });
              } catch (err) {
                setToast({
                  kind: "error",
                  text: err instanceof Error ? err.message : "Gagal unggah logo.",
                });
              } finally {
                setLogoTargetId(null);
              }
            }}
          />
          <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
            16 preset audio visualizer reaktif FFT (preview 60 FPS + render native FFmpeg).
          </p>
          <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
            {SPECTRUM_PRESET_CATALOG.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`spectrum-preset-${p.id}`}
                onClick={() => {
                  const totalSec = ticksToSeconds(computeTimelineDurationTicks(project));
                  const defaultDur = totalSec > 1 ? Math.max(2, Math.min(12, totalSec)) : 6;
                  addSpectrum({
                    presetId: p.id,
                    label: p.name,
                    startTicks: playheadTicks,
                    durationTicks: secondsToTicks(defaultDur),
                    x: 0,
                    y: p.defaultY,
                    widthPct: p.defaultWidthPct,
                    heightPct: p.defaultHeightPct,
                    primaryColor: p.primaryColor,
                    secondaryColor: p.secondaryColor,
                    opacity: 0.95,
                    sensitivity: 1.0,
                    barCount: p.defaultBarCount,
                  });
                  setToast({ kind: "success", text: `Visualizer "${p.name}" ditambahkan.` });
                }}
                className="flex flex-col items-start gap-1 rounded-md border p-2 text-left hover:border-[var(--accent)]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span
                    className="h-2 w-8 rounded-full"
                    style={{
                      background: `linear-gradient(90deg, ${p.primaryColor}, ${p.secondaryColor})`,
                    }}
                  />
                  {p.supportsLogo && (
                    <span className="text-[8px] font-bold" style={{ color: "var(--accent)" }}>
                      +logo
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-semibold truncate w-full">{p.name}</span>
              </button>
            ))}
          </div>

          {(project.spectrumLayers ?? []).length > 0 && (
            <div className="space-y-2 border-t pt-2" style={{ borderColor: "var(--border)" }}>
              <span className="block text-[10px] font-bold">
                Spectrum Aktif ({(project.spectrumLayers ?? []).length})
              </span>
              {(project.spectrumLayers ?? []).map((spec) => {
                const meta = SPECTRUM_PRESET_CATALOG.find((p) => p.id === spec.presetId);
                return (
                  <div
                    key={spec.id}
                    className="rounded border p-2 space-y-1.5 text-[10px]"
                    style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold truncate">{spec.label}</span>
                      <button
                        type="button"
                        aria-label="Hapus spectrum"
                        onClick={() => removeSpectrum(spec.id)}
                        style={{ color: "var(--danger)" }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 items-center">
                      <label className="flex items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>C1</span>
                        <input
                          type="color"
                          value={spec.primaryColor}
                          onChange={(e) => updateSpectrum(spec.id, { primaryColor: e.target.value })}
                          className="h-5 w-6 rounded border-0 bg-transparent p-0"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>C2</span>
                        <input
                          type="color"
                          value={spec.secondaryColor}
                          onChange={(e) => updateSpectrum(spec.id, { secondaryColor: e.target.value })}
                          className="h-5 w-6 rounded border-0 bg-transparent p-0"
                        />
                      </label>
                      <input
                        type="number"
                        aria-label="Durasi spectrum (detik)"
                        min={1}
                        max={120}
                        step={0.5}
                        value={Number(ticksToSeconds(spec.durationTicks).toFixed(1))}
                        onChange={(e) =>
                          updateSpectrum(spec.id, {
                            durationTicks: secondsToTicks(Math.max(1, Number(e.target.value) || 4)),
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
                        <span style={{ color: "var(--text-muted)" }}>Y</span>
                        <input
                          type="range"
                          min={-0.8}
                          max={0.8}
                          step={0.05}
                          value={spec.y}
                          onChange={(e) => updateSpectrum(spec.id, { y: Number(e.target.value) })}
                          className="flex-1 accent-[var(--accent)]"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>Lbr</span>
                        <input
                          type="range"
                          min={20}
                          max={100}
                          step={2}
                          value={spec.widthPct}
                          onChange={(e) => updateSpectrum(spec.id, { widthPct: Number(e.target.value) })}
                          className="flex-1 accent-[var(--accent)]"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>Tgg</span>
                        <input
                          type="range"
                          min={10}
                          max={70}
                          step={2}
                          value={spec.heightPct}
                          onChange={(e) => updateSpectrum(spec.id, { heightPct: Number(e.target.value) })}
                          className="flex-1 accent-[var(--accent)]"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        <span style={{ color: "var(--text-muted)" }}>Sens</span>
                        <input
                          type="range"
                          min={0.4}
                          max={2.5}
                          step={0.1}
                          value={spec.sensitivity}
                          onChange={(e) => updateSpectrum(spec.id, { sensitivity: Number(e.target.value) })}
                          className="flex-1 accent-[var(--accent)]"
                        />
                      </label>
                    </div>
                    {meta?.supportsLogo && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoTargetId(spec.id);
                          specLogoInputRef.current?.click();
                        }}
                        className="flex h-6 w-full items-center justify-center gap-1 rounded border text-[9px] font-semibold hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                      >
                        <Upload className="h-2.5 w-2.5" />
                        <span>{spec.centerLogoAssetId ? "Ganti Logo Tengah" : "Upload Logo Tengah"}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === "particles" && (
        <div data-testid="particles-panel" className="space-y-2.5">
          <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
            20 preset partikel loop mulus (preview Canvas2D + alpha `.mov` di export FFmpeg).
          </p>
          <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
            {PARTICLE_PRESET_CATALOG.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`particle-preset-${p.id}`}
                onClick={() => {
                  const totalSec = ticksToSeconds(computeTimelineDurationTicks(project));
                  const defaultDur = totalSec > 1 ? Math.max(2, Math.min(12, totalSec)) : 6;
                  addParticle({
                    presetId: p.id,
                    label: p.name,
                    startTicks: playheadTicks,
                    durationTicks: secondsToTicks(defaultDur),
                    density: 1.0,
                    speed: 1.0,
                    size: 1.0,
                    opacity: 0.85,
                  });
                  setToast({ kind: "success", text: `Partikel "${p.name}" ditambahkan.` });
                }}
                className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-left hover:border-[var(--accent)]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border)",
                }}
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-full border border-white/25"
                  style={{ backgroundColor: p.colors[0] }}
                />
                <span className="text-[10px] font-semibold truncate">{p.name}</span>
              </button>
            ))}
          </div>

          {(project.particleLayers ?? []).length > 0 && (
            <div className="space-y-2 border-t pt-2" style={{ borderColor: "var(--border)" }}>
              <span className="block text-[10px] font-bold">
                Partikel Aktif ({(project.particleLayers ?? []).length})
              </span>
              {(project.particleLayers ?? []).map((ptcl) => (
                <div
                  key={ptcl.id}
                  className="rounded border p-2 space-y-1.5 text-[10px]"
                  style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold truncate">{ptcl.label}</span>
                    <button
                      type="button"
                      aria-label="Hapus partikel"
                      onClick={() => removeParticle(ptcl.id)}
                      style={{ color: "var(--danger)" }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[9px]">
                    <label className="flex items-center gap-1">
                      <span style={{ color: "var(--text-muted)" }}>Padat</span>
                      <input
                        type="range"
                        min={0.2}
                        max={2.0}
                        step={0.1}
                        value={ptcl.density}
                        onChange={(e) => updateParticle(ptcl.id, { density: Number(e.target.value) })}
                        className="flex-1 accent-[var(--accent)]"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span style={{ color: "var(--text-muted)" }}>Cpt</span>
                      <input
                        type="range"
                        min={0.3}
                        max={2.5}
                        step={0.1}
                        value={ptcl.speed}
                        onChange={(e) => updateParticle(ptcl.id, { speed: Number(e.target.value) })}
                        className="flex-1 accent-[var(--accent)]"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span style={{ color: "var(--text-muted)" }}>Ukr</span>
                      <input
                        type="range"
                        min={0.5}
                        max={2.2}
                        step={0.1}
                        value={ptcl.size}
                        onChange={(e) => updateParticle(ptcl.id, { size: Number(e.target.value) })}
                        className="flex-1 accent-[var(--accent)]"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      <span style={{ color: "var(--text-muted)" }}>Opac</span>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={ptcl.opacity}
                        onChange={(e) => updateParticle(ptcl.id, { opacity: Number(e.target.value) })}
                        className="flex-1 accent-[var(--accent)]"
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[9px]">
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={Boolean(ptcl.colorOverride)}
                        onChange={(e) =>
                          updateParticle(ptcl.id, {
                            colorOverride: e.target.checked ? "#FFFFFF" : undefined,
                          })
                        }
                        className="h-3 w-3 accent-[var(--accent)]"
                      />
                      <span style={{ color: "var(--text-muted)" }}>Warna kustom</span>
                    </label>
                    {ptcl.colorOverride && (
                      <input
                        type="color"
                        value={ptcl.colorOverride}
                        onChange={(e) => updateParticle(ptcl.id, { colorOverride: e.target.value })}
                        className="h-5 w-6 rounded border-0 bg-transparent p-0"
                      />
                    )}
                    <input
                      type="number"
                      aria-label="Durasi partikel (detik)"
                      min={1}
                      max={120}
                      step={0.5}
                      value={Number(ticksToSeconds(ptcl.durationTicks).toFixed(1))}
                      onChange={(e) =>
                        updateParticle(ptcl.id, {
                          durationTicks: secondsToTicks(Math.max(1, Number(e.target.value) || 4)),
                        })
                      }
                      className="h-6 w-14 rounded border px-1 font-mono text-[10px]"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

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
                      className="flex w-full items-center justify-between gap-1 text-[11px] font-semibold"
                      style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                    >
                      <span className="truncate">{item.name}</span>
                      {item.id.startsWith("beat-") && (
                        <span
                          className="shrink-0 rounded px-1 text-[8px] font-bold"
                          style={{
                            backgroundColor: "var(--warning-soft)",
                            color: "var(--warning)",
                          }}
                        >
                          Beat
                        </span>
                      )}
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

          <ColorCurveEditor clip={targetClip} />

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
