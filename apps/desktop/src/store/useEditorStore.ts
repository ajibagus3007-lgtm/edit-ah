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
  CustomFontRecord,
  CustomLutRecord,
  deleteClip,
  DiskStatus,
  EditAhProject,
  editTranscriptWordText,
  EssentialSoundPresetId,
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
  splitClipAtTick,
  ticksToSeconds,
  toggleClipLink,
  toggleTranscriptWord,
  Track,
  TransformKeyframe,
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
  fetchHealth,
  fetchProject,
  fetchTranscriptionStatus,
  fetchWaveform,
  saveProject,
} from "../api/engineClient";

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
  applyClipTransition: (clipId: string, transition: ClipTransition) => void;
  applyAllTransitions: (transition: ClipTransition) => void;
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
        const [health, project, trStatus] = await Promise.all([
          fetchHealth(),
          fetchProject(),
          fetchTranscriptionStatus().catch(() => null),
        ]);
        set({
          bootState: "ready",
          hardware: health.hardware,
          disk: health.disk,
          history: createHistory(project),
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

    applyClipTransition: (clipId, transition) => {
      commitProject(setClipTransition(get().history.present, clipId, transition));
    },

    applyAllTransitions: (transition) => {
      const res = applyTransitionToAllScenes(get().history.present, transition);
      if (res.appliedCount === 0) {
        set({
          toast: {
            kind: "info",
            text: "Butuh minimal 2 klip di V1 Utama untuk transisi antar scene.",
          },
        });
        return;
      }
      commitProject(res.project);
      set({
        toast: {
          kind: "success",
          text: `Transisi diterapkan ke ${res.appliedCount} pergantian scene.`,
        },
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
        set({
          disk,
          toast: { kind: "success", text: "Cache proxy dibersihkan." },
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
