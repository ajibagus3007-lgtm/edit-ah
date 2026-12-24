import {
  addAssetToTimeline,
  addCustomFontRecord,
  addCustomLutRecord,
  addGraphicOverlay,
  analyzeTranscriptForRoughCut,
  applyEssentialSoundPreset,
  applyRoughCutToTimeline,
  applySmartStorytellingCut,
  applyTransitionToAllScenes,
  AssetTranscript,
  AudioRackConfig,
  AutoDuckingConfig,
  BUILT_IN_CREATOR_STYLES,
  CaptionConfig,
  ChromaKeyConfig,
  clearClipAudioKeyframes,
  ClipMotionConfig,
  ClipTransition,
  ClipVideoFx,
  ColorGradeConfig,
  computeTimelineDurationTicks,
  createDefaultProject,
  createHistory,
  CreatorStylePreset,
  CustomFontRecord,
  CustomLutRecord,
  deleteClip,
  DiskStatus,
  EditAhProject,
  editTranscriptWordText,
  EssentialSoundPresetId,
  getDefaultSfxIdForTransition,
  getDimensionsForAspectRatio,
  GraphicOverlayItem,
  HardwareProbeResult,
  KeyframeEasing,
  MediaAsset,
  mergeManualTranscriptEdits,
  moveClip,
  ProjectHistoryState,
  pushHistory,
  redoHistory,
  removeAssetFromProject,
  removeClipAudioKeyframe,
  removeClipTransformKeyframe,
  removeGraphicOverlay,
  rippleTrimToPlayhead,
  RoughCutConfig,
  secondsToTicks,
  setAssetTranscript,
  setClipChromaKey,
  setClipColorGrade,
  setClipMotion,
  setClipTransition,
  setClipVideoFx,
  SfxCatalogEntry,
  splitClipAtTick,
  ticksToSeconds,
  toggleClipLink,
  toggleTranscriptWord,
  Track,
  TransformKeyframe,
  TransitionType,
  trimClipEdge,
  undoHistory,
  updateAutoDucking,
  updateCaptionConfig,
  updateClipProperties,
  updateGraphicOverlay,
  updateRoughCutConfig,
  updateTrackAudioRack,
  updateTrackProperties,
  upsertClipAudioKeyframe,
  upsertClipTransformKeyframe,
} from "@editah/core";
import { create } from "zustand";
import {
  clearProxyCache,
  deleteMediaAsset,
  fetchHealth,
  fetchMediaBeats,
  fetchProject,
  fetchProxyStatuses,
  fetchSfxCatalog,
  fetchTranscriptionStatus,
  fetchWaveform,
  materializeSfxAsset,
  RamPerformanceProfile,
  saveProject,
  updateServerRamProfile,
} from "../api/engineClient";
import { ramFrameCache } from "../preview/ramFrameCache";
import { videoDeckPool } from "../preview/videoDeckPool";

export type ThemeMode = "dark" | "light";
export type WorkspaceMode = "express" | "pro";
export type EditorTool = "select" | "blade";
export type LeftTab = "media" | "roughcut" | "captions" | "creative" | "audio" | "project";
export type RightPanelTab = "clip" | "audio-rack";

function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem("editah-theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  return "dark";
}

function loadInitialWorkspace(): WorkspaceMode {
  try {
    const saved = localStorage.getItem("editah-workspace");
    if (saved === "pro" || saved === "express") return saved;
  } catch {
    // ignore storage errors
  }
  return "express";
}

function loadInitialRamProfile(): RamPerformanceProfile {
  try {
    const saved = localStorage.getItem("editah-ram-profile");
    if (saved === "saver" || saved === "balanced" || saved === "max") return saved;
  } catch {
    // ignore storage errors
  }
  return "balanced";
}

const MY_STYLES_KEY = "editah-my-styles-v1";

function loadInitialMyStyles(): CreatorStylePreset[] {
  try {
    const raw = localStorage.getItem(MY_STYLES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CreatorStylePreset[];
      if (Array.isArray(parsed)) {
        const customOnly = parsed.filter((p) => p && !p.builtIn && p.id && p.name);
        return [...BUILT_IN_CREATOR_STYLES, ...customOnly];
      }
    }
  } catch {
    // ignore storage errors
  }
  return [...BUILT_IN_CREATOR_STYLES];
}

function persistMyStyles(list: CreatorStylePreset[]): void {
  try {
    const customOnly = list.filter((p) => !p.builtIn);
    localStorage.setItem(MY_STYLES_KEY, JSON.stringify(customOnly));
  } catch {
    // ignore storage errors
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAutoSave(project: EditAhProject, setSaving: (msg: string) => void): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    setSaving("Menyimpan...");
    void saveProject(project)
      .then(() => setSaving("Tersimpan"))
      .catch(() => setSaving("Gagal simpan"));
  }, 450);
}

interface EditorState {
  bootState: "loading" | "ready" | "error";
  bootError: string | null;
  saveLabel: string;

  theme: ThemeMode;
  workspaceMode: WorkspaceMode;
  ramProfile: RamPerformanceProfile;
  proxyRevs: Record<string, number>;
  leftTab: LeftTab;
  rightPanelTab: RightPanelTab;
  audioRackOpen: boolean;
  selectedAudioTrackId: string;
  activeTool: EditorTool;
  snapEnabled: boolean;
  safeZoneVisible: boolean;
  exportModalOpen: boolean;

