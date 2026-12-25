import React, { useEffect, useRef, useState } from "react";
import {
  createDefaultAudioRack,
  createDefaultMasterGraphicEq,
  EqBandConfig,
  ESSENTIAL_SOUND_PRESETS,
  MASTER_EQ_FREQS,
  MASTER_EQ_PRESETS,
  MasterEqPresetId,
} from "@editah/core";
import { ChevronDown, ChevronRight, Headphones, RotateCcw } from "lucide-react";
import { AudioTelemetry, webAudioEngine } from "../audio/webAudioEngine";
import { useEditorStore } from "../store/useEditorStore";

const EQ_MIN_FREQ = 25;
const EQ_MAX_FREQ = 18000;
const EQ_MIN_DB = -15;
const EQ_MAX_DB = 15;

function freqToX(freqHz: number, width: number): number {
  const safe = Math.min(EQ_MAX_FREQ, Math.max(EQ_MIN_FREQ, freqHz));
  const logMin = Math.log10(EQ_MIN_FREQ);
  const logMax = Math.log10(EQ_MAX_FREQ);
  return ((Math.log10(safe) - logMin) / (logMax - logMin)) * width;
}

function xToFreq(x: number, width: number): number {
  const ratio = Math.min(1, Math.max(0, x / Math.max(1, width)));
  const logMin = Math.log10(EQ_MIN_FREQ);
  const logMax = Math.log10(EQ_MAX_FREQ);
  return Math.round(Math.pow(10, logMin + ratio * (logMax - logMin)));
}

function dbToY(db: number, height: number): number {
  const safe = Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, db));
  return ((EQ_MAX_DB - safe) / (EQ_MAX_DB - EQ_MIN_DB)) * height;
}

function yToDb(y: number, height: number): number {
  const ratio = Math.min(1, Math.max(0, y / Math.max(1, height)));
  return Number((EQ_MAX_DB - ratio * (EQ_MAX_DB - EQ_MIN_DB)).toFixed(1));
}

