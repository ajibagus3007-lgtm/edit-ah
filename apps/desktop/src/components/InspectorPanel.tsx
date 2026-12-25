import { useState } from "react";
import {
  AudioChannelMode,
  buildActiveCaptionBeats,
  ClipFitMode,
  COLOR_LOOK_PRESETS,
  ColorLookId,
  computeTimelineDurationTicks,
  createDefaultChromaKey,
  createDefaultColorGrade,
  createDefaultMotion,
  createDefaultVideoFx,
  createPresetPolygonMask,
  evaluateTransformAtOffset,
  formatTimecode,
  KeyframeEasing,
  MOTION_PRESET_CATALOG,
  ticksToSeconds,
  TRANSITION_CATALOG,
  TransitionType,
  VIDEO_FX_CATALOG,
} from "@editah/core";
import {
  ClipboardCopy,
  ClipboardPaste,
  Diamond,
  FlipHorizontal2,
  FlipVertical2,
  Link2,
  Link2Off,
  Plus,
  Scissors,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { ColorCurveEditor } from "./ColorCurveEditor";
import { ProAudioRack } from "./ProAudioRack";

type InspectorTab = "gerak" | "animasi" | "speed" | "tampilan" | "suara";

export function InspectorPanel({
  layoutMode = "center-preview",
}: {
  layoutMode?: "center-preview" | "right-preview";
} = {}) {
  const project = useEditorStore((s) => s.history.present);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const rightPanelTab = useEditorStore((s) => s.rightPanelTab);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);
  const copiedKeyframes = useEditorStore((s) => s.copiedKeyframes);

  const setRightPanelTab = useEditorStore((s) => s.setRightPanelTab);
  const openAudioRackForTrack = useEditorStore((s) => s.openAudioRackForTrack);
  const updateClip = useEditorStore((s) => s.updateClip);
  const updateSettings = useEditorStore((s) => s.updateSettings);
  const removeClip = useEditorStore((s) => s.removeClip);
  const toggleLinkSelected = useEditorStore((s) => s.toggleLinkSelected);
  const splitSelectedOrAtPlayhead = useEditorStore((s) => s.splitSelectedOrAtPlayhead);
  const upsertAudioKeyframe = useEditorStore((s) => s.upsertAudioKeyframe);
  const removeAudioKeyframe = useEditorStore((s) => s.removeAudioKeyframe);
  const upsertTransformKeyframe = useEditorStore((s) => s.upsertTransformKeyframe);
  const removeTransformKeyframe = useEditorStore((s) => s.removeTransformKeyframe);
  const copyClipKeyframes = useEditorStore((s) => s.copyClipKeyframes);
  const pasteClipKeyframes = useEditorStore((s) => s.pasteClipKeyframes);
  const applyClipMotion = useEditorStore((s) => s.applyClipMotion);
  const applyClipTransition = useEditorStore((s) => s.applyClipTransition);
  const applyClipColor = useEditorStore((s) => s.applyClipColor);
  const applyClipVideoFx = useEditorStore((s) => s.applyClipVideoFx);
  const applyClipChroma = useEditorStore((s) => s.applyClipChroma);
  const applyClipPolygonMask = useEditorStore((s) => s.applyClipPolygonMask);
  const maskEditMode = useEditorStore((s) => s.maskEditMode);
  const setMaskEditMode = useEditorStore((s) => s.setMaskEditMode);
  const setPlayheadTicks = useEditorStore((s) => s.setPlayheadTicks);

  const [tab, setTab] = useState<InspectorTab>("gerak");
  const [kfEasing, setKfEasing] = useState<KeyframeEasing>("ease-out");

  let selectedClip = null;
  let selectedTrackId = "a1-dialogue";
  for (const track of project.tracks) {
    const found = track.clips.find((c) => c.id === selectedClipId);
    if (found) {
      selectedClip = found;
      selectedTrackId = track.id;
      break;
    }
  }

  const activeTab: InspectorTab = selectedClip?.kind === "audio" ? "suara" : tab;

  const relClipOffset = selectedClip
    ? Math.max(0, Math.min(selectedClip.durationTicks, playheadTicks - selectedClip.timelineStartTicks))
    : 0;
  const clipKfs = selectedClip?.transform.keyframes ?? [];
  const kfAtPlayhead = selectedClip
    ? clipKfs.find((k) => Math.abs(k.offsetTicks - relClipOffset) <= 4000) ?? null
    : null;
  const liveTf = selectedClip
    ? evaluateTransformAtOffset(selectedClip.transform, relClipOffset)
    : { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

  const applyTransformField = (
    field: "x" | "y" | "scale" | "rotation" | "opacity",
    value: number
  ) => {
    if (!selectedClip) return;
    if (kfAtPlayhead) {
      upsertTransformKeyframe(
        selectedClip.id,
        kfAtPlayhead.offsetTicks,
        { [field]: value },
        kfAtPlayhead.easing
      );
      return;
    }
    updateClip(selectedClip.id, { transform: { [field]: value } });
  };

  const toggleTransformKfAtPlayhead = (field: "x" | "y" | "scale" | "rotation" | "opacity") => {
    if (!selectedClip) return;
    if (kfAtPlayhead) {
      removeTransformKeyframe(selectedClip.id, kfAtPlayhead.id);
      return;
    }
    upsertTransformKeyframe(
      selectedClip.id,
      relClipOffset,
      {
        x: liveTf.x,
        y: liveTf.y,
        scale: liveTf.scale,
        rotation: liveTf.rotation,
        opacity: liveTf.opacity,
        [field]: liveTf[field],
      },
      kfEasing
    );
  };

  const handleAddAudioKeyframeAtPlayhead = () => {
    if (!selectedClip) return;
    upsertAudioKeyframe(selectedClip.id, relClipOffset, selectedClip.audio.gainDb);
  };

  const motion = selectedClip?.motion ?? createDefaultMotion();
  const color = selectedClip?.colorGrade ?? createDefaultColorGrade();
  const fx = selectedClip?.videoFx ?? createDefaultVideoFx();
  const chroma = selectedClip?.chromaKey ?? createDefaultChromaKey();
  const trIn = selectedClip?.transitionIn ?? { type: "none" as TransitionType, durationSec: 0.35 };

  const asideClass =
    layoutMode === "right-preview"
      ? "flex h-full flex-1 min-w-[280px] flex-col border-t md:border-t-0 md:border-r min-h-0"
      : `flex h-full w-full ${rightPanelTab === "audio-rack" ? "md:w-[324px]" : "md:w-[292px]"} shrink-0 flex-col border-t md:border-t-0 md:border-l min-h-0`;

  return (
    <aside
      aria-label="Pengaturan dan Pro Audio Rack"
      className={asideClass}
      style={{
        backgroundColor: "var(--bg-panel)",
        borderColor: "var(--border)",
      }}
    >
      <div
        className="flex h-10 shrink-0 items-center justify-between gap-2 border-b px-2.5"
        style={{ borderColor: "var(--border)" }}
      >
        <span className="text-xs font-bold" style={{ color: "var(--text-primary)" }}>
          Pengaturan
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="right-tab-clip"
            onClick={() => setRightPanelTab("clip")}
            className="rounded px-2 py-1 text-[11px] font-bold transition-colors"
            style={{
              backgroundColor: rightPanelTab === "clip" ? "var(--accent-soft)" : "transparent",
              color: rightPanelTab === "clip" ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            Klip
          </button>
          <button
            type="button"
            data-testid="right-tab-audio-rack"
            onClick={() => setRightPanelTab("audio-rack")}
            className="rounded px-2 py-1 text-[11px] font-bold transition-colors"
            style={{
              backgroundColor:
                rightPanelTab === "audio-rack" ? "var(--accent-soft)" : "transparent",
              color: rightPanelTab === "audio-rack" ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            Audio Rack
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {rightPanelTab === "audio-rack" ? (
          <ProAudioRack />
        ) : !selectedClip ? (
          (() => {
            const totalTicks = computeTimelineDurationTicks(project);
            const videoClipCount = project.tracks
              .filter((t) => t.kind === "video")
              .reduce((acc, t) => acc + t.clips.length, 0);
            const audioClipCount = project.tracks
              .filter((t) => t.kind === "audio")
              .reduce((acc, t) => acc + t.clips.length, 0);
            const transitionCount = project.tracks
              .filter((t) => t.kind === "video")
              .reduce(
                (acc, t) =>
                  acc + t.clips.filter((c) => c.transitionIn && c.transitionIn.type !== "none").length,
                0
              );
            const captionBeatCount = buildActiveCaptionBeats(project).length;
            const overlayCount = (project.overlays ?? []).length;
            const assetCount = Object.keys(project.assets).length;
            return (
              <div data-testid="project-summary-card" className="space-y-3">
                <div
                  className="rounded-lg border p-3 space-y-1.5"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
                    Ringkasan Proyek
                  </p>
                  <p className="truncate text-xs font-bold">{project.title}</p>
                  <p className="font-mono text-[10px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {formatTimecode(totalTicks, project.settings.fps)} | {project.settings.aspectRatio} | {project.settings.fps} fps | {project.settings.targetLoudnessLufs} LUFS
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  {[
                    { label: "Klip Video", val: videoClipCount },
                    { label: "Klip Audio", val: audioClipCount },
                    { label: "Beat Caption", val: captionBeatCount },
                    { label: "Overlay Teks", val: overlayCount },
                    { label: "Transisi", val: transitionCount },
                    { label: "Aset Media", val: assetCount },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-md border px-2.5 py-2 flex items-center justify-between"
                      style={{
                        borderColor: "var(--border)",
                        backgroundColor: "var(--bg-app)",
                      }}
                    >
                      <span style={{ color: "var(--text-secondary)" }}>{item.label}</span>
                      <span className="font-mono font-bold tabular-nums">{item.val}</span>
                    </div>
                  ))}
                </div>

                <div
                  className="rounded-lg border p-2.5 space-y-1.5"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <span className="block text-[10px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Latar Canvas Global
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "black", label: "Hitam" },
                        { id: "blur", label: "Blur" },
                        { id: "color", label: "Warna" },
                      ] as const
                    ).map((bg) => {
                      const active = (project.settings.canvasBgMode ?? "black") === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() => updateSettings({ canvasBgMode: bg.id })}
                          className="h-7 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border)",
                            backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          {bg.label}
                        </button>
                      );
                    })}
                  </div>
                  {(project.settings.canvasBgMode ?? "black") === "color" && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <input
                        type="color"
                        aria-label="Warna latar canvas"
                        value={project.settings.canvasBgColor ?? "#000000"}
                        onChange={(e) => updateSettings({ canvasBgColor: e.target.value })}
                        className="h-6 w-8 cursor-pointer rounded border bg-transparent"
                        style={{ borderColor: "var(--border)" }}
                      />
                      <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                        {(project.settings.canvasBgColor ?? "#000000").toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>

                <p className="text-[11px] leading-relaxed px-1" style={{ color: "var(--text-muted)" }}>
                  Klik klip di timeline untuk mengatur Gerak, Animasi, Speed, Tampilan, atau Suara.
                </p>
              </div>
            );
          })()
        ) : (
          <>
            <div className="space-y-0.5">
              <p className="truncate text-xs font-bold">{selectedClip.label}</p>
              <p
                className="font-mono text-[10px] tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                Mulai {ticksToSeconds(selectedClip.timelineStartTicks).toFixed(2)}d | Durasi{" "}
                {ticksToSeconds(selectedClip.durationTicks).toFixed(2)}d
              </p>
            </div>

            {selectedClip.kind !== "audio" && (
              <div
                className="grid grid-cols-5 gap-0.5 rounded-md border p-0.5"
                style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
              >
                {(
                  [
                    { id: "gerak", label: "Gerak" },
                    { id: "animasi", label: "Animasi" },
                    { id: "speed", label: "Speed" },
                    { id: "tampilan", label: "Tampilan" },
                    { id: "suara", label: "Suara" },
                  ] as Array<{ id: InspectorTab; label: string }>
                ).map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`inspector-tab-${item.id}`}
                      onClick={() => setTab(item.id)}
                      className="h-7 rounded text-[10px] font-semibold transition-colors"
                      style={{
                        backgroundColor: active ? "var(--accent-soft)" : "transparent",
                        color: active ? "var(--accent)" : "var(--text-secondary)",
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* GERAK */}
            {selectedClip.kind !== "audio" && activeTab === "gerak" && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <span className="block text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    Isi bingkai
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "cover", label: "Penuh" },
                        { id: "contain", label: "Utuh" },
                        { id: "blur-bg", label: "Utuh + blur" },
                      ] as Array<{ id: ClipFitMode; label: string }>
                    ).map((opt) => {
                      const active = (selectedClip.transform.fitMode ?? "contain") === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`fit-mode-${opt.id}`}
                          onClick={() =>
                            updateClip(selectedClip.id, { transform: { fitMode: opt.id } })
                          }
                          className="h-7 rounded border px-1 text-[10px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border)",
                            backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="flip-h-btn"
                    onClick={() =>
                      updateClip(selectedClip.id, {
                        transform: { flipH: !selectedClip.transform.flipH },
                      })
                    }
                    className="flex h-7 items-center justify-center gap-1 rounded border text-[10px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: selectedClip.transform.flipH ? "var(--accent)" : "var(--border)",
                      backgroundColor: selectedClip.transform.flipH ? "var(--accent-soft)" : "var(--bg-elevated)",
                      color: selectedClip.transform.flipH ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    <FlipHorizontal2 className="h-3 w-3" aria-hidden="true" />
                    <span>Balik H</span>
                  </button>
                  <button
                    type="button"
                    data-testid="flip-v-btn"
                    onClick={() =>
                      updateClip(selectedClip.id, {
                        transform: { flipV: !selectedClip.transform.flipV },
                      })
                    }
                    className="flex h-7 items-center justify-center gap-1 rounded border text-[10px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: selectedClip.transform.flipV ? "var(--accent)" : "var(--border)",
                      backgroundColor: selectedClip.transform.flipV ? "var(--accent-soft)" : "var(--bg-elevated)",
                      color: selectedClip.transform.flipV ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    <FlipVertical2 className="h-3 w-3" aria-hidden="true" />
                    <span>Balik V</span>
                  </button>
                </div>

                {/* 9-Point Quick Anchor + Canvas Background */}
                <div className="flex items-start justify-between gap-2 rounded-lg border p-2" style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}>
                  <div className="space-y-1">
                    <span className="block text-[10px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Titik Cepat (Anchor)
                    </span>
                    <div className="grid grid-cols-3 gap-1" data-testid="quick-anchor-grid">
                      {[
                        { id: "tl", x: -0.5, y: -0.5, label: "Kiri Atas" },
                        { id: "tc", x: 0, y: -0.5, label: "Tengah Atas" },
                        { id: "tr", x: 0.5, y: -0.5, label: "Kanan Atas" },
                        { id: "ml", x: -0.5, y: 0, label: "Kiri Tengah" },
                        { id: "mc", x: 0, y: 0, label: "Tengah" },
                        { id: "mr", x: 0.5, y: 0, label: "Kanan Tengah" },
                        { id: "bl", x: -0.5, y: 0.5, label: "Kiri Bawah" },
                        { id: "bc", x: 0, y: 0.5, label: "Tengah Bawah" },
                        { id: "br", x: 0.5, y: 0.5, label: "Kanan Bawah" },
                      ].map((pt) => {
                        const isActive =
                          Math.abs(liveTf.x - pt.x) < 0.04 && Math.abs(liveTf.y - pt.y) < 0.04;
                        return (
                          <button
                            key={pt.id}
                            type="button"
                            data-testid={`anchor-${pt.id}`}
                            title={pt.label}
                            aria-label={`Anchor ${pt.label}`}
                            onClick={() => {
                              applyTransformField("x", pt.x);
                              applyTransformField("y", pt.y);
                            }}
                            className="flex h-5 w-5 items-center justify-center rounded border hover:bg-[var(--bg-hover)]"
                            style={{
                              borderColor: isActive ? "var(--accent)" : "var(--border)",
                              backgroundColor: isActive ? "var(--accent-soft)" : "var(--bg-app)",
                            }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: isActive ? "var(--accent)" : "var(--text-muted)" }}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <span className="block text-[10px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Latar Canvas
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "black", label: "Hitam" },
                          { id: "blur", label: "Blur" },
                          { id: "color", label: "Warna" },
                        ] as const
                      ).map((bg) => {
                        const active = (project.settings.canvasBgMode ?? "black") === bg.id;
                        return (
                          <button
                            key={bg.id}
                            type="button"
                            data-testid={`canvas-bg-${bg.id}`}
                            onClick={() => updateSettings({ canvasBgMode: bg.id })}
                            className="h-6 rounded border text-[9px] font-semibold hover:bg-[var(--bg-hover)]"
                            style={{
                              borderColor: active ? "var(--accent)" : "var(--border)",
                              backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                              color: active ? "var(--accent)" : "var(--text-primary)",
                            }}
                          >
                            {bg.label}
                          </button>
                        );
                      })}
                    </div>
                    {(project.settings.canvasBgMode ?? "black") === "color" && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          aria-label="Pilih warna latar canvas"
                          data-testid="canvas-bg-color-input"
                          value={project.settings.canvasBgColor ?? "#000000"}
                          onChange={(e) => updateSettings({ canvasBgColor: e.target.value })}
                          className="h-6 w-8 cursor-pointer rounded border bg-transparent"
                          style={{ borderColor: "var(--border)" }}
                        />
                        <span className="font-mono text-[10px]" style={{ color: "var(--text-muted)" }}>
                          {(project.settings.canvasBgColor ?? "#000000").toUpperCase()}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: "var(--text-secondary)" }}>Posisi X</span>
                      <div className="flex items-center gap-0.5">
                        <span className="font-mono tabular-nums">{Math.round(liveTf.x * 100)}%</span>
                        <button
                          type="button"
                          data-testid="kf-diamond-x"
                          title={kfAtPlayhead ? "Hapus keyframe di playhead" : "Tambah keyframe di playhead"}
                          aria-label="Toggle keyframe posisi X"
                          onClick={() => toggleTransformKfAtPlayhead("x")}
                          className="inline-flex h-4 w-4 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                          style={{ color: kfAtPlayhead ? "var(--accent)" : "var(--text-muted)" }}
                        >
                          <Diamond className="h-2.5 w-2.5" fill={kfAtPlayhead ? "currentColor" : "none"} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      aria-label="Posisi X klip"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={liveTf.x}
                      onChange={(e) => applyTransformField("x", Number(e.target.value))}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: "var(--text-secondary)" }}>Posisi Y</span>
                      <div className="flex items-center gap-0.5">
                        <span className="font-mono tabular-nums">{Math.round(liveTf.y * 100)}%</span>
                        <button
                          type="button"
                          data-testid="kf-diamond-y"
                          title={kfAtPlayhead ? "Hapus keyframe di playhead" : "Tambah keyframe di playhead"}
                          aria-label="Toggle keyframe posisi Y"
                          onClick={() => toggleTransformKfAtPlayhead("y")}
                          className="inline-flex h-4 w-4 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                          style={{ color: kfAtPlayhead ? "var(--accent)" : "var(--text-muted)" }}
                        >
                          <Diamond className="h-2.5 w-2.5" fill={kfAtPlayhead ? "currentColor" : "none"} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      aria-label="Posisi Y klip"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={liveTf.y}
                      onChange={(e) => applyTransformField("y", Number(e.target.value))}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Skala</span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono tabular-nums font-semibold">
                        {Math.round(liveTf.scale * 100)}%
                      </span>
                      <button
                        type="button"
                        data-testid="kf-diamond-scale"
                        title={kfAtPlayhead ? "Hapus keyframe di playhead" : "Tambah keyframe di playhead"}
                        aria-label="Toggle keyframe scale"
                        onClick={() => toggleTransformKfAtPlayhead("scale")}
                        className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                        style={{ color: kfAtPlayhead ? "var(--accent)" : "var(--text-muted)" }}
                      >
                        <Diamond className="h-3 w-3" fill={kfAtPlayhead ? "currentColor" : "none"} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Skala klip"
                    min={0.25}
                    max={3.0}
                    step={0.05}
                    value={liveTf.scale}
                    onChange={(e) => applyTransformField("scale", Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Rotasi</span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono tabular-nums font-semibold">
                        {Math.round(liveTf.rotation)}°
                      </span>
                      <button
                        type="button"
                        data-testid="kf-diamond-rotation"
                        title={kfAtPlayhead ? "Hapus keyframe di playhead" : "Tambah keyframe di playhead"}
                        aria-label="Toggle keyframe rotasi"
                        onClick={() => toggleTransformKfAtPlayhead("rotation")}
                        className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                        style={{ color: kfAtPlayhead ? "var(--accent)" : "var(--text-muted)" }}
                      >
                        <Diamond className="h-3 w-3" fill={kfAtPlayhead ? "currentColor" : "none"} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Rotasi klip"
                    min={-180}
                    max={180}
                    step={1}
                    value={liveTf.rotation}
                    onChange={(e) => applyTransformField("rotation", Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Transparansi</span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono tabular-nums font-semibold">
                        {Math.round(liveTf.opacity * 100)}%
                      </span>
                      <button
                        type="button"
                        data-testid="kf-diamond-opacity"
                        title={kfAtPlayhead ? "Hapus keyframe di playhead" : "Tambah keyframe di playhead"}
                        aria-label="Toggle keyframe opacity"
                        onClick={() => toggleTransformKfAtPlayhead("opacity")}
                        className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                        style={{ color: kfAtPlayhead ? "var(--accent)" : "var(--text-muted)" }}
                      >
                        <Diamond className="h-3 w-3" fill={kfAtPlayhead ? "currentColor" : "none"} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Opacity klip"
                    min={0}
                    max={1}
                    step={0.05}
                    value={liveTf.opacity}
                    onChange={(e) => applyTransformField("opacity", Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updateClip(selectedClip.id, {
                      transform: {
                        x: 0,
                        y: 0,
                        scale: 1,
                        rotation: 0,
                        opacity: 1,
                        fitMode: "contain",
                        flipH: false,
                        flipV: false,
                      },
                    })
                  }
                  className="flex h-7 w-full items-center justify-center rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
                >
                  Reset Transform
                </button>

                {/* Keyframe Transform Box */}
                <div
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold">Keyframe Transform</span>
                    <select
                      aria-label="Kurva easing keyframe"
                      value={kfEasing}
                      onChange={(e) => setKfEasing(e.target.value as KeyframeEasing)}
                      className="h-6 rounded border px-1 text-[10px]"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <option value="ease-out">Ease-Out</option>
                      <option value="ease-in">Ease-In</option>
                      <option value="ease-in-out">Ease-In-Out</option>
                      <option value="linear">Linear</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    data-testid="add-transform-kf-btn"
                    onClick={() => {
                      upsertTransformKeyframe(
                        selectedClip.id,
                        relClipOffset,
                        {
                          x: liveTf.x,
                          y: liveTf.y,
                          scale: liveTf.scale,
                          rotation: liveTf.rotation,
                          opacity: liveTf.opacity,
                        },
                        kfEasing
                      );
                    }}
                    className="flex h-7 w-full items-center justify-center gap-1 rounded border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>+ Keyframe di Playhead</span>
                  </button>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      data-testid="copy-kf-btn"
                      disabled={clipKfs.length === 0}
                      onClick={() => copyClipKeyframes(selectedClip.id)}
                      title="Salin semua keyframe klip ini"
                      className="flex h-6 items-center justify-center gap-1 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                    >
                      <ClipboardCopy className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Salin</span>
                    </button>
                    <button
                      type="button"
                      data-testid="paste-kf-playhead-btn"
                      disabled={!copiedKeyframes || copiedKeyframes.length === 0}
                      onClick={() => pasteClipKeyframes(selectedClip.id, "at-playhead")}
                      title="Tempel keyframe mulai dari playhead"
                      className="flex h-6 items-center justify-center gap-1 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                    >
                      <ClipboardPaste className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Di jarum</span>
                    </button>
                    <button
                      type="button"
                      data-testid="paste-kf-start-btn"
                      disabled={!copiedKeyframes || copiedKeyframes.length === 0}
                      onClick={() => pasteClipKeyframes(selectedClip.id, "from-start")}
                      title="Tempel keyframe dari awal klip"
                      className="flex h-6 items-center justify-center gap-1 rounded border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                    >
                      <ClipboardPaste className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Dari awal</span>
                    </button>
                  </div>
                  {clipKfs.length > 0 && (
                    <ul className="space-y-1 max-h-28 overflow-y-auto">
                      {clipKfs.map((kf) => (
                        <li
                          key={kf.id}
                          className="flex items-center justify-between rounded border px-2 py-1 text-[10px] font-mono"
                          style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setPlayheadTicks(selectedClip.timelineStartTicks + kf.offsetTicks)
                            }
                            className="truncate hover:underline"
                          >
                            {ticksToSeconds(kf.offsetTicks).toFixed(2)}d | S:{Math.round(kf.scale * 100)}% R:{Math.round(kf.rotation)}° ({kf.easing})
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus keyframe"
                            onClick={() => removeTransformKeyframe(selectedClip.id, kf.id)}
                            className="shrink-0 hover:opacity-75"
                            style={{ color: "var(--danger)" }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {/* ANIMASI */}
            {selectedClip.kind !== "audio" && activeTab === "animasi" && (
              <div className="space-y-3">
                <div
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
                >
                  <p className="text-[11px] font-bold">Gerak Siap Pakai</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyClipMotion(selectedClip.id, { presetId: "none", intensity: 0 })}
                      className="h-7 rounded border px-2 text-[10px] font-semibold"
                      style={{
                        borderColor: motion.presetId === "none" ? "var(--accent)" : "var(--border)",
                        backgroundColor: motion.presetId === "none" ? "var(--accent-soft)" : "var(--bg-app)",
                        color: motion.presetId === "none" ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      Tanpa Gerak
                    </button>
                    {MOTION_PRESET_CATALOG.map((m) => {
                      const active = motion.presetId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            applyClipMotion(selectedClip.id, {
                              presetId: m.id,
                              intensity: motion.intensity > 0.05 ? motion.intensity : 0.65,
                            })
                          }
                          className="h-7 rounded border px-2 text-[10px] font-semibold truncate"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border)",
                            backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          {m.name}
                        </button>
                      );
                    })}
                  </div>
                  {motion.presetId !== "none" && (
                    <div className="space-y-0.5 pt-1">
                      <div className="flex justify-between text-[10px] font-mono">
                        <span style={{ color: "var(--text-muted)" }}>Intensitas</span>
                        <span>{Math.round(motion.intensity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={motion.intensity}
                        onChange={(e) =>
                          applyClipMotion(selectedClip.id, { intensity: Number(e.target.value) })
                        }
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>
                  )}
                </div>

                <div
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
                >
                  <p className="text-[11px] font-bold">Transisi Masuk Klip</p>
                  <select
                    aria-label="Transisi masuk klip"
                    value={trIn.type}
                    onChange={(e) =>
                      applyClipTransition(selectedClip.id, {
                        type: e.target.value as TransitionType,
                        durationSec: trIn.durationSec || 0.35,
                      })
                    }
                    className="h-8 w-full rounded border px-2 text-xs"
                    style={{
                      backgroundColor: "var(--bg-app)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="none">Tanpa Transisi</option>
                    {TRANSITION_CATALOG.map((tr) => (
                      <option key={tr.type} value={tr.type}>
                        {tr.name} ({tr.category})
                      </option>
                    ))}
                  </select>
                  {trIn.type !== "none" && (
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[10px] font-mono">
                        <span style={{ color: "var(--text-muted)" }}>Durasi</span>
                        <span>{trIn.durationSec.toFixed(2)} dtk</span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={1.2}
                        step={0.05}
                        value={trIn.durationSec}
                        onChange={(e) =>
                          applyClipTransition(selectedClip.id, {
                            type: trIn.type,
                            durationSec: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SPEED */}
            {selectedClip.kind !== "audio" && activeTab === "speed" && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Kecepatan</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {selectedClip.speed.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Kecepatan klip"
                    min={0.25}
                    max={4.0}
                    step={0.05}
                    value={selectedClip.speed}
                    onChange={(e) =>
                      updateClip(selectedClip.id, { speed: Number(e.target.value) })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {[0.5, 1, 1.5, 2].map((spd) => {
                    const active = Math.abs(selectedClip.speed - spd) < 0.02;
                    return (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => updateClip(selectedClip.id, { speed: spd })}
                        className="h-7 rounded border font-mono text-[11px] font-semibold"
                        style={{
                          borderColor: active ? "var(--accent)" : "var(--border)",
                          backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        {spd}x
                      </button>
                    );
                  })}
                </div>

                <label className="flex items-center justify-between text-xs">
                  <span style={{ color: "var(--text-secondary)" }}>Pertahankan Pitch Audio</span>
                  <input
                    type="checkbox"
                    checked={selectedClip.preservePitch}
                    onChange={(e) =>
                      updateClip(selectedClip.id, { preservePitch: e.target.checked })
                    }
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                </label>
              </div>
            )}

            {/* TAMPILAN */}
            {selectedClip.kind !== "audio" && activeTab === "tampilan" && (
              <div className="space-y-3">
                <div
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
                >
                  <p className="text-[11px] font-bold">Color Look</p>
                  <div className="grid grid-cols-2 gap-1">
                    {(Object.keys(COLOR_LOOK_PRESETS) as Exclude<ColorLookId, "custom">[]).map(
                      (lookId) => {
                        const look = COLOR_LOOK_PRESETS[lookId];
                        const active = color.lookId === lookId;
                        return (
                          <button
                            key={lookId}
                            type="button"
                            onClick={() => applyClipColor(selectedClip.id, { lookId })}
                            className="h-7 rounded border px-1.5 text-[10px] font-semibold truncate"
                            style={{
                              borderColor: active ? "var(--accent)" : "var(--border)",
                              backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                              color: active ? "var(--accent)" : "var(--text-primary)",
                            }}
                          >
                            {look.name}
                          </button>
                        );
                      }
                    )}
                  </div>

                  {(
                    [
                      { key: "brightness", label: "Brightness", min: -0.4, max: 0.4, step: 0.02, val: color.brightness },
                      { key: "contrast", label: "Contrast", min: 0.5, max: 1.8, step: 0.05, val: color.contrast },
                      { key: "saturation", label: "Saturation", min: 0, max: 2.0, step: 0.05, val: color.saturation },
                      { key: "temperature", label: "Suhu Warna", min: -1, max: 1, step: 0.05, val: color.temperature },
                    ] as const
                  ).map((row) => (
                    <div key={row.key} className="space-y-0.5">
                      <div className="flex justify-between text-[10px] font-mono">
                        <span style={{ color: "var(--text-muted)" }}>{row.label}</span>
                        <span>{row.val.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={row.min}
                        max={row.max}
                        step={row.step}
                        value={row.val}
                        onChange={(e) =>
                          applyClipColor(selectedClip.id, { [row.key]: Number(e.target.value) })
                        }
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>
                  ))}
                </div>

                <ColorCurveEditor clip={selectedClip} compact />

                <div
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
                >
                  <p className="text-[11px] font-bold">Efek Video Cepat</p>
                  <select
                    aria-label="Efek video"
                    value={fx.presetId}
                    onChange={(e) =>
                      applyClipVideoFx(selectedClip.id, {
                        presetId: e.target.value as typeof fx.presetId,
                        intensity: fx.intensity > 0.05 ? fx.intensity : 0.6,
                      })
                    }
                    className="h-8 w-full rounded border px-2 text-xs"
                    style={{
                      backgroundColor: "var(--bg-app)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="none">Tanpa Efek</option>
                    {VIDEO_FX_CATALOG.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  {fx.presetId !== "none" && (
                    <input
                      type="range"
                      aria-label="Intensitas efek"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={fx.intensity}
                      onChange={(e) =>
                        applyClipVideoFx(selectedClip.id, { intensity: Number(e.target.value) })
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  )}
                </div>

                <div
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
                >
                  <label className="flex items-center justify-between text-[11px] font-bold">
                    <span>Chroma Key (Green Screen)</span>
                    <input
                      type="checkbox"
                      checked={chroma.enabled}
                      onChange={(e) =>
                        applyClipChroma(selectedClip.id, { enabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                  </label>
                  {chroma.enabled && (
                    <div className="space-y-1.5 text-[10px]">
                      <div className="flex items-center justify-between">
                        <span style={{ color: "var(--text-muted)" }}>Warna Key</span>
                        <input
                          type="color"
                          value={chroma.keyColor}
                          onChange={(e) =>
                            applyClipChroma(selectedClip.id, { keyColor: e.target.value })
                          }
                          className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex justify-between font-mono">
                          <span style={{ color: "var(--text-muted)" }}>Similarity</span>
                          <span>{chroma.similarity.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={0.45}
                          step={0.01}
                          value={chroma.similarity}
                          onChange={(e) =>
                            applyClipChroma(selectedClip.id, { similarity: Number(e.target.value) })
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex justify-between font-mono">
                          <span style={{ color: "var(--text-muted)" }}>Blend</span>
                          <span>{chroma.blend.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={0.25}
                          step={0.01}
                          value={chroma.blend}
                          onChange={(e) =>
                            applyClipChroma(selectedClip.id, { blend: Number(e.target.value) })
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Custom Polygon Masking */}
                <div
                  data-testid="polygon-mask-card"
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
                >
                  <label className="flex items-center justify-between text-[11px] font-bold">
                    <span>Masking Polygon ({selectedClip.polygonMask?.points.length ?? 0} titik)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedClip.polygonMask?.enabled)}
                      onChange={(e) => {
                        const curPts = selectedClip.polygonMask?.points ?? [];
                        if (e.target.checked && curPts.length < 3) {
                          applyClipPolygonMask(selectedClip.id, createPresetPolygonMask("diamond"));
                        } else {
                          applyClipPolygonMask(selectedClip.id, { enabled: e.target.checked });
                        }
                      }}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                  </label>

                  <button
                    type="button"
                    data-testid="mask-edit-mode-btn"
                    onClick={() => setMaskEditMode(!maskEditMode)}
                    className="flex h-7 w-full items-center justify-center rounded border text-[10px] font-bold transition-colors"
                    style={{
                      borderColor: maskEditMode ? "var(--accent)" : "var(--border)",
                      backgroundColor: maskEditMode ? "var(--accent-soft)" : "var(--bg-app)",
                      color: maskEditMode ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    {maskEditMode ? "Selesai Edit Titik Mask" : "Gambar / Edit Titik di Preview"}
                  </button>

                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: "rect", label: "Kotak" },
                        { id: "diamond", label: "Ketupat" },
                        { id: "triangle", label: "Segitiga" },
                        { id: "octagon", label: "Oktagon" },
                      ] as const
                    ).map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() =>
                          applyClipPolygonMask(selectedClip.id, createPresetPolygonMask(sh.id))
                        }
                        className="h-6 rounded border text-[9px] font-semibold hover:bg-[var(--bg-hover)]"
                        style={{
                          borderColor: "var(--border)",
                          backgroundColor: "var(--bg-app)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {sh.label}
                      </button>
                    ))}
                  </div>

                  {selectedClip.polygonMask && (
                    <div className="space-y-1.5 text-[10px]">
                      <div className="space-y-0.5">
                        <div className="flex justify-between font-mono">
                          <span style={{ color: "var(--text-muted)" }}>Feather</span>
                          <span>{Math.round(selectedClip.polygonMask.featherPx)} px</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={40}
                          step={1}
                          value={selectedClip.polygonMask.featherPx}
                          onChange={(e) =>
                            applyClipPolygonMask(selectedClip.id, {
                              featherPx: Number(e.target.value),
                            })
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const pts = selectedClip.polygonMask?.points ?? [];
                            if (pts.length > 0) {
                              applyClipPolygonMask(selectedClip.id, {
                                points: pts.slice(0, -1),
                              });
                            }
                          }}
                          className="h-6 rounded border text-[9px] font-semibold hover:bg-[var(--bg-hover)]"
                          style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                        >
                          Undo Titik
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            applyClipPolygonMask(selectedClip.id, {
                              inverted: !selectedClip.polygonMask?.inverted,
                            })
                          }
                          className="h-6 rounded border text-[9px] font-semibold hover:bg-[var(--bg-hover)]"
                          style={{
                            borderColor: selectedClip.polygonMask.inverted
                              ? "var(--accent)"
                              : "var(--border)",
                            backgroundColor: selectedClip.polygonMask.inverted
                              ? "var(--accent-soft)"
                              : "transparent",
                            color: selectedClip.polygonMask.inverted
                              ? "var(--accent)"
                              : "var(--text-primary)",
                          }}
                        >
                          Invert
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMaskEditMode(false);
                            applyClipPolygonMask(selectedClip.id, null);
                          }}
                          className="h-6 rounded border text-[9px] font-semibold hover:bg-[var(--danger-soft)]"
                          style={{ borderColor: "var(--border)", color: "var(--danger)" }}
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SUARA */}
            {(selectedClip.kind === "audio" || activeTab === "suara") && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span style={{ color: "var(--text-secondary)" }}>Clip Gain</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {selectedClip.audio.gainDb > 0
                        ? `+${selectedClip.audio.gainDb}`
                        : selectedClip.audio.gainDb}{" "}
                      dB
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Gain audio klip"
                    min={-30}
                    max={12}
                    step={1}
                    value={selectedClip.audio.gainDb}
                    onChange={(e) =>
                      updateClip(selectedClip.id, {
                        audio: { gainDb: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="clip-fade-in"
                      className="block text-[11px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Fade In (ms)
                    </label>
                    <input
                      id="clip-fade-in"
                      type="number"
                      min={0}
                      max={3000}
                      step={50}
                      value={selectedClip.audio.fadeInMs}
                      onChange={(e) =>
                        updateClip(selectedClip.id, {
                          audio: { fadeInMs: Math.max(0, Number(e.target.value) || 0) },
                        })
                      }
                      className="h-8 w-full rounded-md border px-2 font-mono text-xs tabular-nums"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="clip-fade-out"
                      className="block text-[11px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Fade Out (ms)
                    </label>
                    <input
                      id="clip-fade-out"
                      type="number"
                      min={0}
                      max={3000}
                      step={50}
                      value={selectedClip.audio.fadeOutMs}
                      onChange={(e) =>
                        updateClip(selectedClip.id, {
                          audio: { fadeOutMs: Math.max(0, Number(e.target.value) || 0) },
                        })
                      }
                      className="h-8 w-full rounded-md border px-2 font-mono text-xs tabular-nums"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="clip-channel-mode"
                    className="block text-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Channel Mode
                  </label>
                  <select
                    id="clip-channel-mode"
                    value={selectedClip.audio.channelMode}
                    onChange={(e) =>
                      updateClip(selectedClip.id, {
                        audio: { channelMode: e.target.value as AudioChannelMode },
                      })
                    }
                    className="h-8 w-full rounded-md border px-2 text-xs"
                    style={{
                      backgroundColor: "var(--bg-app)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="stereo">Stereo Asli</option>
                    <option value="mono-sum">Mono Sum</option>
                    <option value="fill-left">Fill Left (Mic Kiri)</option>
                    <option value="fill-right">Fill Right (Mic Kanan)</option>
                  </select>
                </div>

                <div
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold">Volume Keyframes</span>
                    <button
                      type="button"
                      data-testid="add-audio-kf-btn"
                      onClick={handleAddAudioKeyframeAtPlayhead}
                      className="inline-flex h-6 items-center gap-1 rounded px-2 text-[10px] font-bold"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      <span>Di Playhead</span>
                    </button>
                  </div>

                  {(selectedClip.audio.keyframes?.length ?? 0) === 0 ? (
                    <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
                      Atur titik volume naik/turun per waktu. Bisa juga Ctrl+Klik langsung pada klip audio di timeline.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {(selectedClip.audio.keyframes ?? []).map((kf) => (
                        <li key={kf.id} className="flex items-center gap-1.5 text-[10px] font-mono tabular-nums">
                          <span className="w-10 shrink-0" style={{ color: "var(--text-muted)" }}>
                            {ticksToSeconds(kf.offsetTicks).toFixed(1)}s
                          </span>
                          <input
                            type="range"
                            aria-label={`Volume keyframe ${ticksToSeconds(kf.offsetTicks).toFixed(1)}s`}
                            min={-36}
                            max={12}
                            step={0.5}
                            value={kf.gainDb}
                            onChange={(e) =>
                              upsertAudioKeyframe(
                                selectedClip.id,
                                kf.offsetTicks,
                                Number(e.target.value),
                                kf.id
                              )
                            }
                            className="flex-1 accent-[var(--accent)]"
                          />
                          <span className="w-10 text-right">{kf.gainDb > 0 ? `+${kf.gainDb}` : kf.gainDb}</span>
                          <button
                            type="button"
                            aria-label="Hapus keyframe"
                            onClick={() => removeAudioKeyframe(selectedClip.id, kf.id)}
                            className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--danger-soft)]"
                            style={{ color: "var(--danger)" }}
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    openAudioRackForTrack(
                      selectedClip.kind === "audio" ? selectedTrackId : "a1-dialogue"
                    )
                  }
                  className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-xs font-bold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Buka Pro Audio Rack (EQ &amp; FX)</span>
                </button>
              </div>
            )}

            <div
              className="grid grid-cols-3 gap-1.5 border-t pt-3"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                data-testid="inspector-unlink-btn"
                onClick={() => toggleLinkSelected(selectedClip.id)}
                title={selectedClip.linkGroupId ? "Lepas Audio (J/L-Cut)" : "Hubungkan A/V"}
                className="flex h-8 items-center justify-center gap-1 rounded-md border text-[10px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                {selectedClip.linkGroupId ? (
                  <>
                    <Link2Off className="h-3 w-3" aria-hidden="true" />
                    <span>Unlink</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3 w-3" aria-hidden="true" />
                    <span>Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => splitSelectedOrAtPlayhead(selectedClip.id)}
                title="Split di Playhead (B)"
                className="flex h-8 items-center justify-center gap-1 rounded-md border text-[10px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <Scissors className="h-3 w-3" aria-hidden="true" />
                <span>Split</span>
              </button>

              <button
                type="button"
                onClick={() => removeClip(selectedClip.id)}
                title="Hapus Klip"
                className="flex h-8 items-center justify-center gap-1 rounded-md border text-[10px] font-semibold transition-colors hover:opacity-90"
                style={{
                  backgroundColor: "var(--danger-soft)",
                  borderColor: "var(--danger)",
                  color: "var(--danger)",
                }}
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                <span>Hapus</span>
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