  hardware: HardwareProbeResult | null;
  disk: DiskStatus | null;
  systemFonts: string[];
  whisperLocalAvailable: boolean;
  sfxCatalog: SfxCatalogEntry[];
  musicBeatTicks: number[];
  musicBpm: number | null;
  myStyles: CreatorStylePreset[];

  history: ProjectHistoryState;
  waveforms: Record<string, number[]>;

  selectedClipId: string | null;
  playheadTicks: number;
  isPlaying: boolean;
  playbackRate: number;
  zoomPxPerSec: number;

  toast: { kind: "info" | "success" | "error"; text: string } | null;

  bootstrap: () => Promise<void>;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setRamProfile: (profile: RamPerformanceProfile) => void;
  refreshProxyStatuses: () => Promise<void>;
  setLeftTab: (tab: LeftTab) => void;
  setRightPanelTab: (tab: RightPanelTab) => void;
  openAudioRackForTrack: (trackId?: string) => void;
  closeAudioRack: () => void;
  setSelectedAudioTrackId: (trackId: string) => void;
  setActiveTool: (tool: EditorTool) => void;
  toggleSnap: () => void;
  toggleSafeZone: () => void;
  setExportModalOpen: (open: boolean) => void;
  setToast: (toast: EditorState["toast"]) => void;