function evaluateBandResponseDb(band: EqBandConfig, freqHz: number): number {
  if (!band.enabled) return 0;
  const f = Math.max(10, freqHz);
  const fc = Math.max(20, band.freqHz);
  if (band.type === "highpass") {
    const ratio = f / fc;
    const mag = (ratio * ratio) / Math.sqrt(1 + Math.pow(ratio, 4));
    return Math.max(-24, 20 * Math.log10(Math.max(0.001, mag)));
  }
  if (band.type === "lowpass") {
    const ratio = f / fc;
    const mag = 1 / Math.sqrt(1 + Math.pow(ratio, 4));
    return Math.max(-24, 20 * Math.log10(Math.max(0.001, mag)));
  }
  if (band.type === "highshelf") {
    const t = 1 / (1 + Math.pow(fc / f, 2.5));
    return band.gainDb * t;
  }
  // Peaking bell approximation in log-frequency space
  const octaves = Math.log2(f / fc);
  const width = 1.15 / Math.max(0.25, band.q);
  return band.gainDb * Math.exp(-Math.pow(octaves / width, 2) * 1.8);
}

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)}k` : `${Math.round(hz)}`;
}

export function ProAudioRack() {
  const project = useEditorStore((s) => s.history.present);
  const theme = useEditorStore((s) => s.theme);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const selectedAudioTrackId = useEditorStore((s) => s.selectedAudioTrackId);

  const setSelectedAudioTrackId = useEditorStore((s) => s.setSelectedAudioTrackId);
  const updateAudioRack = useEditorStore((s) => s.updateAudioRack);
  const applySoundPreset = useEditorStore((s) => s.applySoundPreset);
  const updateMasterEq = useEditorStore((s) => s.updateMasterEq);
  const applyMasterEqPresetAction = useEditorStore((s) => s.applyMasterEqPresetAction);
  const masterEq = project.settings.masterEq ?? createDefaultMasterGraphicEq();

  const audioTracks = project.tracks.filter((t) => t.kind === "audio");
  const activeTrack =
    audioTracks.find((t) => t.id === selectedAudioTrackId) ?? audioTracks[0] ?? null;
  const rack = activeTrack?.audioRack ?? createDefaultAudioRack();

  const [selectedBandId, setSelectedBandId] = useState<string>("presence");
  const [openSection, setOpenSection] = useState<"denoise" | "deesser" | "comp">("comp");
  const [telemetry, setTelemetry] = useState<AudioTelemetry>(() =>
    webAudioEngine.getTelemetry(selectedAudioTrackId)
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragBandRef = useRef<string | null>(null);

  const selectedBand =
    rack.eq.bands.find((b) => b.id === selectedBandId) ?? rack.eq.bands[0];

  // Live 30fps meter + FFT feed while playing
  useEffect(() => {
    if (!isPlaying) {
      setTelemetry(webAudioEngine.getTelemetry(selectedAudioTrackId));
      return;
    }
    let rafId = 0;
    let lastDraw = 0;
    const loop = (now: number) => {
      if (now - lastDraw >= 33) {
        lastDraw = now;
        setTelemetry(webAudioEngine.getTelemetry(selectedAudioTrackId));
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, selectedAudioTrackId]);

  // Draw interactive 5-Band Parametric EQ Canvas synced to Dark / Light theme
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = 288;
    const h = 132;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cs = getComputedStyle(document.documentElement);
    const colBg = cs.getPropertyValue("--bg-app").trim();
    const colBorder = cs.getPropertyValue("--border").trim();
    const colMuted = cs.getPropertyValue("--text-muted").trim();
    const colAccent = cs.getPropertyValue("--accent").trim();
    const colText = cs.getPropertyValue("--text-primary").trim();

    ctx.fillStyle = colBg;
    ctx.fillRect(0, 0, w, h);

    // Subtle log-frequency grid
    ctx.strokeStyle = colBorder;
    ctx.lineWidth = 1;
    ctx.font = '9px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = colMuted;
    ctx.textBaseline = "bottom";

    for (const freq of [60, 250, 1000, 4000, 12000]) {
      const x = Math.round(freqToX(freq, w)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
      ctx.fillText(formatFreq(freq), x + 2, h - 2);
    }

    // Horizontal dB lines
    for (const db of [-12, -6, 0, 6, 12]) {
      const y = Math.round(dbToY(db, h)) + 0.5;
      ctx.globalAlpha = db === 0 ? 0.9 : 0.45;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Live FFT spectrum overlay during playback
    const bins = telemetry.fftBins;
    if (bins && bins.length > 0 && isPlaying) {
      ctx.fillStyle = colAccent;
      ctx.globalAlpha = 0.16;
      const sampleRate = 48000;
      const binHz = sampleRate / (bins.length * 2);
      for (let i = 1; i < bins.length; i++) {
        const val = bins[i] / 255;
        if (val <= 0.02) continue;
        const x = freqToX(i * binHz, w);
        const barH = val * h * 0.9;
        ctx.fillRect(x, h - barH, 3, barH);
      }
      ctx.globalAlpha = 1;
    }

    // Composite EQ response curve
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const freq = xToFreq(x, w);
      let totalDb = 0;
      if (rack.eq.enabled) {
        for (const band of rack.eq.bands) {
          totalDb += evaluateBandResponseDb(band, freq);
        }
      }
      const y = dbToY(totalDb, h);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rack.eq.enabled ? colAccent : colMuted;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle fill below curve relative to 0 dB line
    const zeroY = dbToY(0, h);
    ctx.lineTo(w, zeroY);
    ctx.lineTo(0, zeroY);
    ctx.closePath();
    ctx.fillStyle = rack.eq.enabled ? colAccent : colMuted;
    ctx.globalAlpha = 0.1;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Interactive band handles
    rack.eq.bands.forEach((band, idx) => {
      const bx = freqToX(band.freqHz, w);
      const by = band.type === "highpass" ? dbToY(0, h) : dbToY(band.gainDb, h);
      const selected = band.id === selectedBandId;

      ctx.beginPath();
      ctx.arc(bx, by, selected ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = band.enabled ? (selected ? colAccent : colBg) : colBorder;
      ctx.fill();
      ctx.lineWidth = selected ? 2 : 1.5;
      ctx.strokeStyle = band.enabled ? colAccent : colMuted;
      ctx.stroke();

      ctx.fillStyle = selected ? "#0B0E11" : colText;
      ctx.font = 'bold 8px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(idx + 1), bx, by + 0.5);
    });
    ctx.textAlign = "left";
  }, [rack, selectedBandId, theme, telemetry, isPlaying]);

  if (!activeTrack) return null;

  const updateBand = (bandId: string, patch: Partial<EqBandConfig>) => {
    updateAudioRack(activeTrack.id, (prev) => ({
      ...prev,
      eq: {
        ...prev.eq,
        bands: prev.eq.bands.map((b) => (b.id === bandId ? { ...b, ...patch } : b)),
      },
    }));
  };

  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = 288 / Math.max(1, rect.width);
    const scaleY = 132 / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleEqPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getCanvasCoords(e);
    let nearestId: string | null = null;
    let nearestDist = 18;
    for (const band of rack.eq.bands) {
      const bx = freqToX(band.freqHz, 288);
      const by = band.type === "highpass" ? dbToY(0, 132) : dbToY(band.gainDb, 132);
      const d = Math.hypot(x - bx, y - by);
      if (d < nearestDist) {
        nearestDist = d;
        nearestId = band.id;
      }
    }
    if (nearestId) {
      setSelectedBandId(nearestId);
      dragBandRef.current = nearestId;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleEqPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const bandId = dragBandRef.current;
    if (!bandId) return;
    const { x, y } = getCanvasCoords(e);
    const target = rack.eq.bands.find((b) => b.id === bandId);
    if (!target) return;
    const nextFreq = xToFreq(x, 288);
    const nextGain = target.type === "highpass" ? 0 : yToDb(y, 132);
    updateBand(bandId, {
      enabled: true,
      freqHz: target.type === "highpass" ? Math.min(350, Math.max(30, nextFreq)) : nextFreq,
      gainDb: nextGain,
    });
  };

  const presetLabel =
    rack.activePresetId === "custom"
      ? "Custom"
      : ESSENTIAL_SOUND_PRESETS[rack.activePresetId]?.name ?? "Flat";

  const peakPct = Math.min(100, Math.max(0, ((telemetry.peakDb + 60) / 60) * 100));
  const grPct = Math.min(100, Math.max(0, (Math.abs(telemetry.compReductionDb) / 18) * 100));

  return (
    <div className="space-y-3" data-testid="pro-audio-rack">
      {/* Track selector + Reset */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {audioTracks.map((t) => {
            const active = t.id === activeTrack.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedAudioTrackId(t.id)}
                className="rounded px-2 py-1 text-[11px] font-semibold transition-colors"
                style={{
                  backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                {t.name}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => applySoundPreset(activeTrack.id, "flat-reset")}
          title="Reset EQ dan dinamika ke flat"
          aria-label="Reset Audio Rack"
          className="inline-flex h-7 items-center gap-1 rounded border px-2 text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
          style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Active Preset chip */}
      <div className="flex items-center justify-between text-[11px]">
        <span style={{ color: "var(--text-muted)" }}>Profil aktif</span>
        <span
          className="rounded px-2 py-0.5 font-semibold"
          style={{ backgroundColor: "var(--bg-elevated)", color: "var(--text-primary)" }}
        >
          {presetLabel}
        </span>
      </div>

      {/* 5-Band Parametric EQ Card */}
      <div
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold">5-Band Parametric EQ</span>
          <label className="flex items-center gap-1.5 text-[11px] font-medium">
            <input
              type="checkbox"
              checked={rack.eq.enabled}
              onChange={(e) =>
                updateAudioRack(activeTrack.id, (prev) => ({
                  ...prev,
                  eq: { ...prev.eq, enabled: e.target.checked },
                }))
              }
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
            <span>Aktif</span>
          </label>
        </div>

        <canvas
          ref={canvasRef}
          data-testid="parametric-eq-canvas"
          className="w-full rounded border"
          style={{
            height: "132px",
            borderColor: "var(--border)",
            cursor: "crosshair",
            display: "block",
          }}
          onPointerDown={handleEqPointerDown}
          onPointerMove={handleEqPointerMove}
          onPointerUp={() => {
            dragBandRef.current = null;
          }}
          onPointerCancel={() => {
            dragBandRef.current = null;
          }}
        />

        {/* Band pills */}
        <div className="grid grid-cols-5 gap-1">
          {rack.eq.bands.map((b, idx) => {
            const active = b.id === selectedBand?.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBandId(b.id)}
                className="rounded border py-1 text-[10px] font-semibold"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                  color: active ? "var(--accent)" : b.enabled ? "var(--text-primary)" : "var(--text-muted)",
                }}
              >
                {idx + 1} {b.label.split("-")[0]}
              </button>
            );
          })}
        </div>

        {/* Selected band sliders */}
        {selectedBand && (
          <div className="space-y-1.5 pt-1 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{selectedBand.label}</span>
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={selectedBand.enabled}
                  onChange={(e) => updateBand(selectedBand.id, { enabled: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
                <span style={{ color: "var(--text-secondary)" }}>On</span>
              </label>
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Freq</span>
                <span>{selectedBand.freqHz} Hz</span>
              </div>
              <input
                type="range"
                aria-label={`Frekuensi ${selectedBand.label}`}
                min={selectedBand.type === "highpass" ? 30 : 40}
                max={selectedBand.type === "highpass" ? 350 : 16000}
                step={selectedBand.type === "highpass" ? 5 : 10}
                value={selectedBand.freqHz}
                onChange={(e) => updateBand(selectedBand.id, { freqHz: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
            </div>

            {selectedBand.type !== "highpass" && (
              <div className="space-y-0.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span style={{ color: "var(--text-muted)" }}>Gain</span>
                  <span>
                    {selectedBand.gainDb > 0 ? `+${selectedBand.gainDb}` : selectedBand.gainDb} dB
                  </span>
                </div>
                <input
                  type="range"
                  aria-label={`Gain ${selectedBand.label}`}
                  min={-15}
                  max={15}
                  step={0.5}
                  value={selectedBand.gainDb}
                  onChange={(e) => updateBand(selectedBand.id, { gainDb: Number(e.target.value) })}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            )}

            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Q</span>
                <span>{selectedBand.q.toFixed(2)}</span>
              </div>
              <input
                type="range"
                aria-label={`Q ${selectedBand.label}`}
                min={0.3}
                max={6}
                step={0.1}
                value={selectedBand.q}
                onChange={(e) => updateBand(selectedBand.id, { q: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Collapsible DSP Module: Denoise & Noise Gate */}
      <div
        className="rounded-lg border overflow-hidden"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <button
          type="button"
          onClick={() => setOpenSection(openSection === "denoise" ? "comp" : "denoise")}
          className="flex h-9 w-full items-center justify-between px-2.5 text-xs font-bold"
        >
          <span className="flex items-center gap-1.5">
            {openSection === "denoise" ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            Denoise & Gate
          </span>
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              backgroundColor: rack.denoise.enabled ? "var(--accent-soft)" : "var(--bg-app)",
              color: rack.denoise.enabled ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            {rack.denoise.enabled ? `${rack.denoise.reductionDb} dB` : "Off"}
          </span>
        </button>

        {openSection === "denoise" && (
          <div className="space-y-2 border-t p-2.5 text-[11px]" style={{ borderColor: "var(--border)" }}>
            <label className="flex items-center justify-between font-medium">
              <span>Aktifkan Denoise (FFTDN)</span>
              <input
                type="checkbox"
                checked={rack.denoise.enabled}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    denoise: { ...p.denoise, enabled: e.target.checked },
                  }))
                }
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
            </label>
            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Reduksi Noise</span>
                <span>{rack.denoise.reductionDb} dB</span>
              </div>
              <input
                type="range"
                min={0}
                max={30}
                step={1}
                value={rack.denoise.reductionDb}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    denoise: { ...p.denoise, enabled: true, reductionDb: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[var(--accent)]"
              />
            </div>
            <label className="flex items-center justify-between font-medium pt-1">
              <span>Noise Gate</span>
              <input
                type="checkbox"
                checked={rack.denoise.gateEnabled}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    denoise: { ...p.denoise, gateEnabled: e.target.checked },
                  }))
                }
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
            </label>
            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Gate Threshold</span>
                <span>{rack.denoise.gateThresholdDb} dB</span>
              </div>
              <input
                type="range"
                min={-60}
                max={-12}
                step={1}
                value={rack.denoise.gateThresholdDb}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    denoise: { ...p.denoise, gateThresholdDb: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[var(--accent)]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Collapsible DSP Module: De-Esser */}
      <div
        className="rounded-lg border overflow-hidden"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <button
          type="button"
          onClick={() => setOpenSection(openSection === "deesser" ? "comp" : "deesser")}
          className="flex h-9 w-full items-center justify-between px-2.5 text-xs font-bold"
        >
          <span className="flex items-center gap-1.5">
            {openSection === "deesser" ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            De-Esser
          </span>
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              backgroundColor: rack.deEsser.enabled ? "var(--accent-soft)" : "var(--bg-app)",
              color: rack.deEsser.enabled ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            {rack.deEsser.enabled ? `${Math.round(rack.deEsser.intensity * 100)}%` : "Off"}
          </span>
        </button>

        {openSection === "deesser" && (
          <div className="space-y-2 border-t p-2.5 text-[11px]" style={{ borderColor: "var(--border)" }}>
            <label className="flex items-center justify-between font-medium">
              <span>Aktifkan De-Esser</span>
              <input
                type="checkbox"
                checked={rack.deEsser.enabled}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    deEsser: { ...p.deEsser, enabled: e.target.checked },
                  }))
                }
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
            </label>
            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Intensitas</span>
                <span>{Math.round(rack.deEsser.intensity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={rack.deEsser.intensity}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    deEsser: { ...p.deEsser, enabled: true, intensity: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[var(--accent)]"
              />
            </div>
            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Frekuensi</span>
                <span>{((4000 + rack.deEsser.frequencyNorm * 6000) / 1000).toFixed(1)} kHz</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={rack.deEsser.frequencyNorm}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    deEsser: { ...p.deEsser, frequencyNorm: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[var(--accent)]"
              />
            </div>
            <button
              type="button"
              data-testid="deesser-listen-btn"
              onClick={() =>
                updateAudioRack(activeTrack.id, (p) => ({
                  ...p,
                  deEsser: {
                    ...p.deEsser,
                    enabled: true,
                    listenSibilance: !p.deEsser.listenSibilance,
                  },
                }))
              }
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded border text-[11px] font-semibold"
              style={{
                borderColor: rack.deEsser.listenSibilance ? "var(--warning)" : "var(--border)",
                backgroundColor: rack.deEsser.listenSibilance ? "var(--warning-soft)" : "var(--bg-app)",
                color: rack.deEsser.listenSibilance ? "var(--warning)" : "var(--text-primary)",
              }}
            >
              <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{rack.deEsser.listenSibilance ? "Sibilance Solo: ON" : "Listen Sibilance"}</span>
            </button>
          </div>
        )}
      </div>

      {/* Collapsible DSP Module: Compressor */}
      <div
        className="rounded-lg border overflow-hidden"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <button
          type="button"
          onClick={() => setOpenSection(openSection === "comp" ? "denoise" : "comp")}
          className="flex h-9 w-full items-center justify-between px-2.5 text-xs font-bold"
        >
          <span className="flex items-center gap-1.5">
            {openSection === "comp" ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            Compressor
          </span>
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              backgroundColor: rack.compressor.enabled ? "var(--accent-soft)" : "var(--bg-app)",
              color: rack.compressor.enabled ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            {rack.compressor.enabled ? `${rack.compressor.ratio}:1` : "Off"}
          </span>
        </button>

        {openSection === "comp" && (
          <div className="space-y-2 border-t p-2.5 text-[11px]" style={{ borderColor: "var(--border)" }}>
            <label className="flex items-center justify-between font-medium">
              <span>Aktifkan Compressor</span>
              <input
                type="checkbox"
                checked={rack.compressor.enabled}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    compressor: { ...p.compressor, enabled: e.target.checked },
                  }))
                }
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
            </label>

            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Threshold</span>
                <span>{rack.compressor.thresholdDb} dB</span>
              </div>
              <input
                type="range"
                min={-40}
                max={0}
                step={0.5}
                value={rack.compressor.thresholdDb}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    compressor: { ...p.compressor, enabled: true, thresholdDb: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[var(--accent)]"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Ratio</span>
                <span>{rack.compressor.ratio.toFixed(1)}:1</span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                value={rack.compressor.ratio}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    compressor: { ...p.compressor, enabled: true, ratio: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[var(--accent)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-0.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span style={{ color: "var(--text-muted)" }}>Atk</span>
                  <span>{rack.compressor.attackMs}ms</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={80}
                  step={1}
                  value={rack.compressor.attackMs}
                  onChange={(e) =>
                    updateAudioRack(activeTrack.id, (p) => ({
                      ...p,
                      compressor: { ...p.compressor, attackMs: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[var(--accent)]"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span style={{ color: "var(--text-muted)" }}>Rel</span>
                  <span>{rack.compressor.releaseMs}ms</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={500}
                  step={10}
                  value={rack.compressor.releaseMs}
                  onChange={(e) =>
                    updateAudioRack(activeTrack.id, (p) => ({
                      ...p,
                      compressor: { ...p.compressor, releaseMs: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Makeup Gain</span>
                <span>+{rack.compressor.makeupDb} dB</span>
              </div>
              <input
                type="range"
                min={0}
                max={12}
                step={0.5}
                value={rack.compressor.makeupDb}
                onChange={(e) =>
                  updateAudioRack(activeTrack.id, (p) => ({
                    ...p,
                    compressor: { ...p.compressor, enabled: true, makeupDb: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[var(--accent)]"
              />
            </div>

            {/* Live Gain Reduction Bar */}
            <div className="space-y-0.5 pt-1">
              <div className="flex justify-between font-mono text-[10px] tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>Gain Reduction</span>
                <span>{telemetry.compReductionDb.toFixed(1)} dB</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--bg-app)" }}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${grPct}%`, backgroundColor: "var(--warning)" }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 12-Band Master Graphic EQ (16 Presets, Live Web Audio + FFmpeg Export) */}
      <div
        data-testid="master-12band-eq-card"
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 text-[11px] font-bold">
            <input
              type="checkbox"
              data-testid="master-eq-enable-toggle"
              checked={masterEq.enabled}
              onChange={(e) => updateMasterEq({ enabled: e.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
            <span>12-Band Master EQ</span>
          </label>
          <button
            type="button"
            onClick={() => applyMasterEqPresetAction("flat")}
            className="text-[10px] font-semibold hover:underline"
            style={{ color: "var(--text-secondary)" }}
          >
            Reset
          </button>
        </div>

        <select
          data-testid="master-eq-preset-select"
          aria-label="Preset 12-band Master EQ"
          value={masterEq.activePresetId === "custom" ? "" : masterEq.activePresetId}
          onChange={(e) => {
            if (e.target.value) applyMasterEqPresetAction(e.target.value as MasterEqPresetId);
          }}
          className="h-7 w-full rounded border px-2 text-[11px]"
          style={{
            backgroundColor: "var(--bg-app)",
            borderColor: "var(--border)",
            color: "var(--text-primary)",
          }}
        >
          <option value="" disabled>
            Custom EQ
          </option>
          {MASTER_EQ_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <div className="flex flex-wrap gap-1">
          {(["flat", "bass-boost", "vocal", "club-remix", "podcast-pro", "lofi", "karaoke"] as MasterEqPresetId[]).map(
            (pid) => {
              const p = MASTER_EQ_PRESETS.find((x) => x.id === pid);
              if (!p) return null;
              const active = masterEq.activePresetId === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => applyMasterEqPresetAction(pid)}
                  className="rounded px-1.5 py-0.5 text-[9px] font-semibold"
                  style={{
                    backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                    color: active ? "var(--accent)" : "var(--text-secondary)",
                    border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
                  }}
                >
                  {p.name}
                </button>
              );
            }
          )}
        </div>

        <div className="space-y-0.5 text-[10px]">
          <div className="flex justify-between font-mono tabular-nums">
            <span style={{ color: "var(--text-muted)" }}>Pre-Amp Gain</span>
            <span>{masterEq.preAmpDb > 0 ? `+${masterEq.preAmpDb}` : masterEq.preAmpDb} dB</span>
          </div>
          <input
            type="range"
            min={-12}
            max={12}
            step={0.5}
            value={masterEq.preAmpDb}
            onChange={(e) =>
              updateMasterEq({
                enabled: true,
                preAmpDb: Number(e.target.value),
                activePresetId: "custom",
              })
            }
            className="w-full accent-[var(--accent)]"
          />
        </div>

        <div className="grid grid-cols-6 gap-1 pt-0.5">
          {MASTER_EQ_FREQS.map((freq, idx) => {
            const val = masterEq.bandsDb[idx] ?? 0;
            const lbl = freq >= 1000 ? `${freq / 1000}K` : `${freq}`;
            return (
              <div key={freq} className="flex flex-col items-center gap-0.5">
                <span className="font-mono text-[8px] tabular-nums" style={{ color: val !== 0 ? "var(--accent)" : "var(--text-muted)" }}>
                  {val > 0 ? `+${val}` : val}
                </span>
                <input
                  type="range"
                  aria-label={`EQ ${lbl} Hz`}
                  min={-12}
                  max={12}
                  step={0.5}
                  value={val}
                  onChange={(e) => {
                    const nextBands = [...masterEq.bandsDb];
                    nextBands[idx] = Number(e.target.value);
                    updateMasterEq({
                      enabled: true,
                      bandsDb: nextBands,
                      activePresetId: "custom",
                    });
                  }}
                  style={{
                    writingMode: "vertical-lr",
                    direction: "rtl",
                    height: "54px",
                  }}
                  className="w-4 accent-[var(--accent)]"
                />
                <span className="font-mono text-[8px]" style={{ color: "var(--text-secondary)" }}>
                  {lbl}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Master Peak / LUFS Meter Footer */}
      <div
        className="rounded-lg border p-2.5 space-y-1.5"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
          <span style={{ color: "var(--text-muted)" }}>Master Peak</span>
          <span style={{ color: telemetry.peakDb > -1 ? "var(--danger)" : "var(--text-primary)" }}>
            {telemetry.peakDb <= -59 ? "-inf" : `${telemetry.peakDb.toFixed(1)} dBFS`}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--bg-app)" }}>
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${peakPct}%`,
              backgroundColor: telemetry.peakDb > -1 ? "var(--danger)" : "var(--accent)",
            }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
          <span style={{ color: "var(--text-muted)" }}>
            LUFS: {telemetry.shortTermLufs <= -59 ? "--" : telemetry.shortTermLufs.toFixed(1)}
          </span>
          {telemetry.duckingActive && (
            <span
              className="rounded px-1.5 py-0.5 font-sans font-bold"
              style={{ backgroundColor: "var(--warning-soft)", color: "var(--warning)" }}
            >
              Auto-Duck Aktif
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
