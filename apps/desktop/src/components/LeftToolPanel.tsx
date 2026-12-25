import React, { useEffect, useRef, useState } from "react";
import {
  AspectRatio,
  AssetMediaStatus,
  ESSENTIAL_SOUND_PRESETS,
  EssentialSoundPresetId,
  formatDurationShort,
  FpsOption,
  LoudnessTarget,
} from "@editah/core";
import {
  AlertTriangle,
  Download,
  Film,
  Layers,
  Link2,
  Music,
  Plus,
  Scissors,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  exportTimelineHandoff,
  fetchMediaStatus,
  generateSampleMusic,
  generateSampleVideo,
  importPortableProject,
  relinkMediaFile,
} from "../api/engineClient";
import { eventHasFiles, importDroppedFiles } from "../lib/mediaDrop";
import { LeftTab, useEditorStore } from "../store/useEditorStore";
import { RAM_PROFILE_CONFIGS, ramFrameCache } from "../preview/ramFrameCache";
import type { RamPerformanceProfile } from "../api/engineClient";
import { CaptionPanel } from "./CaptionPanel";
import { CloudAccountCard } from "./CloudAccountCard";
import { CreativeFxPanel } from "./CreativeFxPanel";
import { RoughCutPanel } from "./RoughCutPanel";