  setPlayheadTicks: (ticks: number) => void;
  setPlaying: (playing: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  togglePlayPause: () => void;
  setZoomPxPerSec: (px: number) => void;
  selectClip: (clipId: string | null) => void;

  setProjectTitle: (title: string) => void;
  updateSettings: (patch: Partial<EditAhProject["settings"]>) => void;
  importAsset: (asset: MediaAsset, peaks?: number[], autoAdd?: boolean) => void;
  addAssetOnTimeline: (assetId: string) => void;
  removeAsset: (assetId: string) => Promise<void>;
  splitSelectedOrAtPlayhead: (clipId?: string, tick?: number) => void;
  trimClip: (clipId: string, edge: "start" | "end", tick: number, independentAudio?: boolean) => void;
  rippleTrim: (side: "left" | "right") => void;
  moveClipTo: (clipId: string, nextStartTicks: number) => void;
  removeClip: (clipId?: string, ripple?: boolean) => void;
  toggleLinkSelected: (clipId?: string) => void;
  updateClip: (
    clipId: string,
    patch: Parameters<typeof updateClipProperties>[2]
  ) => void;
  updateTrack: (
    trackId: string,
    patch: Partial<Pick<Track, "muted" | "solo" | "locked" | "volumeDb" | "pan">>
  ) => void;
  updateAudioRack: (
    trackId: string,
    updater: (rack: AudioRackConfig) => AudioRackConfig
  ) => void;
  applySoundPreset: (trackId: string, presetId: EssentialSoundPresetId) => void;
  setAutoDucking: (patch: Partial<AutoDuckingConfig>) => void;
  upsertAudioKeyframe: (
    clipId: string,
    offsetTicks: number,
    gainDb: number,
    keyframeId?: string
  ) => void;
  removeAudioKeyframe: (clipId: string, keyframeId: string) => void;
  clearAudioKeyframes: (clipId: string) => void;
  importAssetAtStart: (
    asset: MediaAsset,
    peaks: number[] | undefined,
    trackId: string,
    startTicks?: number
  ) => void;
  storeAnalyzedTranscript: (assetId: string, transcript: AssetTranscript) => void;
  updateRoughCut: (patch: Partial<RoughCutConfig>, reanalyzeAssetId?: string) => void;
  runSmartStoryCut: (assetId: string) => void;
  toggleWordCut: (assetId: string, wordId: string) => void;
  editWordText: (assetId: string, wordId: string, newText: string) => void;
  applyRelinkedProject: (project: EditAhProject, assetId: string, peaks: number[]) => void;
  replaceLoadedProject: (project: EditAhProject) => void;
  upsertTransformKeyframe: (
    clipId: string,
    offsetTicks: number,
    patch: Partial<Pick<TransformKeyframe, "x" | "y" | "scale" | "rotation" | "opacity">>,
    easing?: KeyframeEasing
  ) => void;
  removeTransformKeyframe: (clipId: string, keyframeId: string) => void;
  addOverlay: (item: Omit<GraphicOverlayItem, "id">) => void;
  updateOverlay: (overlayId: string, patch: Partial<Omit<GraphicOverlayItem, "id">>) => void;
  removeOverlay: (overlayId: string) => void;
  applyRoughCut: (assetId: string) => void;
  updateCaptions: (patch: Partial<CaptionConfig>) => void;
  addCustomFont: (font: CustomFontRecord) => void;
  applyClipTransition: (
    clipId: string,
    transition: ClipTransition,
    options?: { autoSfx?: boolean; sfxIdOverride?: string }
  ) => void;
  applyAllTransitions: (
    transition: ClipTransition,
    options?: { autoSfx?: boolean; sfxIdOverride?: string }
  ) => void;
  clearTransitionSfx: () => void;
  detectMusicBeats: () => Promise<void>;
  clearMusicBeats: () => void;
  saveCurrentAsMyStyle: (name: string) => void;
  deleteMyStyle: (id: string) => void;
  applyMyStyle: (styleId: string) => void;
  applyClipVideoFx: (clipId: string, patch: Partial<ClipVideoFx>) => void;
  applyClipColor: (clipId: string, patch: Partial<ColorGradeConfig>) => void;
  applyClipMotion: (clipId: string, patch: Partial<ClipMotionConfig>) => void;
  applyClipChroma: (clipId: string, patch: Partial<ChromaKeyConfig>) => void;
  registerCustomLut: (lut: CustomLutRecord, clipId?: string) => void;
  undo: () => void;
  redo: () => void;
  clearCache: () => Promise<void>;
}

const initialTheme = typeof window !== "undefined" ? loadInitialTheme() : "dark";
const initialWorkspace = typeof window !== "undefined" ? loadInitialWorkspace() : "express";
const initialRamProfile = typeof window !== "undefined" ? loadInitialRamProfile() : "balanced";
const initialMyStyles = typeof window !== "undefined" ? loadInitialMyStyles() : [...BUILT_IN_CREATOR_STYLES];
if (typeof window !== "undefined") {
  ramFrameCache.setProfile(initialRamProfile);
}

export const useEditorStore = create<EditorState>((set, get) => {
  const commitProject = (next: EditAhProject) => {
    const prev = get().history;
    if (next === prev.present) return;
    set({ history: pushHistory(prev, next) });
    scheduleAutoSave(next, (saveLabel) => set({ saveLabel }));
  };

  return {
    bootState: "loading",
    bootError: null,
    saveLabel: "Tersimpan",

    theme: initialTheme,
    workspaceMode: initialWorkspace,
    ramProfile: initialRamProfile,
    proxyRevs: {},
    leftTab: "media",
    rightPanelTab: "clip",
    audioRackOpen: false,
    selectedAudioTrackId: "a1-dialogue",
    activeTool: "select",
    snapEnabled: true,
    safeZoneVisible: false,
    exportModalOpen: false,

    hardware: null,
    disk: null,
    systemFonts: ["Arial", "Segoe UI", "Impact", "Verdana"],
    whisperLocalAvailable: false,
    sfxCatalog: [],
    musicBeatTicks: [],
    musicBpm: null,
    myStyles: initialMyStyles,

    history: createHistory(createDefaultProject("Edit Ah! Proyek Pertamaku")),
    waveforms: {},

    selectedClipId: null,
    playheadTicks: 0,
    isPlaying: false,
    playbackRate: 1,
    zoomPxPerSec: 88,

    toast: null,

    bootstrap: async () => {
      document.documentElement.setAttribute("data-theme", get().theme);
      set({ bootState: "loading", bootError: null });
      try {
        void updateServerRamProfile(get().ramProfile);
        const [health, project, trStatus, proxyMap, sfxCatalog] = await Promise.all([
          fetchHealth(),
          fetchProject(),
          fetchTranscriptionStatus().catch(() => null),
          fetchProxyStatuses().catch(() => ({} as Record<string, { proxyReady: boolean; proxyRev: number }>)),
          fetchSfxCatalog().catch(() => [] as SfxCatalogEntry[]),
        ]);
        const proxyRevs: Record<string, number> = {};
        for (const [id, st] of Object.entries(proxyMap)) {
          if (st.proxyReady && st.proxyRev > 0) proxyRevs[id] = st.proxyRev;
        }
        set({
          bootState: "ready",
          hardware: health.hardware,
          disk: health.disk,
          history: createHistory(project),
          proxyRevs,
          sfxCatalog,
          saveLabel: "Tersimpan",
          ...(trStatus
            ? {
                systemFonts: trStatus.systemFonts,
                whisperLocalAvailable: trStatus.whisperLocalAvailable,
              }
            : {}),
        });

        // Preload waveforms lazily for existing audio-bearing assets
        const audioAssets = Object.values(project.assets).filter((a) => a.hasAudio);
        for (const asset of audioAssets) {
          void fetchWaveform(asset.id).then((peaks) => {
            if (peaks.length > 0) {
              set((s) => ({ waveforms: { ...s.waveforms, [asset.id]: peaks } }));
            }
          });
        }
      } catch (err) {
        set({
          bootState: "error",
          bootError:
            err instanceof Error
              ? err.message
              : "Tidak dapat terhubung ke engine lokal Edit Ah!.",
        });
      }
    },

    setTheme: (theme) => {
      document.documentElement.setAttribute("data-theme", theme);
      try {
        localStorage.setItem("editah-theme", theme);
      } catch {
        // ignore
      }
      set({ theme });
    },

    toggleTheme: () => {
      const next: ThemeMode = get().theme === "dark" ? "light" : "dark";
      get().setTheme(next);
    },

    setWorkspaceMode: (workspaceMode) => {
      try {
        localStorage.setItem("editah-workspace", workspaceMode);
      } catch {
        // ignore
      }
      set({ workspaceMode });
    },

    setRamProfile: (ramProfile) => {
      ramFrameCache.setProfile(ramProfile);
      try {
        localStorage.setItem("editah-ram-profile", ramProfile);
      } catch {
        // ignore
      }
      void updateServerRamProfile(ramProfile);
      set({ ramProfile });
    },

    refreshProxyStatuses: async () => {
      try {
        const map = await fetchProxyStatuses();
        const prev = get().proxyRevs;
        let changed = false;
        const next: Record<string, number> = { ...prev };
        for (const [id, st] of Object.entries(map)) {
          if (st.proxyReady && st.proxyRev > 0 && next[id] !== st.proxyRev) {
            next[id] = st.proxyRev;
            changed = true;
          }
        }
        if (changed) set({ proxyRevs: next });
      } catch {
        // ignore transient poll errors
      }
    },

    setLeftTab: (leftTab) => set({ leftTab }),
    setRightPanelTab: (rightPanelTab) => set({ rightPanelTab }),
    openAudioRackForTrack: (trackId) =>
      set((s) => ({
        audioRackOpen: true,
        rightPanelTab: "audio-rack",
        selectedAudioTrackId: trackId ?? s.selectedAudioTrackId,
      })),
    closeAudioRack: () => set({ audioRackOpen: false, rightPanelTab: "clip" }),
    setSelectedAudioTrackId: (selectedAudioTrackId) => set({ selectedAudioTrackId }),
    setActiveTool: (activeTool) => set({ activeTool }),
    toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
    toggleSafeZone: () => set((s) => ({ safeZoneVisible: !s.safeZoneVisible })),
    setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),
    setToast: (toast) => set({ toast }),

    setPlayheadTicks: (ticks) => {
      const total = computeTimelineDurationTicks(get().history.present);
      const maxTick = Math.max(total, secondsToTicks(10));
      set({ playheadTicks: Math.max(0, Math.min(maxTick, Math.round(ticks))) });
    },

    setPlaying: (isPlaying) => set({ isPlaying }),
    setPlaybackRate: (playbackRate) => set({ playbackRate }),

    togglePlayPause: () => {
      const s = get();
      const total = computeTimelineDurationTicks(s.history.present);
      if (!s.isPlaying && total > 0 && s.playheadTicks >= total - 4000) {
        set({ playheadTicks: 0, isPlaying: true, playbackRate: 1 });
        return;
      }
      set({ isPlaying: !s.isPlaying, playbackRate: 1 });
    },

    setZoomPxPerSec: (px) =>
      set({ zoomPxPerSec: Math.min(240, Math.max(20, Math.round(px))) }),

    selectClip: (selectedClipId) => set({ selectedClipId }),

    setProjectTitle: (title) => {
      const cur = get().history.present;
      commitProject({ ...cur, title, updatedAt: new Date().toISOString() });
    },

    updateSettings: (patch) => {
      const cur = get().history.present;
      const nextRatio = patch.aspectRatio ?? cur.settings.aspectRatio;
      const dims = getDimensionsForAspectRatio(nextRatio, "1080p");
      commitProject({
        ...cur,
        settings: {
          ...cur.settings,
          ...patch,
          width: patch.aspectRatio ? dims.width : cur.settings.width,
          height: patch.aspectRatio ? dims.height : cur.settings.height,
        },
        updatedAt: new Date().toISOString(),
      });
    },

    importAsset: (asset, peaks, autoAdd = false) => {
      if (peaks && peaks.length > 0) {
        set((s) => ({ waveforms: { ...s.waveforms, [asset.id]: peaks } }));
      }
      const cur = get().history.present;
      if (autoAdd) {
        const res = addAssetToTimeline(cur, asset);
        commitProject(res.project);
        if (res.createdClipIds[0]) {
          set({ selectedClipId: res.createdClipIds[0] });
        }
        return;
      }
      commitProject({
        ...cur,
        assets: { ...cur.assets, [asset.id]: asset },
        updatedAt: new Date().toISOString(),
      });
    },

    addAssetOnTimeline: (assetId) => {
      const cur = get().history.present;
      const asset = cur.assets[assetId];
      if (!asset) return;
      const res = addAssetToTimeline(cur, asset);
      commitProject(res.project);
      if (res.createdClipIds[0]) {
        set({ selectedClipId: res.createdClipIds[0] });
      }
      set({ toast: { kind: "success", text: `"${asset.name}" ditambahkan ke timeline.` } });
    },

    removeAsset: async (assetId) => {
      const state = get();
      const cur = state.history.present;
      const asset = cur.assets[assetId];
      if (!asset) return;

      const selectedClip = state.selectedClipId
        ? cur.tracks.flatMap((t) => t.clips).find((c) => c.id === state.selectedClipId)
        : null;
      const assetUsedOnTimeline = cur.tracks.some((t) =>
        t.clips.some((c) => c.assetId === assetId)
      );
      const { project: next, removedClipCount } = removeAssetFromProject(cur, assetId);

      if (assetUsedOnTimeline && state.isPlaying) {
        set({ isPlaying: false });
      }

      commitProject(next);

      set((s) => {
        const nextWaveforms = { ...s.waveforms };
        delete nextWaveforms[assetId];
        const nextProxyRevs = { ...s.proxyRevs };
        delete nextProxyRevs[assetId];
        const hasMusicClips =
          next.tracks.find((t) => t.role === "music")?.clips.length ?? 0;
        const shouldClearBeats = asset.kind === "audio" && hasMusicClips === 0;
        return {
          waveforms: nextWaveforms,
          proxyRevs: nextProxyRevs,
          ...(selectedClip?.assetId === assetId ? { selectedClipId: null } : {}),
          ...(shouldClearBeats ? { musicBeatTicks: [], musicBpm: null } : {}),
        };
      });

      ramFrameCache.evictAsset(assetId);
      videoDeckPool.disposeAsset(assetId);

      try {
        await deleteMediaAsset(assetId);
        set({
          toast: {
            kind: "success",
            text:
              removedClipCount > 0
                ? `"${asset.name}" dihapus (${removedClipCount} klip di timeline ikut dihapus).`
                : `"${asset.name}" dihapus dari proyek dan penyimpanan lokal.`,
          },
        });
      } catch (err) {
        set({
          toast: {
            kind: "error",
            text:
              err instanceof Error
                ? `Media dihapus dari proyek, tetapi gagal menghapus file lokal: ${err.message}`
                : "Media dihapus dari proyek, tetapi file lokal gagal dihapus.",
          },
        });
      }
    },

    splitSelectedOrAtPlayhead: (clipId, tick) => {
      const s = get();
      const targetTick = tick ?? s.playheadTicks;
      let targetClipId = clipId ?? s.selectedClipId;

      if (!targetClipId) {
        for (const t of s.history.present.tracks) {
          const hit = t.clips.find(
            (c) =>
              targetTick > c.timelineStartTicks &&
              targetTick < c.timelineStartTicks + c.durationTicks
          );
          if (hit) {
            targetClipId = hit.id;
            break;
          }
        }
      }
      if (!targetClipId) {
        set({ toast: { kind: "info", text: "Posisikan playhead di tengah klip untuk Split." } });
        return;
      }

      const res = splitClipAtTick(s.history.present, targetClipId, targetTick);
      if (!res.rightClipId) {
        set({ toast: { kind: "info", text: "Playhead terlalu dekat dengan ujung klip." } });
        return;
      }
      commitProject(res.project);
      set({ selectedClipId: res.rightClipId });
    },

    trimClip: (clipId, edge, tick, independentAudio = false) => {
      const cur = get().history.present;
      const next = trimClipEdge(cur, clipId, edge, tick, { independentAudio });
      commitProject(next);
    },

    rippleTrim: (side) => {
      const s = get();
      let targetClipId = s.selectedClipId;
      if (!targetClipId) {
        for (const t of s.history.present.tracks) {
          const hit = t.clips.find(
            (c) =>
              s.playheadTicks > c.timelineStartTicks &&
              s.playheadTicks < c.timelineStartTicks + c.durationTicks
          );
          if (hit) {
            targetClipId = hit.id;
            break;
          }
        }
      }
      if (!targetClipId) return;
      const next = rippleTrimToPlayhead(s.history.present, targetClipId, side, s.playheadTicks);
      commitProject(next);
    },

    moveClipTo: (clipId, nextStartTicks) => {
      const next = moveClip(get().history.present, clipId, nextStartTicks);
      commitProject(next);
    },

    removeClip: (clipId, ripple) => {
      const targetId = clipId ?? get().selectedClipId;
      if (!targetId) return;
      const next = deleteClip(get().history.present, targetId, ripple !== undefined ? { ripple } : undefined);
      commitProject(next);
      set({ selectedClipId: null });
    },

    toggleLinkSelected: (clipId) => {
      const targetId = clipId ?? get().selectedClipId;
      if (!targetId) return;
      const res = toggleClipLink(get().history.present, targetId);
      if (res.project !== get().history.present) {
        commitProject(res.project);
        set({
          toast: {
            kind: "info",
            text: res.linked
              ? "Audio dan video kembali terhubung."
              : "Audio dilepas dari video (siap J-Cut / L-Cut).",
          },
        });
      }
    },

    updateClip: (clipId, patch) => {
      const next = updateClipProperties(get().history.present, clipId, patch);
      commitProject(next);
    },

    updateTrack: (trackId, patch) => {
      const next = updateTrackProperties(get().history.present, trackId, patch);
      commitProject(next);
    },

    updateAudioRack: (trackId, updater) => {
      const next = updateTrackAudioRack(get().history.present, trackId, updater);
      commitProject(next);
    },

    applySoundPreset: (trackId, presetId) => {
      const next = applyEssentialSoundPreset(get().history.present, trackId, presetId);
      commitProject(next);
      set({
        selectedAudioTrackId: trackId,
        toast: { kind: "success", text: "Preset Essential Sound diterapkan." },
      });
    },

    setAutoDucking: (patch) => {
      const next = updateAutoDucking(get().history.present, patch);
      commitProject(next);
    },

    upsertAudioKeyframe: (clipId, offsetTicks, gainDb, keyframeId) => {
      const next = upsertClipAudioKeyframe(
        get().history.present,
        clipId,
        offsetTicks,
        gainDb,
        keyframeId
      );
      commitProject(next);
    },

    removeAudioKeyframe: (clipId, keyframeId) => {
      const next = removeClipAudioKeyframe(get().history.present, clipId, keyframeId);
      commitProject(next);
    },

    clearAudioKeyframes: (clipId) => {
      const next = clearClipAudioKeyframes(get().history.present, clipId);
      commitProject(next);
    },

    importAssetAtStart: (asset, peaks, trackId, startTicks = 0) => {
      if (peaks && peaks.length > 0) {
        set((s) => ({ waveforms: { ...s.waveforms, [asset.id]: peaks } }));
      }
      const res = addAssetToTimeline(get().history.present, asset, { trackId, startTicks });
      commitProject(res.project);
      if (res.createdClipIds[0]) {
        set({ selectedClipId: res.createdClipIds[0] });
      }
    },

    storeAnalyzedTranscript: (assetId, transcript) => {
      const cur = get().history.present;
      const merged = mergeManualTranscriptEdits(cur.transcripts[assetId], transcript);
      const analyzed = analyzeTranscriptForRoughCut(merged, cur.roughCut);
      const next = setAssetTranscript(cur, analyzed);
      commitProject(next);
      const keptEdits = analyzed.words.filter((w) => w.manuallyEdited).length;
      set({
        toast: {
          kind: "success",
          text:
            keptEdits > 0
              ? `Transkrip selesai (${analyzed.words.length} kata, ${keptEdits} koreksi manual dipertahankan).`
              : `Transkrip selesai (${analyzed.words.length} kata terdeteksi).`,
        },
      });
    },

    updateRoughCut: (patch, reanalyzeAssetId) => {
      let next = updateRoughCutConfig(get().history.present, patch);
      if (reanalyzeAssetId && next.transcripts[reanalyzeAssetId]) {
        const reanalyzed = analyzeTranscriptForRoughCut(
          next.transcripts[reanalyzeAssetId],
          next.roughCut
        );
        next = setAssetTranscript(next, reanalyzed);
      }
      commitProject(next);
    },

    runSmartStoryCut: (assetId) => {
      const cur = get().history.present;
      const tr = cur.transcripts[assetId];
      if (!tr) return;
      const story = applySmartStorytellingCut(tr);
      commitProject(setAssetTranscript(cur, story));
      set({
        toast: {
          kind: "success",
          text: "Struktur Hook / Isi / CTA dan saran Story Cut diterapkan.",
        },
      });
    },

    toggleWordCut: (assetId, wordId) => {
      const next = toggleTranscriptWord(get().history.present, assetId, wordId);
      commitProject(next);
    },

    editWordText: (assetId, wordId, newText) => {
      const next = editTranscriptWordText(get().history.present, assetId, wordId, newText);
      commitProject(next);
    },

    applyRelinkedProject: (project, assetId, peaks) => {
      commitProject(project);
      if (peaks && peaks.length > 0) {
        set((s) => ({ waveforms: { ...s.waveforms, [assetId]: peaks } }));
      }
    },

    replaceLoadedProject: (project) => {
      set({
        history: createHistory(project),
        selectedClipId: null,
        playheadTicks: 0,
        saveLabel: "Tersimpan",
      });
    },

    upsertTransformKeyframe: (clipId, offsetTicks, patch, easing = "ease-out") => {
      const next = upsertClipTransformKeyframe(
        get().history.present,
        clipId,
        offsetTicks,
        patch,
        easing
      );
      commitProject(next);
    },

    removeTransformKeyframe: (clipId, keyframeId) => {
      const next = removeClipTransformKeyframe(get().history.present, clipId, keyframeId);
      commitProject(next);
    },

    addOverlay: (item) => {
      const res = addGraphicOverlay(get().history.present, item);
      commitProject(res.project);
    },

    updateOverlay: (overlayId, patch) => {
      const next = updateGraphicOverlay(get().history.present, overlayId, patch);
      commitProject(next);
    },

    removeOverlay: (overlayId) => {
      const next = removeGraphicOverlay(get().history.present, overlayId);
      commitProject(next);
    },

    applyRoughCut: (assetId) => {
      const res = applyRoughCutToTimeline(get().history.present, assetId);
      if (res.sliceCount === 0) {
        set({ toast: { kind: "info", text: "Tidak ada segmen aktif untuk diterapkan." } });
        return;
      }
      commitProject(res.project);
      set({
        playheadTicks: 0,
        selectedClipId: null,
        toast: {
          kind: "success",
          text: `Rough cut diterapkan: ${res.sliceCount} klip, hemat ${ticksToSeconds(res.savedTicks).toFixed(1)}d.`,
        },
      });
    },

    updateCaptions: (patch) => {
      const next = updateCaptionConfig(get().history.present, patch);
      commitProject(next);
    },

    addCustomFont: (font) => {
      let next = addCustomFontRecord(get().history.present, font);
      next = updateCaptionConfig(next, {
        fontFamily: font.familyName,
        customFontFile: font.fileName,
      });
      commitProject(next);
    },

    applyClipTransition: (clipId, transition, options) => {
      const current = get().history.present;
      const next = setClipTransition(current, clipId, transition);
      commitProject(next);

      if (options?.autoSfx && transition.type !== "none") {
        const clip = next.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId);
        if (clip) {
          const sfxId = options.sfxIdOverride || getDefaultSfxIdForTransition(transition.type);
          void materializeSfxAsset(sfxId)
            .then(({ asset, peaks, syncAtSec }) => {
              const latest = get().history.present;
              const sfxTrack = latest.tracks.find((t) => t.role === "sfx");
              if (!sfxTrack) return;
              const boundary = clip.timelineStartTicks;
              const syncTicks = secondsToTicks(syncAtSec);
              const rawStart = boundary - syncTicks;
              const trimIn = rawStart < 0 ? -rawStart : 0;
              const dur = Math.max(24000, asset.durationTicks - trimIn);
              if (dur <= 24000) return;

              const updatedTracks = latest.tracks.map((t) => {
                if (t.id !== sfxTrack.id) return t;
                const filtered = t.clips.filter(
                  (c) =>
                    !(
                      c.label.startsWith("SFX:") &&
                      Math.abs(c.timelineStartTicks + secondsToTicks(syncAtSec) - boundary) <
                        secondsToTicks(0.5)
                    )
                );
                return {
                  ...t,
                  clips: [
                    ...filtered,
                    {
                      id: `sfx-clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                      assetId: asset.id,
                      label: asset.name,
                      kind: "audio" as const,
                      timelineStartTicks: Math.max(0, rawStart),
                      durationTicks: dur,
                      sourceInTicks: trimIn,
                      sourceOutTicks: asset.durationTicks,
                      speed: 1,
                      preservePitch: true,
                      transform: { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 },
                      audio: {
                        gainDb: -4,
                        fadeInMs: 10,
                        fadeOutMs: 40,
                        channelMode: "stereo" as const,
                        muted: false,
                        autoDeClickMs: 8,
                        keyframes: [],
                      },
                    },
                  ].sort((a, b) => a.timelineStartTicks - b.timelineStartTicks),
                };
              });

              commitProject({
                ...latest,
                updatedAt: new Date().toISOString(),
                assets: { ...latest.assets, [asset.id]: asset },
                tracks: updatedTracks,
              });
              set((s) => ({ waveforms: { ...s.waveforms, [asset.id]: peaks } }));
            })
            .catch(() => undefined);
        }
      }
    },

    applyAllTransitions: (transition, options) => {
      const res = applyTransitionToAllScenes(get().history.present, transition);
      if (res.appliedCount === 0 && transition.type !== "none") {
        set({
          toast: {
            kind: "info",
            text: "Butuh minimal 2 klip di V1 Utama untuk transisi antar scene.",
          },
        });
        return;
      }

      if (transition.type === "none") {
        // Also remove auto-placed transition SFX clips from A3 SFX
        const cleanedTracks = res.project.tracks.map((t) =>
          t.role === "sfx"
            ? { ...t, clips: t.clips.filter((c) => !c.label.startsWith("SFX:")) }
            : t
        );
        commitProject({ ...res.project, tracks: cleanedTracks });
        set({ toast: { kind: "info", text: "Semua transisi & SFX otomatis dihapus." } });
        return;
      }

      commitProject(res.project);

      if (options?.autoSfx) {
        const sfxId = options.sfxIdOverride || getDefaultSfxIdForTransition(transition.type);
        const mainClips = [...(res.project.tracks.find((t) => t.role === "main")?.clips ?? [])].sort(
          (a, b) => a.timelineStartTicks - b.timelineStartTicks
        );
        const boundaries = mainClips.slice(1).map((c) => c.timelineStartTicks);
        void materializeSfxAsset(sfxId)
          .then(({ asset, peaks, syncAtSec }) => {
            const latest = get().history.present;
            const sfxTrack = latest.tracks.find((t) => t.role === "sfx");
            if (!sfxTrack) return;
            const syncTicks = secondsToTicks(syncAtSec);

            const newSfxClips = boundaries
              .map((boundary, idx) => {
                const rawStart = boundary - syncTicks;
                const trimIn = rawStart < 0 ? -rawStart : 0;
                const dur = Math.max(24000, asset.durationTicks - trimIn);
                return {
                  id: `sfx-auto-${idx}-${Date.now().toString(36)}`,
                  assetId: asset.id,
                  label: asset.name,
                  kind: "audio" as const,
                  timelineStartTicks: Math.max(0, rawStart),
                  durationTicks: dur,
                  sourceInTicks: trimIn,
                  sourceOutTicks: asset.durationTicks,
                  speed: 1,
                  preservePitch: true,
                  transform: { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 },
                  audio: {
                    gainDb: -4,
                    fadeInMs: 10,
                    fadeOutMs: 40,
                    channelMode: "stereo" as const,
                    muted: false,
                    autoDeClickMs: 8,
                    keyframes: [],
                  },
                };
              })
              .filter((c) => c.durationTicks > 24000);

            const updatedTracks = latest.tracks.map((t) => {
              if (t.id !== sfxTrack.id) return t;
              const manualOnly = t.clips.filter((c) => !c.label.startsWith("SFX:"));
              return {
                ...t,
                clips: [...manualOnly, ...newSfxClips].sort(
                  (a, b) => a.timelineStartTicks - b.timelineStartTicks
                ),
              };
            });

            commitProject({
              ...latest,
              updatedAt: new Date().toISOString(),
              assets: { ...latest.assets, [asset.id]: asset },
              tracks: updatedTracks,
            });
            set((s) => ({ waveforms: { ...s.waveforms, [asset.id]: peaks } }));
            set({
              toast: {
                kind: "success",
                text: `Transisi + SFX CC0 otomatis dipasang di ${res.appliedCount} scene.`,
              },
            });
          })
          .catch(() => {
            set({
              toast: {
                kind: "success",
                text: `Transisi diterapkan ke ${res.appliedCount} scene.`,
              },
            });
          });
      } else {
        set({
          toast: {
            kind: "success",
            text: `Transisi diterapkan ke ${res.appliedCount} pergantian scene.`,
          },
        });
      }
    },

    clearTransitionSfx: () => {
      const latest = get().history.present;
      const updatedTracks = latest.tracks.map((t) =>
        t.role === "sfx"
          ? { ...t, clips: t.clips.filter((c) => !c.label.startsWith("SFX:")) }
          : t
      );
      commitProject({ ...latest, tracks: updatedTracks });
      set({ toast: { kind: "info", text: "SFX transisi di track A3 SFX dihapus." } });
    },

    detectMusicBeats: async () => {
      const proj = get().history.present;
      const musicTrack = proj.tracks.find((t) => t.role === "music" && t.clips.length > 0);
      const targetClip = musicTrack?.clips[0] ?? proj.tracks.find((t) => t.role === "dialogue")?.clips[0];
      if (!targetClip) {
        set({
          toast: {
            kind: "info",
            text: "Tambahkan musik di track A2 Musik terlebih dahulu untuk deteksi beat.",
          },
        });
        return;
      }
      try {
        const res = await fetchMediaBeats(targetClip.assetId);
        // Shift detected source beats to clip's timeline position
        const offsetTicks = targetClip.timelineStartTicks - targetClip.sourceInTicks;
        const shifted = res.beatTicks
          .map((t) => Math.round(t / targetClip.speed + offsetTicks))
          .filter((t) => t >= targetClip.timelineStartTicks && t <= targetClip.timelineStartTicks + targetClip.durationTicks);
        set({ musicBeatTicks: shifted, musicBpm: res.bpm });
        set({
          toast: {
            kind: shifted.length > 0 ? "success" : "info",
            text:
              shifted.length > 0
                ? `${shifted.length} marker beat terdeteksi${res.bpm ? ` (~${res.bpm} BPM)` : ""} di ruler timeline.`
                : "Belum ada puncak beat tegas yang terdeteksi di audio ini.",
          },
        });
      } catch {
        set({ toast: { kind: "error", text: "Gagal menganalisis beat musik." } });
      }
    },

    clearMusicBeats: () => {
      set({ musicBeatTicks: [], musicBpm: null });
      set({ toast: { kind: "info", text: "Marker beat musik dibersihkan." } });
    },

    saveCurrentAsMyStyle: (rawName) => {
      const name = rawName.trim().slice(0, 40);
      if (!name) return;
      const proj = get().history.present;
      const mainClips = proj.tracks.find((t) => t.role === "main")?.clips ?? [];
      const sampleTr = mainClips.find((c) => c.transitionIn && c.transitionIn.type !== "none")?.transitionIn;
      const sampleClip = mainClips[0];
      const colorLookId =
        sampleClip?.colorGrade?.lookId && sampleClip.colorGrade.lookId !== "custom"
          ? sampleClip.colorGrade.lookId
          : "natural";

      const preset: CreatorStylePreset = {
        id: `custom-${Date.now().toString(36)}`,
        name,
        builtIn: false,
        captionStyleId: proj.captions.styleId,
        captionFontFamily: proj.captions.fontFamily,
        captionPosition: proj.captions.position,
        transitionType: (sampleTr?.type && sampleTr.type !== "none" ? sampleTr.type : "smoothleft") as Exclude<TransitionType, "none">,
        transitionDurationSec: sampleTr?.durationSec ?? 0.35,
        autoSfx: true,
        colorLookId,
        videoFxId: sampleClip?.videoFx?.presetId ?? "none",
        preferredBrollCategory: "kinetic-quote",
      };
      const next = [...get().myStyles, preset];
      persistMyStyles(next);
      set({
        myStyles: next,
        toast: { kind: "success", text: `Preset "${name}" disimpan ke Gaya Saya.` },
      });
    },

    deleteMyStyle: (id) => {
      const next = get().myStyles.filter((s) => s.builtIn || s.id !== id);
      persistMyStyles(next);
      set({ myStyles: next });
    },

    applyMyStyle: (styleId) => {
      const preset = get().myStyles.find((s) => s.id === styleId);
      if (!preset) return;
      let next = updateCaptionConfig(get().history.present, {
        enabled: true,
        styleId: preset.captionStyleId,
        fontFamily: preset.captionFontFamily,
        position: preset.captionPosition,
      });

      const mainClips = next.tracks.find((t) => t.role === "main")?.clips ?? [];
      for (const c of mainClips) {
        next = setClipColorGrade(next, c.id, { lookId: preset.colorLookId });
        next = setClipVideoFx(next, c.id, {
          presetId: preset.videoFxId,
          intensity: preset.videoFxId === "none" ? 0 : 0.55,
        });
      }

      commitProject(next);
      if (mainClips.length >= 2) {
        get().applyAllTransitions(
          { type: preset.transitionType, durationSec: preset.transitionDurationSec },
          { autoSfx: preset.autoSfx }
        );
      }
      set({
        toast: { kind: "success", text: `Gaya "${preset.name}" diterapkan ke proyek.` },
      });
    },

    applyClipVideoFx: (clipId, patch) => {
      commitProject(setClipVideoFx(get().history.present, clipId, patch));
    },

    applyClipColor: (clipId, patch) => {
      commitProject(setClipColorGrade(get().history.present, clipId, patch));
    },

    applyClipMotion: (clipId, patch) => {
      commitProject(setClipMotion(get().history.present, clipId, patch));
    },

    applyClipChroma: (clipId, patch) => {
      commitProject(setClipChromaKey(get().history.present, clipId, patch));
    },

    registerCustomLut: (lut, clipId) => {
      let next = addCustomLutRecord(get().history.present, lut);
      if (clipId) {
        next = setClipColorGrade(next, clipId, { lutFileName: lut.fileName });
      }
      commitProject(next);
    },

    undo: () => {
      const prev = get().history;
      const next = undoHistory(prev);
      if (next !== prev) {
        set({ history: next });
        scheduleAutoSave(next.present, (saveLabel) => set({ saveLabel }));
      }
    },

    redo: () => {
      const prev = get().history;
      const next = redoHistory(prev);
      if (next !== prev) {
        set({ history: next });
        scheduleAutoSave(next.present, (saveLabel) => set({ saveLabel }));
      }
    },

    clearCache: async () => {
      try {
        const disk = await clearProxyCache();
        ramFrameCache.clearAll();
        videoDeckPool.disposeAll();
        set({
          disk,
          proxyRevs: {},
          toast: { kind: "success", text: "Cache proxy & frame RAM dibersihkan." },
        });
      } catch (err) {
        set({
          toast: {
            kind: "error",
            text: err instanceof Error ? err.message : "Gagal membersihkan cache.",
          },
        });
      }
    },
  };
});