export function LeftToolPanel({ mobileSheet = false }: { mobileSheet?: boolean } = {}) {
  const leftTab = useEditorStore((s) => s.leftTab);
  const footageSubTab = useEditorStore((s) => s.footageSubTab);
  const project = useEditorStore((s) => s.history.present);
  const disk = useEditorStore((s) => s.disk);
  const hardware = useEditorStore((s) => s.hardware);

  const setLeftTab = useEditorStore((s) => s.setLeftTab);
  const setFootageSubTab = useEditorStore((s) => s.setFootageSubTab);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const importAsset = useEditorStore((s) => s.importAsset);
  const importAssetAtStart = useEditorStore((s) => s.importAssetAtStart);
  const addAssetOnTimeline = useEditorStore((s) => s.addAssetOnTimeline);
  const removeAsset = useEditorStore((s) => s.removeAsset);
  const updateTrack = useEditorStore((s) => s.updateTrack);
  const updateSettings = useEditorStore((s) => s.updateSettings);
  const selectedAudioTrackId = useEditorStore((s) => s.selectedAudioTrackId);
  const applySoundPreset = useEditorStore((s) => s.applySoundPreset);
  const setAutoDucking = useEditorStore((s) => s.setAutoDucking);
  const openAudioRackForTrack = useEditorStore((s) => s.openAudioRackForTrack);
  const clearCache = useEditorStore((s) => s.clearCache);
  const ramProfile = useEditorStore((s) => s.ramProfile);
  const setRamProfile = useEditorStore((s) => s.setRamProfile);
  const setToast = useEditorStore((s) => s.setToast);
  const applyRelinkedProject = useEditorStore((s) => s.applyRelinkedProject);
  const replaceLoadedProject = useEditorStore((s) => s.replaceLoadedProject);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const relinkInputRef = useRef<HTMLInputElement>(null);
  const projectImportRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragOverMedia, setDragOverMedia] = useState(false);
  const [relinkTargetId, setRelinkTargetId] = useState<string | null>(null);
  const [mediaStatusMap, setMediaStatusMap] = useState<Record<string, AssetMediaStatus>>({});
  const [missingMediaCount, setMissingMediaCount] = useState(0);
  const [companionInfo, setCompanionInfo] = useState<{
    lanEnabled: boolean;
    lanUrls: string[];
  } | null>(null);

  const assetsKey = Object.keys(project.assets).join(",");

  const refreshMediaStatus = async () => {
    try {
      const st = await fetchMediaStatus();
      const map: Record<string, AssetMediaStatus> = {};
      for (const item of st.assets) map[item.assetId] = item;
      setMediaStatusMap(map);
      setMissingMediaCount(st.missingCount);
    } catch {
      // Ignore transient status error
    }
  };

  useEffect(() => {
    if (leftTab === "footage") {
      void refreshMediaStatus();
    }
  }, [leftTab, assetsKey]);

  useEffect(() => {
    if (leftTab !== "render") return;
    fetch("/api/mobile/companion-info")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setCompanionInfo(data as { lanEnabled: boolean; lanUrls: string[] });
      })
      .catch(() => undefined);
  }, [leftTab]);

  const handleImportProjectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const res = await importPortableProject(file);
      replaceLoadedProject(res.project);
      const missingCount = res.missingAssetIds?.length ?? 0;
      if (missingCount > 0) {
        setLeftTab("footage");
        setFootageSubTab("media");
        setToast({
          kind: "info",
          text: `Proyek diimpor. ${missingCount} media offline siap di-Relink di tab Media.`,
        });
      } else {
        setToast({ kind: "success", text: "Paket proyek .editah berhasil diimpor." });
      }
      void refreshMediaStatus();
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal mengimpor file proyek.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRelinkFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const targetId = relinkTargetId;
    setRelinkTargetId(null);
    if (!file || !targetId) return;
    setBusy(true);
    try {
      const res = await relinkMediaFile(targetId, file);
      applyRelinkedProject(res.project, targetId, res.peaks);
      await refreshMediaStatus();
      setToast({
        kind: res.durationClamped ? "info" : "success",
        text: res.durationWarning
          ? `Relink berhasil (${res.affectedClipCount} klip). ${res.durationWarning}`
          : `Relink berhasil (${res.affectedClipCount} klip tetap utuh di timeline).`,
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal melakukan relink media.",
      });
    } finally {
      setBusy(false);
    }
  };

  const assets = Object.values(project.assets);
  const audioTracks = project.tracks.filter((t) => t.kind === "audio");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      await importDroppedFiles({
        files,
        onImported: (asset, peaks) => importAsset(asset, peaks, true),
        onToast: setToast,
      });
    } finally {
      e.target.value = "";
      setBusy(false);
    }
  };

  const handleMediaDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverMedia(false);
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    setBusy(true);
    try {
      await importDroppedFiles({
        files: e.dataTransfer.files,
        onImported: (asset, peaks) => importAsset(asset, peaks, true),
        onToast: setToast,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSample = async () => {
    setBusy(true);
    try {
      const { asset, peaks } = await generateSampleVideo();
      importAsset(asset, peaks, true);
      setToast({
        kind: "success",
        text: "Sample video 6 detik dibuat dan masuk ke timeline.",
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal membuat sample video.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSampleMusic = async () => {
    setBusy(true);
    try {
      const { asset, peaks } = await generateSampleMusic();
      importAssetAtStart(asset, peaks, "a2-music", 0);
      setToast({
        kind: "success",
        text: "Sample musik ambient 6 detik ditambahkan ke A2 Musik.",
      });
    } catch (err) {
      setToast({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal membuat sample musik.",
      });
    } finally {
      setBusy(false);
    }
  };

  const cacheUsedMb = disk ? Math.round(disk.cacheUsedBytes / (1024 * 1024)) : 0;
  const cacheLimitMb = disk ? Math.round(disk.cacheLimitBytes / (1024 * 1024)) : 1024;
  const cachePct = Math.min(100, Math.round((cacheUsedMb / Math.max(1, cacheLimitMb)) * 100));

  const tabs: Array<{ id: LeftTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "footage", label: "Footage", icon: Film },
    { id: "text", label: "Teks", icon: Type },
    { id: "visual", label: "Visual", icon: Layers },
    { id: "audio", label: "Suara", icon: Volume2 },
    { id: "render", label: "Render", icon: SlidersHorizontal },
  ];

  return (
    <aside
      aria-label="Panel alat"
      className={
        mobileSheet
          ? "flex h-full w-full flex-col min-h-0"
          : "flex h-full w-full md:w-[324px] shrink-0 flex-col border-b md:border-b-0 md:border-r min-h-0"
      }
      style={{
        backgroundColor: "var(--bg-panel)",
        borderColor: "var(--border)",
      }}
    >
      {/* Hide duplicate top rail inside mobile slide-up sheet (MobileBottomNav handles tabs) */}
      {!mobileSheet && (
        <nav
          aria-label="Navigasi panel alat"
          className="grid grid-cols-5 border-b shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = leftTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`left-tab-${tab.id}`}
                onClick={() => setLeftTab(tab.id)}
                className="flex h-12 flex-col items-center justify-center gap-0.5 border-b-2 text-[10px] font-semibold transition-colors"
                style={{
                  borderBottomColor: active ? "var(--accent)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  backgroundColor: active ? "var(--bg-elevated)" : "transparent",
                }}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Teks tab uses flush vertical sub-rail + scrollable content */}
      {leftTab === "text" ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <CaptionPanel />
        </div>
      ) : (
      /* Scrollable panel body */
      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {leftTab === "footage" && (
          <div className="space-y-3">
            <div
              className="grid grid-cols-2 gap-1 rounded-md border p-0.5"
              style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
            >
              <button
                type="button"
                data-testid="footage-subtab-media"
                onClick={() => setFootageSubTab("media")}
                className="flex h-7 items-center justify-center gap-1 rounded text-[11px] font-semibold transition-colors"
                style={{
                  backgroundColor: footageSubTab === "media" ? "var(--accent-soft)" : "transparent",
                  color: footageSubTab === "media" ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                <Film className="h-3 w-3" aria-hidden="true" />
                <span>Media ({assets.length})</span>
              </button>
              <button
                type="button"
                data-testid="footage-subtab-cut"
                onClick={() => setFootageSubTab("cut")}
                className="flex h-7 items-center justify-center gap-1 rounded text-[11px] font-semibold transition-colors"
                style={{
                  backgroundColor: footageSubTab === "cut" ? "var(--accent-soft)" : "transparent",
                  color: footageSubTab === "cut" ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                <Scissors className="h-3 w-3" aria-hidden="true" />
                <span>Auto Cut</span>
              </button>
            </div>

            {footageSubTab === "cut" ? (
              <RoughCutPanel />
            ) : (
          <div
            className="space-y-3"
            onDragEnter={(e) => {
              if (!eventHasFiles(e)) return;
              e.preventDefault();
              setDragOverMedia(true);
            }}
            onDragOver={(e) => {
              if (!eventHasFiles(e)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setDragOverMedia(true);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              setDragOverMedia(false);
            }}
            onDrop={(e) => void handleMediaDrop(e)}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="video/*,audio/*,image/*"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <input
              ref={relinkInputRef}
              type="file"
              accept="video/*,audio/*,image/*"
              onChange={(e) => void handleRelinkFileChange(e)}
              className="hidden"
            />
            <div
              data-testid="media-dropzone"
              className="rounded-lg border border-dashed p-3 text-center transition-colors"
              style={{
                borderColor: dragOverMedia ? "var(--accent)" : "var(--border)",
                backgroundColor: dragOverMedia ? "var(--accent-soft)" : "var(--bg-app)",
              }}
            >
              <p className="text-[11px] font-semibold" style={{ color: dragOverMedia ? "var(--accent)" : "var(--text-primary)" }}>
                {dragOverMedia
                  ? "Lepas file sekarang untuk impor!"
                  : "Tarik & lepas file video, audio, atau gambar ke sini"}
              </p>
              <p className="mt-0.5 text-[10px]" style={{ color: "var(--text-muted)" }}>
                Mendukung banyak file sekaligus (.mp4, .mov, .mp3, .wav, .png, .jpg)
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-md border text-xs font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busy ? "Memproses..." : "Import Media Lokal"}</span>
              </button>

              <button
                type="button"
                data-testid="generate-sample-btn"
                disabled={busy}
                onClick={() => void handleGenerateSample()}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-md text-xs font-bold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Buat Sample Video (6d)</span>
              </button>
            </div>

            {missingMediaCount > 0 && (
              <div
                data-testid="offline-media-banner"
                className="flex items-start gap-2 rounded-lg border p-2.5 text-[11px]"
                style={{
                  borderColor: "var(--warning)",
                  backgroundColor: "var(--warning-soft)",
                  color: "var(--text-primary)",
                }}
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "var(--warning)" }} aria-hidden="true" />
                <span>
                  {missingMediaCount} media offline/hilang. Klik <strong>Relink</strong> untuk menghubungkan file pengganti tanpa merusak timeline.
                </span>
              </div>
            )}

            {assets.length === 0 ? (
              <div
                className="rounded-lg border border-dashed p-5 text-center space-y-1.5"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--bg-app)",
                }}
              >
                <p className="text-xs font-semibold">Belum ada media</p>
                <p
                  className="text-[11px] leading-relaxed"
                  style={{ color: "var(--text-muted)" }}
                >
                  Import video/audio dari laptop atau buat sample 6 detik untuk
                  langsung mencoba editing dan export QSV.
                </p>
              </div>
            ) : (
              <ul className="space-y-2" aria-label="Daftar media proyek">
                {assets.map((asset) => {
                  const status = mediaStatusMap[asset.id];
                  const isOffline = status ? !status.online : false;
                  const usedClipCount = project.tracks.reduce(
                    (sum, t) => sum + t.clips.filter((c) => c.assetId === asset.id).length,
                    0
                  );
                  const handleDeleteAsset = async () => {
                    const detail =
                      usedClipCount > 0
                        ? `${usedClipCount} klip terkait di timeline juga akan dihapus.`
                        : "Media ini belum digunakan di timeline.";
                    const ok = window.confirm(
                      `Hapus "${asset.name}" dari proyek dan penyimpanan lokal?\n\n${detail}\nCatatan: file lokal yang sudah dihapus tidak dapat dikembalikan lewat Undo.`
                    );
                    if (!ok) return;
                    setBusy(true);
                    try {
                      await removeAsset(asset.id);
                    } finally {
                      setBusy(false);
                    }
                  };
                  return (
                    <li
                      key={asset.id}
                      className="flex items-center justify-between gap-2 rounded-lg border p-2.5"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: isOffline ? "var(--warning)" : "var(--border)",
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-semibold">{asset.name}</p>
                          {isOffline && (
                            <span
                              className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase"
                              style={{ backgroundColor: "var(--warning-soft)", color: "var(--warning)" }}
                            >
                              Offline
                            </span>
                          )}
                        </div>
                        <p
                          className="mt-0.5 text-[11px] font-mono tabular-nums"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {formatDurationShort(asset.durationTicks)}
                          {asset.width && asset.height ? ` | ${asset.width}x${asset.height}` : ""}
                          {asset.isVfr ? " | VFR" : ""}
                          {usedClipCount > 0 ? ` | ${usedClipCount} klip` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`relink-btn-${asset.id}`}
                          onClick={() => {
                            setRelinkTargetId(asset.id);
                            relinkInputRef.current?.click();
                          }}
                          title={isOffline ? "Hubungkan ulang file yang hilang" : "Relink / ganti file sumber"}
                          aria-label={`Relink ${asset.name}`}
                          className="inline-flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                          style={{
                            borderColor: isOffline ? "var(--warning)" : "var(--border)",
                            backgroundColor: isOffline ? "var(--warning-soft)" : "transparent",
                            color: isOffline ? "var(--warning)" : "var(--text-secondary)",
                          }}
                        >
                          <Link2 className="h-3 w-3" aria-hidden="true" />
                          {isOffline && <span>Relink</span>}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`delete-asset-btn-${asset.id}`}
                          onClick={() => void handleDeleteAsset()}
                          title={`Hapus ${asset.name}`}
                          aria-label={`Hapus ${asset.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] hover:border-[var(--danger)] disabled:opacity-50"
                          style={{
                            borderColor: "var(--border)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => addAssetOnTimeline(asset.id)}
                          title={`Tambahkan ${asset.name} ke timeline`}
                          aria-label={`Tambahkan ${asset.name} ke timeline`}
                          className="inline-flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            borderColor: "var(--border)",
                            color: "var(--text-primary)",
                          }}
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          <span>Pakai</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
            )}
          </div>
        )}

        {leftTab === "visual" && <CreativeFxPanel />}

        {leftTab === "audio" && (
          <div className="space-y-3">
            {/* Quick sample music generator + Pro Audio Rack launcher */}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                data-testid="generate-sample-music-btn"
                disabled={busy}
                onClick={() => void handleGenerateSampleMusic()}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border text-xs font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <Music className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busy ? "Membuat..." : "Buat Sample Musik (6d)"}</span>
              </button>

              <button
                type="button"
                data-testid="open-audio-rack-btn"
                onClick={() => openAudioRackForTrack(selectedAudioTrackId)}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-xs font-bold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Buka Pro Audio Rack (EQ & FX)</span>
              </button>
            </div>

            {/* 1-Click Essential Sound Presets */}
            <div
              className="rounded-lg border p-2.5 space-y-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold">Essential Sound</p>
                <span className="text-[10px] font-mono" style={{ color: "var(--text-muted)" }}>
                  {audioTracks.find((t) => t.id === selectedAudioTrackId)?.name ?? "A1 Suara"}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {(
                  [
                    "clear-talking-head",
                    "podcast-warm",
                    "outdoor-cleanup",
                    "broadcast-crisp",
                    "flat-reset",
                  ] as EssentialSoundPresetId[]
                ).map((presetId) => {
                  const def = ESSENTIAL_SOUND_PRESETS[presetId];
                  const activeTrack = audioTracks.find((t) => t.id === selectedAudioTrackId);
                  const active = activeTrack?.audioRack?.activePresetId === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      data-testid={`preset-${presetId}`}
                      onClick={() => applySoundPreset(selectedAudioTrackId, presetId)}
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
                        {def.name}
                      </span>
                      <span className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
                        {def.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sidechain Auto-Ducking */}
            <div
              className="rounded-lg border p-2.5 space-y-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <label className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span>Auto-Duck Musik</span>
                <input
                  type="checkbox"
                  data-testid="autoduck-toggle"
                  checked={project.settings.autoDucking.enabled}
                  onChange={(e) => setAutoDucking({ enabled: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
              <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
                Turunkan volume A2 Musik otomatis saat A1 Suara berbicara.
              </p>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums">
                  <span style={{ color: "var(--text-muted)" }}>Turunkan Musik</span>
                  <span>{project.settings.autoDucking.duckAmountDb} dB</span>
                </div>
                <input
                  type="range"
                  aria-label="Jumlah penurunan Auto-Duck"
                  min={-24}
                  max={-3}
                  step={1}
                  value={project.settings.autoDucking.duckAmountDb}
                  onChange={(e) => setAutoDucking({ duckAmountDb: Number(e.target.value) })}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums">
                  <span style={{ color: "var(--text-muted)" }}>Ambang Suara</span>
                  <span>{project.settings.autoDucking.thresholdDb} dB</span>
                </div>
                <input
                  type="range"
                  aria-label="Ambang suara Auto-Duck"
                  min={-40}
                  max={-10}
                  step={1}
                  value={project.settings.autoDucking.thresholdDb}
                  onChange={(e) => setAutoDucking({ thresholdDb: Number(e.target.value) })}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            </div>

            <div
              className="rounded-lg border p-2.5 space-y-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <label
                htmlFor="target-lufs-select"
                className="block text-xs font-semibold"
              >
                Target Loudness Export
              </label>
              <select
                id="target-lufs-select"
                value={project.settings.targetLoudnessLufs}
                onChange={(e) =>
                  updateSettings({
                    targetLoudnessLufs: Number(e.target.value) as LoudnessTarget,
                  })
                }
                className="h-8 w-full rounded-md border px-2 text-xs font-medium"
                style={{
                  backgroundColor: "var(--bg-app)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <option value={-14}>YouTube / Reels / TikTok (-14 LUFS)</option>
                <option value={-16}>Podcast Stereo (-16 LUFS)</option>
                <option value={-23}>Broadcast TV (-23 LUFS)</option>
              </select>
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Ceiling limiter export: -1.0 dBTP (mencegah clipping).
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold">Audio Track Mixer</p>
              {audioTracks.map((track) => (
                <div
                  key={track.id}
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{track.name}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openAudioRackForTrack(track.id)}
                        aria-label={`Buka FX ${track.name}`}
                        className="inline-flex h-6 items-center justify-center rounded border px-1.5 text-[10px] font-bold hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: "var(--border)", color: "var(--accent)" }}
                      >
                        FX
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTrack(track.id, { muted: !track.muted })}
                        aria-label={`Mute ${track.name}`}
                        className="inline-flex h-6 w-7 items-center justify-center rounded border text-[10px] font-bold"
                        style={{
                          backgroundColor: track.muted
                            ? "var(--danger-soft)"
                            : "transparent",
                          borderColor: track.muted
                            ? "var(--danger)"
                            : "var(--border)",
                          color: track.muted
                            ? "var(--danger)"
                            : "var(--text-secondary)",
                        }}
                      >
                        {track.muted ? (
                          <VolumeX className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          "M"
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTrack(track.id, { solo: !track.solo })}
                        aria-label={`Solo ${track.name}`}
                        className="inline-flex h-6 w-7 items-center justify-center rounded border text-[10px] font-bold"
                        style={{
                          backgroundColor: track.solo
                            ? "var(--warning-soft)"
                            : "transparent",
                          borderColor: track.solo
                            ? "var(--warning)"
                            : "var(--border)",
                          color: track.solo
                            ? "var(--warning)"
                            : "var(--text-secondary)",
                        }}
                      >
                        S
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span style={{ color: "var(--text-muted)" }}>Volume</span>
                      <span>
                        {track.volumeDb > 0 ? `+${track.volumeDb}` : track.volumeDb} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={`Volume ${track.name}`}
                      min={-36}
                      max={12}
                      step={1}
                      value={track.volumeDb}
                      onChange={(e) =>
                        updateTrack(track.id, { volumeDb: Number(e.target.value) })
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span style={{ color: "var(--text-muted)" }}>Pan</span>
                      <span>
                        {Math.abs(track.pan) < 0.05
                          ? "C"
                          : track.pan < 0
                            ? `L ${Math.round(Math.abs(track.pan) * 100)}`
                            : `R ${Math.round(track.pan * 100)}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={`Pan ${track.name}`}
                      min={-1}
                      max={1}
                      step={0.05}
                      value={track.pan}
                      onChange={(e) =>
                        updateTrack(track.id, { pan: Number(e.target.value) })
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {leftTab === "render" && (
          <div className="space-y-3">
            <div
              className="rounded-lg border p-3 space-y-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--accent)",
              }}
            >
              <p className="text-xs font-bold">Ekspor Video MP4</p>
              <p className="text-[11px] leading-snug" style={{ color: "var(--text-secondary)" }}>
                Render memakai file sumber asli (tidak terpengaruh pilihan resolusi playback preview).
              </p>
              <button
                type="button"
                onClick={() => setExportModalOpen(true)}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md text-xs font-bold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Buka Pengaturan Ekspor</span>
              </button>
            </div>

            <div
              data-testid="nle-handoff-card"
              className="rounded-lg border p-2.5 space-y-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <p className="text-xs font-semibold">Kirim Timeline ke Software Lain</p>
              <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
                Ekspor susunan potongan V1 Utama untuk dilanjutkan di Premiere Pro, DaVinci Resolve, atau Final Cut Pro.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {(["edl", "fcpxml"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    data-testid={`export-handoff-${fmt}`}
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const out = await exportTimelineHandoff(project, fmt);
                        const blob = new Blob([out.content], { type: out.mimeType });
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
                          text: err instanceof Error ? err.message : "Gagal mengekspor timeline.",
                        });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex h-8 items-center justify-center gap-1 rounded-md border text-[11px] font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    <span>{fmt === "edl" ? ".EDL" : ".FCPXML"}</span>
                  </button>
                ))}
              </div>
            </div>
            <div
              className="rounded-lg border p-2.5 space-y-2.5"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <div className="space-y-1">
                <label htmlFor="aspect-select" className="block text-xs font-semibold">
                  Rasio Layar
                </label>
                <select
                  id="aspect-select"
                  value={project.settings.aspectRatio}
                  onChange={(e) =>
                    updateSettings({ aspectRatio: e.target.value as AspectRatio })
                  }
                  className="h-8 w-full rounded-md border px-2 text-xs font-medium"
                  style={{
                    backgroundColor: "var(--bg-app)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                >
                  <option value="9:16">9:16 (Reels, TikTok, Shorts)</option>
                  <option value="16:9">16:9 (YouTube Landscape)</option>
                  <option value="4:5">4:5 (Instagram Feed)</option>
                  <option value="1:1">1:1 (Square)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="fps-select" className="block text-xs font-semibold">
                  Frame Rate (FPS)
                </label>
                <select
                  id="fps-select"
                  value={project.settings.fps}
                  onChange={(e) =>
                    updateSettings({ fps: Number(e.target.value) as FpsOption })
                  }
                  className="h-8 w-full rounded-md border px-2 text-xs font-medium"
                  style={{
                    backgroundColor: "var(--bg-app)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                >
                  <option value={24}>24 fps (Sinematik)</option>
                  <option value={25}>25 fps (PAL)</option>
                  <option value={30}>30 fps (Standar Sosmed)</option>
                  <option value={60}>60 fps (Halus)</option>
                </select>
              </div>

              <label
                htmlFor="magnetic-toggle"
                className="flex items-center justify-between gap-2 pt-1 text-xs font-medium"
              >
                <span>Magnetic Timeline (V1)</span>
                <input
                  id="magnetic-toggle"
                  type="checkbox"
                  checked={project.settings.magneticMainTrack}
                  onChange={(e) =>
                    updateSettings({ magneticMainTrack: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
            </div>

            <div
              className="rounded-lg border p-2.5 space-y-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Profil Performa &amp; RAM</span>
                <span className="font-mono text-[10px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                  {ramFrameCache.getStats().usedMb} / {RAM_PROFILE_CONFIGS[ramProfile].budgetMb} MB
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(["saver", "balanced", "max"] as RamPerformanceProfile[]).map((mode) => {
                  const active = ramProfile === mode;
                  const shortLabel = mode === "saver" ? "1 GB" : mode === "balanced" ? "3 GB" : "6-8 GB";
                  return (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`ram-profile-${mode}`}
                      onClick={() => {
                        setRamProfile(mode);
                        setToast({
                          kind: "success",
                          text: `Profil performa: ${RAM_PROFILE_CONFIGS[mode].label}.`,
                        });
                      }}
                      className="h-8 rounded-md border text-[11px] font-bold transition-colors"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border)",
                        backgroundColor: active ? "var(--accent-soft)" : "var(--bg-app)",
                        color: active ? "var(--accent)" : "var(--text-secondary)",
                      }}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] leading-snug" style={{ color: "var(--text-muted)" }}>
                {RAM_PROFILE_CONFIGS[ramProfile].description}
              </p>
              <button
                type="button"
                onClick={() => {
                  ramFrameCache.clearAll();
                  setToast({ kind: "info", text: "Cache frame RAM dibersihkan." });
                }}
                className="flex h-7 w-full items-center justify-center rounded-md border text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
                style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
              >
                Bersihkan Cache Frame RAM
              </button>
            </div>

            <div
              className="rounded-lg border p-2.5 space-y-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Penyimpanan Cache</span>
                <span className="font-mono tabular-nums text-[11px]">
                  {cacheUsedMb} / {cacheLimitMb} MB
                </span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: "var(--bg-app)" }}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(2, cachePct)}%`,
                    backgroundColor:
                      disk?.policyMode === "ultra-diet"
                        ? "var(--danger)"
                        : "var(--accent)",
                  }}
                />
              </div>
              {disk?.warning && (
                <p className="text-[11px]" style={{ color: "var(--warning)" }}>
                  {disk.warning}
                </p>
              )}
              <button
                type="button"
                onClick={() => void clearCache()}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bersihkan Cache Proxy</span>
              </button>
            </div>

            <div
              className="rounded-lg border p-2.5 space-y-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <p className="text-xs font-semibold">Backup Proyek (.editah)</p>
              <div className="grid grid-cols-2 gap-1.5">
                <a
                  href="/api/project/export"
                  data-testid="export-project-btn"
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-md border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>Backup</span>
                </a>
                <input
                  ref={projectImportRef}
                  type="file"
                  accept=".json,.editah"
                  onChange={(e) => void handleImportProjectFile(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => projectImportRef.current?.click()}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-md border text-[11px] font-semibold hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Import</span>
                </button>
              </div>
              <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                Format portabel siap pindah perangkat (termasuk Mobile V2).
              </p>
            </div>

            <div
              className="rounded-lg border p-2.5 space-y-1.5 text-[11px]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <p className="flex items-center gap-1.5 text-xs font-semibold">
                <Smartphone className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} aria-hidden="true" />
                <span>Buka di HP (Mobile V2 PWA)</span>
              </p>
              {companionInfo?.lanEnabled && companionInfo.lanUrls.length > 0 ? (
                <div className="space-y-1">
                  <p style={{ color: "var(--text-secondary)" }}>
                    Mode Wi-Fi LAN aktif. Buka alamat ini di browser HP:
                  </p>
                  {companionInfo.lanUrls.map((u) => (
                    <p
                      key={u}
                      className="rounded border px-2 py-1 font-mono text-[10px] break-all"
                      style={{ backgroundColor: "var(--bg-app)", borderColor: "var(--border)" }}
                    >
                      {u}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="leading-snug" style={{ color: "var(--text-muted)" }}>
                  Jalankan <code>EditAh-Mobile-LAN.cmd</code> di laptop untuk membuka &amp; menginstal EditAh! sebagai aplikasi PWA di HP dalam 1 Wi-Fi lokal.
                </p>
              )}
            </div>

            <CloudAccountCard />

            <a
              href="/motion-studio/index.html"
              target="_blank"
              rel="noreferrer"
              data-testid="open-motion-studio-link"
              className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md border text-xs font-bold transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "var(--accent)",
                color: "var(--accent)",
              }}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Buka Motion Logo Studio</span>
            </a>

            {hardware && (
              <div
                className="rounded-lg border p-2.5 space-y-1 text-[11px]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--text-secondary)",
                }}
              >
                <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
                  Hardware Aktif
                </p>
                <p className="truncate">{hardware.cpuModel}</p>
                <p>
                  {hardware.cpuCores} thread | {hardware.totalRamGb} GB RAM
                </p>
                <p>Encoder: {hardware.bestEncoderLabel}</p>
              </div>
            )}

            <div
              className="rounded-lg border p-2.5 space-y-1 text-[11px]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border)",
                color: "var(--text-secondary)",
              }}
            >
              <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
                Shortcut Cepat
              </p>
              <p>Space: Play / Pause</p>
              <p>J / K / L: Mundur / Stop / Maju</p>
              <p>V / B: Select / Split (Blade)</p>
              <p>Q / W: Ripple Trim Kiri / Kanan</p>
              <p>Ctrl+L: Lepas / Hubung A/V</p>
              <p>Delete: Hapus klip terpilih</p>
            </div>
          </div>
        )}
      </div>
      )}
    </aside>
  );
}
