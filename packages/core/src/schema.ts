import { MIN_CLIP_DURATION_TICKS, TICKS_PER_SECOND } from "./timebase.js";

export type AspectRatio = "9:16" | "16:9" | "1:1" | "4:5";
export type FpsOption = 24 | 25 | 30 | 60;
export type ExportResolution = "720p" | "1080p";
export type LoudnessTarget = -14 | -16 | -23;
export type TrackKind = "video" | "audio";
export type TrackRole = "overlay" | "main" | "dialogue" | "music";
export type AssetKind = "video" | "audio" | "image";
export type AudioChannelMode = "stereo" | "mono-sum" | "fill-left" | "fill-right";
export type EqBandType = "highpass" | "peaking" | "highshelf" | "lowpass";
export type EssentialSoundPresetId =
  | "flat-reset"
  | "clear-talking-head"
  | "podcast-warm"
  | "outdoor-cleanup"
  | "broadcast-crisp";

export interface EqBandConfig {
  id: string;
  label: string;
  type: EqBandType;
  enabled: boolean;
  freqHz: number;
  gainDb: number;
  q: number;
}

export interface ParametricEqConfig {
  enabled: boolean;
  bands: EqBandConfig[];
}

export interface DenoiseConfig {
  enabled: boolean;
  reductionDb: number;     // 0 .. 30
  noiseFloorDb: number;    // -60 .. -20
  gateEnabled: boolean;
  gateThresholdDb: number; // -60 .. -10
}

export interface DeEsserConfig {
  enabled: boolean;
  intensity: number;       // 0 .. 1
  maxReduction: number;    // 0 .. 1
  frequencyNorm: number;   // 0 .. 1 (4kHz .. 10kHz)
  listenSibilance: boolean;
}

export interface CompressorConfig {
  enabled: boolean;
  thresholdDb: number;     // -40 .. 0
  ratio: number;           // 1 .. 20
  attackMs: number;        // 1 .. 100
  releaseMs: number;       // 20 .. 1000
  kneeDb: number;          // 0 .. 12
  makeupDb: number;        // 0 .. 18
}

export interface AudioRackConfig {
  eq: ParametricEqConfig;
  denoise: DenoiseConfig;
  deEsser: DeEsserConfig;
  compressor: CompressorConfig;
  activePresetId: EssentialSoundPresetId | "custom";
}

export interface AudioKeyframe {
  id: string;
  offsetTicks: number;     // 0 .. clip.durationTicks
  gainDb: number;          // -36 .. +12
}

export interface AutoDuckingConfig {
  enabled: boolean;
  duckAmountDb: number;    // -24 .. -3
  thresholdDb: number;     // -40 .. -10
  attackMs: number;        // 20 .. 500
  releaseMs: number;       // 100 .. 1200
}

export type TranscriptWordStatus =
  | "keep"
  | "cut-silence"
  | "cut-filler"
  | "cut-retake"
  | "cut-story"
  | "cut-manual";

export interface TranscriptWord {
  id: string;
  text: string;
  startTicks: number;
  endTicks: number;
  confidence: number;
  status: TranscriptWordStatus;
  reason?: string;
  segmentId: string;
  manuallyEdited?: boolean;
}

export type WhisperModelId = "tiny-q5_1" | "base-q5_1" | "small-q5_1";

export interface LocalWhisperModelInfo {
  id: WhisperModelId;
  name: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  description: string;
  recommended: boolean;
  license: string;
  installed: boolean;
  installedBytes: number;
}

export type LocalAiDownloadStage =
  | "idle"
  | "downloading-runtime"
  | "extracting-runtime"
  | "downloading-model"
  | "verifying-sha256"
  | "done"
  | "error"
  | "cancelled";

export interface LocalAiDownloadState {
  active: boolean;
  target: "runtime" | "model" | null;
  modelId: WhisperModelId | null;
  stage: LocalAiDownloadStage;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  message: string;
  error?: string;
}

export interface LocalAiStatus {
  runtimeInstalled: boolean;
  binaryPath: string | null;
  runtimeVersion: string;
  modelsDir: string;
  diskFreeBytes: number;
  models: LocalWhisperModelInfo[];
  download: LocalAiDownloadState;
}

export interface TranscriptSegment {
  id: string;
  startTicks: number;
  endTicks: number;
  energyScore: number;
  kind: "speech" | "silence";
  section?: "hook" | "isi" | "cta";
}

export interface AssetTranscript {
  assetId: string;
  language: "id" | "en" | "id-en";
  provider: "vad-sample" | "vad-script" | "srt-import" | "whisper-local";
  updatedAt: string;
  segments: TranscriptSegment[];
  words: TranscriptWord[];
}

export type RoughCutPacingId = "reels-rapid" | "youtube-crisp" | "podcast-warm" | "custom";

export interface RoughCutConfig {
  pacing: RoughCutPacingId;
  minSilenceMs: number;       // 150 .. 2000
  silenceThresholdDb: number; // -55 .. -15
  prePadMs: number;           // 0 .. 400
  postPadMs: number;          // 0 .. 400
  removeFillers: boolean;
  removeRetakes: boolean;
  autoPunchIn: boolean;
  punchInScale: number;       // 1.0 .. 1.25
  deClickMs: number;          // 0 .. 30
  customGlossary: string[];
  ignoredFillers: string[];
}

export type CaptionStyleId =
  | "capcut-pop"
  | "karaoke-box"
  | "clean-minimal"
  | "bounce-bold"
  | "glow-creator";

export type CaptionPosition = "bottom-safe" | "center" | "top-safe";

export interface CaptionConfig {
  enabled: boolean;
  styleId: CaptionStyleId;
  wordsPerBeat: number;       // 1 .. 4
  fontFamily: string;
  customFontFile?: string;
  fontSizePx: number;         // 24 .. 84
  primaryColor: string;
  activeColor: string;
  outlineColor: string;
  bgColor: string;
  position: CaptionPosition;
  uppercase: boolean;
  safeZoneRespect: boolean;
}

export interface CustomFontRecord {
  id: string;
  familyName: string;
  fileName: string;
  createdAt: string;
}

export interface RoughCutMeta {
  origin: "manual" | "auto-silence" | "auto-filler" | "auto-retake" | "ai-story";
  punchInApplied?: boolean;
  segmentId?: string;
}

export type TransitionType =
  | "none"
  | "fade"
  | "fadeblack"
  | "fadewhite"
  | "wipeleft"
  | "wiperight"
  | "slideleft"
  | "slideright"
  | "slideup"
  | "smoothleft"
  | "smoothright"
  | "circleopen"
  | "zoomin"
  | "pixelize"
  | "dissolve"
  | "radial";

export interface ClipTransition {
  type: TransitionType;
  durationSec: number; // 0.15 .. 1.2
}

export type VideoFxId =
  | "none"
  | "glow"
  | "film-grain"
  | "vignette"
  | "blur"
  | "sharpen"
  | "rgb-glitch"
  | "retro-vhs"
  | "bw-noir"
  | "dream-warm"
  | "cyber-cool";

export interface ClipVideoFx {
  presetId: VideoFxId;
  intensity: number; // 0 .. 1
}

export type ColorLookId =
  | "natural"
  | "cinematic-teal"
  | "warm-vlog"
  | "crisp-tech"
  | "moody-film"
  | "custom";

export interface ColorGradeConfig {
  lookId: ColorLookId;
  brightness: number;   // -0.5 .. 0.5
  contrast: number;     // 0.5 .. 1.8
  saturation: number;   // 0 .. 2.0
  gamma: number;        // 0.5 .. 1.8
  temperature: number;  // -1 .. 1
  tint: number;         // -1 .. 1
  lutFileName?: string;
  lutIntensity: number; // 0 .. 1
}

export interface CustomLutRecord {
  id: string;
  name: string;
  fileName: string;
  createdAt: string;
}

export type MotionPresetId =
  | "none"
  | "ken-burns-in"
  | "ken-burns-out"
  | "pan-left"
  | "pan-right"
  | "zoom-pulse"
  | "slide-up-reveal";

export interface ClipMotionConfig {
  presetId: MotionPresetId;
  intensity: number; // 0 .. 1
}

export interface ChromaKeyConfig {
  enabled: boolean;
  keyColor: string;   // #RRGGBB
  similarity: number; // 0.01 .. 0.5
  blend: number;      // 0 .. 0.3
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: AssetKind;
  durationTicks: number;
  width?: number;
  height?: number;
  fps?: number;
  isVfr: boolean;
  codec?: string;
  hasAudio: boolean;
  sampleRate?: number;
  sizeBytes: number;
  fingerprint?: string;
  hasProxy: boolean;
  proxyStatus: "none" | "pending" | "ready" | "skipped";
  createdAt: string;
}

export interface EditAhPackageManifest {
  format: "editah";
  schema_version: 1;
  project_id: string;
  app_version: string;
  project_name: string;
  created_at: string;
  updated_at: string;
  required_capabilities: string[];
  media_policy: "external-or-collected";
}

export interface AssetMediaStatus {
  assetId: string;
  name: string;
  kind: AssetKind;
  online: boolean;
  sizeBytes: number;
  fingerprint?: string;
  missingReason?: string;
}

export type KeyframeEasing = "linear" | "ease-out";

export interface TransformKeyframe {
  id: string;
  offsetTicks: number; // 0 .. clip.durationTicks
  x: number;           // normalized -1 .. 1
  y: number;           // normalized -1 .. 1
  scale: number;       // 0.25 .. 3.0
  rotation: number;    // degrees
  opacity: number;     // 0 .. 1
  easing: KeyframeEasing;
}

export interface ClipTransform {
  scale: number;     // 0.25 .. 3.0
  x: number;         // normalized -1 .. 1
  y: number;         // normalized -1 .. 1
  rotation: number;  // degrees
  opacity: number;   // 0 .. 1
  keyframes?: TransformKeyframe[];
}

export type OverlayLayerKind = "text" | "shape";

export interface GraphicOverlayItem {
  id: string;
  kind: OverlayLayerKind;
  label: string;
  text: string;
  shapeType?: "pill" | "rect" | "badge";
  startTicks: number;
  durationTicks: number;
  x: number;         // normalized -0.9 .. 0.9
  y: number;         // normalized -0.9 .. 0.9
  widthPct: number;  // 10 .. 95
  fontSizePx: number;
  color: string;     // #RRGGBB
  bgColor: string;   // #RRGGBB
  opacity: number;   // 0.05 .. 1
}

export interface AudioClipSettings {
  gainDb: number;          // -60 .. +12
  fadeInMs: number;        // 0 .. 5000
  fadeOutMs: number;       // 0 .. 5000
  channelMode: AudioChannelMode;
  muted: boolean;
  autoDeClickMs: number;   // default 10ms anti-pop splice
  keyframes?: AudioKeyframe[];
}

export interface TimelineClip {
  id: string;
  assetId: string;
  label: string;
  kind: AssetKind;
  linkGroupId?: string;
  timelineStartTicks: number;
  durationTicks: number;
  sourceInTicks: number;
  sourceOutTicks: number;
  speed: number;           // 0.25 .. 4.0
  preservePitch: boolean;
  transform: ClipTransform;
  audio: AudioClipSettings;
  roughCutMeta?: RoughCutMeta;
  transitionIn?: ClipTransition;
  videoFx?: ClipVideoFx;
  colorGrade?: ColorGradeConfig;
  motion?: ClipMotionConfig;
  chromaKey?: ChromaKeyConfig;
}

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  role: TrackRole;
  order: number;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  volumeDb: number;        // -60 .. +12
  pan: number;             // -1.0 .. +1.0
  audioRack?: AudioRackConfig;
  clips: TimelineClip[];
}

export interface ProjectSettings {
  aspectRatio: AspectRatio;
  width: number;
  height: number;
  fps: FpsOption;
  sampleRate: 48000;
  magneticMainTrack: boolean;
  targetLoudnessLufs: LoudnessTarget;
  truePeakCeilingDbtp: -1.0;
  autoDucking: AutoDuckingConfig;
}

export interface EditAhProject {
  schemaVersion: "1.0";
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  settings: ProjectSettings;
  assets: Record<string, MediaAsset>;
  tracks: Track[];
  transcripts: Record<string, AssetTranscript>;
  roughCut: RoughCutConfig;
  captions: CaptionConfig;
  customFonts: CustomFontRecord[];
  customLuts: CustomLutRecord[];
  overlays?: GraphicOverlayItem[];
}

export interface HardwareProbeResult {
  cpuModel: string;
  cpuCores: number;
  totalRamGb: number;
  platform: string;
  ffmpegVersion: string;
  bestEncoder: "h264_qsv" | "h264_nvenc" | "h264_amf" | "h264_mf" | "libx264";
  bestEncoderLabel: string;
  hwaccels: string[];
  availableEncoders: string[];
}

export interface DiskStatus {
  driveFreeBytes: number;
  driveTotalBytes: number;
  cacheUsedBytes: number;
  cacheLimitBytes: number;
  policyMode: "standard" | "diet" | "ultra-diet";
  warning?: string;
}

export interface ExportRequest {
  resolution: ExportResolution;
  fps: FpsOption;
  preferredEncoder?: HardwareProbeResult["bestEncoder"];
}

export interface ExportProgress {
  jobId: string;
  status: "queued" | "preparing" | "encoding" | "verifying" | "done" | "error" | "cancelled";
  progress: number; // 0 .. 100
  message: string;
  queuePosition?: number;
  createdAt?: string;
  cancelledAt?: string;
  result?: ExportVerificationResult;
  error?: string;
}

export interface ExportVerificationResult {
  fileName: string;
  sizeBytes: number;
  durationSec: number;
  expectedDurationSec: number;
  durationDeltaSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string | null;
  sampleRate: number | null;
  encoderUsed: string;
  exportDurationMs: number;
  realtimeFactor: number;
  avSyncDeltaSec: number | null;
  integratedLufs?: number | null;
  loudnessRangeLu?: number | null;
  truePeakDbtp?: number | null;
  targetLoudnessLufs?: LoudnessTarget;
  captionsBurnedCount?: number;
  transitionsAppliedCount?: number;
  fxClipsCount?: number;
  overlaysRenderedCount?: number;
  verified: boolean;
}

export const DEFAULT_CLIP_TRANSFORM: ClipTransform = {
  scale: 1,
  x: 0,
  y: 0,
  rotation: 0,
  opacity: 1,
};

export const DEFAULT_AUDIO_CLIP_SETTINGS: AudioClipSettings = {
  gainDb: 0,
  fadeInMs: 0,
  fadeOutMs: 0,
  channelMode: "stereo",
  muted: false,
  autoDeClickMs: 10,
  keyframes: [],
};

export function createDefaultEqBands(): EqBandConfig[] {
  return [
    { id: "hpf", label: "HPF", type: "highpass", enabled: false, freqHz: 80, gainDb: 0, q: 0.7 },
    { id: "low-mid", label: "Low-Mid", type: "peaking", enabled: true, freqHz: 250, gainDb: 0, q: 1.2 },
    { id: "mid", label: "Mid", type: "peaking", enabled: true, freqHz: 1000, gainDb: 0, q: 1.0 },
    { id: "presence", label: "Presence", type: "peaking", enabled: true, freqHz: 3200, gainDb: 0, q: 1.1 },
    { id: "air", label: "Air", type: "highshelf", enabled: true, freqHz: 9500, gainDb: 0, q: 0.7 },
  ];
}

export function createDefaultAudioRack(): AudioRackConfig {
  return {
    eq: {
      enabled: true,
      bands: createDefaultEqBands(),
    },
    denoise: {
      enabled: false,
      reductionDb: 8,
      noiseFloorDb: -35,
      gateEnabled: false,
      gateThresholdDb: -40,
    },
    deEsser: {
      enabled: false,
      intensity: 0.35,
      maxReduction: 0.5,
      frequencyNorm: 0.45,
      listenSibilance: false,
    },
    compressor: {
      enabled: false,
      thresholdDb: -18,
      ratio: 3,
      attackMs: 10,
      releaseMs: 80,
      kneeDb: 3,
      makeupDb: 0,
    },
    activePresetId: "flat-reset",
  };
}

export function createDefaultAutoDucking(): AutoDuckingConfig {
  return {
    enabled: false,
    duckAmountDb: -12,
    thresholdDb: -24,
    attackMs: 80,
    releaseMs: 320,
  };
}

export interface RoughCutPacingPreset {
  id: Exclude<RoughCutPacingId, "custom">;
  name: string;
  description: string;
  values: Omit<RoughCutConfig, "pacing" | "customGlossary" | "ignoredFillers">;
}

export const ROUGH_CUT_PACING_PRESETS: Record<
  Exclude<RoughCutPacingId, "custom">,
  RoughCutPacingPreset
> = {
  "reels-rapid": {
    id: "reels-rapid",
    name: "Reels / TikTok Rapid",
    description: "Super padat, potong jeda > 0.25d, filler, dan retake.",
    values: {
      minSilenceMs: 250,
      silenceThresholdDb: -32,
      prePadMs: 60,
      postPadMs: 70,
      removeFillers: true,
      removeRetakes: true,
      autoPunchIn: true,
      punchInScale: 1.08,
      deClickMs: 10,
    },
  },
  "youtube-crisp": {
    id: "youtube-crisp",
    name: "YouTube Crisp",
    description: "Seimbang dan tegas, tetap menyisakan napas natural.",
    values: {
      minSilenceMs: 450,
      silenceThresholdDb: -34,
      prePadMs: 100,
      postPadMs: 110,
      removeFillers: true,
      removeRetakes: true,
      autoPunchIn: true,
      punchInScale: 1.06,
      deClickMs: 10,
    },
  },
  "podcast-warm": {
    id: "podcast-warm",
    name: "Podcast / Story Warm",
    description: "Jaga jeda dramatis dan nuansa hangat untuk storytelling.",
    values: {
      minSilenceMs: 750,
      silenceThresholdDb: -38,
      prePadMs: 160,
      postPadMs: 160,
      removeFillers: false,
      removeRetakes: true,
      autoPunchIn: false,
      punchInScale: 1.0,
      deClickMs: 12,
    },
  },
};

export function createDefaultRoughCutConfig(): RoughCutConfig {
  return {
    pacing: "youtube-crisp",
    ...ROUGH_CUT_PACING_PRESETS["youtube-crisp"].values,
    customGlossary: [],
    ignoredFillers: [],
  };
}

export interface CaptionStylePreset {
  id: CaptionStyleId;
  name: string;
  description: string;
  wordsPerBeat: number;
  fontSizePx: number;
  primaryColor: string;
  activeColor: string;
  outlineColor: string;
  bgColor: string;
  uppercase: boolean;
}

export const CAPTION_STYLE_PRESETS: Record<CaptionStyleId, CaptionStylePreset> = {
  "capcut-pop": {
    id: "capcut-pop",
    name: "CapCut Pop",
    description: "Kata aktif menyala oranye-kuning dengan outline tegas.",
    wordsPerBeat: 3,
    fontSizePx: 48,
    primaryColor: "#FFFFFF",
    activeColor: "#FFB703",
    outlineColor: "#0B0E11",
    bgColor: "transparent",
    uppercase: true,
  },
  "karaoke-box": {
    id: "karaoke-box",
    name: "Karaoke Box",
    description: "Kotak gelap semi-transparan dengan sorot kata kontras.",
    wordsPerBeat: 3,
    fontSizePx: 44,
    primaryColor: "#F4F4F5",
    activeColor: "#FF7A18",
    outlineColor: "#000000",
    bgColor: "rgba(11,14,17,0.78)",
    uppercase: false,
  },
  "clean-minimal": {
    id: "clean-minimal",
    name: "Clean Minimal",
    description: "Bersih ala edukasi modern, nyaman dibaca panjang.",
    wordsPerBeat: 4,
    fontSizePx: 38,
    primaryColor: "#FFFFFF",
    activeColor: "#38BDF8",
    outlineColor: "#111827",
    bgColor: "transparent",
    uppercase: false,
  },
  "bounce-bold": {
    id: "bounce-bold",
    name: "Bounce Bold",
    description: "Ritme cepat 2 kata per beat untuk hook 3 detik pertama.",
    wordsPerBeat: 2,
    fontSizePx: 54,
    primaryColor: "#FFFFFF",
    activeColor: "#22C55E",
    outlineColor: "#09090B",
    bgColor: "transparent",
    uppercase: true,
  },
  "glow-creator": {
    id: "glow-creator",
    name: "Glow Creator",
    description: "Gaya dinamis kontras tinggi untuk Reels dan Shorts.",
    wordsPerBeat: 3,
    fontSizePx: 46,
    primaryColor: "#F8FAFC",
    activeColor: "#F43F5E",
    outlineColor: "#0B0E11",
    bgColor: "rgba(0,0,0,0.45)",
    uppercase: true,
  },
};

export function createDefaultCaptionConfig(): CaptionConfig {
  const preset = CAPTION_STYLE_PRESETS["capcut-pop"];
  return {
    enabled: false,
    styleId: preset.id,
    wordsPerBeat: preset.wordsPerBeat,
    fontFamily: "Arial",
    fontSizePx: preset.fontSizePx,
    primaryColor: preset.primaryColor,
    activeColor: preset.activeColor,
    outlineColor: preset.outlineColor,
    bgColor: preset.bgColor,
    position: "bottom-safe",
    uppercase: preset.uppercase,
    safeZoneRespect: true,
  };
}

export function cloneTranscript(t: AssetTranscript): AssetTranscript {
  return {
    ...t,
    segments: t.segments.map((s) => ({ ...s })),
    words: t.words.map((w) => ({ ...w })),
  };
}

export interface TransitionCatalogItem {
  type: Exclude<TransitionType, "none">;
  name: string;
  category: "halus" | "gerak" | "dinamis";
  defaultDurationSec: number;
}

export const TRANSITION_CATALOG: TransitionCatalogItem[] = [
  { type: "fade", name: "Cross Fade", category: "halus", defaultDurationSec: 0.35 },
  { type: "dissolve", name: "Dissolve", category: "halus", defaultDurationSec: 0.4 },
  { type: "fadeblack", name: "Fade Black", category: "halus", defaultDurationSec: 0.4 },
  { type: "fadewhite", name: "Flash White", category: "dinamis", defaultDurationSec: 0.25 },
  { type: "smoothleft", name: "Whip Push Kiri", category: "gerak", defaultDurationSec: 0.35 },
  { type: "smoothright", name: "Whip Push Kanan", category: "gerak", defaultDurationSec: 0.35 },
  { type: "slideleft", name: "Slide Kiri", category: "gerak", defaultDurationSec: 0.35 },
  { type: "slideright", name: "Slide Kanan", category: "gerak", defaultDurationSec: 0.35 },
  { type: "slideup", name: "Slide Atas", category: "gerak", defaultDurationSec: 0.35 },
  { type: "wipeleft", name: "Wipe Kiri", category: "gerak", defaultDurationSec: 0.35 },
  { type: "wiperight", name: "Wipe Kanan", category: "gerak", defaultDurationSec: 0.35 },
  { type: "zoomin", name: "Zoom Punch", category: "dinamis", defaultDurationSec: 0.3 },
  { type: "circleopen", name: "Circle Open", category: "dinamis", defaultDurationSec: 0.4 },
  { type: "radial", name: "Radial Spin", category: "dinamis", defaultDurationSec: 0.35 },
  { type: "pixelize", name: "Pixelize Glitch", category: "dinamis", defaultDurationSec: 0.3 },
];

export interface VideoFxCatalogItem {
  id: Exclude<VideoFxId, "none">;
  name: string;
  description: string;
  defaultIntensity: number;
}

export const VIDEO_FX_CATALOG: VideoFxCatalogItem[] = [
  { id: "glow", name: "Soft Glow", description: "Sorotan lembut bercahaya ala Reels estetik.", defaultIntensity: 0.6 },
  { id: "film-grain", name: "Film Grain", description: "Tekstur analog sinematik halus.", defaultIntensity: 0.55 },
  { id: "vignette", name: "Vignette", description: "Gelapkan tepi agar fokus ke pembicara.", defaultIntensity: 0.6 },
  { id: "blur", name: "Soft Blur", description: "Blur lembut cocok untuk B-roll atau latar teks.", defaultIntensity: 0.5 },
  { id: "sharpen", name: "Crisp Sharpen", description: "Pertajam detail wajah dan produk.", defaultIntensity: 0.65 },
  { id: "rgb-glitch", name: "RGB Glitch", description: "Pisah kanal warna merah-biru cepat.", defaultIntensity: 0.6 },
  { id: "retro-vhs", name: "Retro VHS", description: "Nuansa kaset 90-an hangat plus grain.", defaultIntensity: 0.65 },
  { id: "bw-noir", name: "B&W Noir", description: "Hitam-putih kontras tinggi dramatis.", defaultIntensity: 0.9 },
  { id: "dream-warm", name: "Dream Warm", description: "Cahaya sore hangat lembut.", defaultIntensity: 0.6 },
  { id: "cyber-cool", name: "Cyber Cool", description: "Nuansa biru-kontras modern untuk tech.", defaultIntensity: 0.65 },
];

export interface ColorLookPreset {
  id: Exclude<ColorLookId, "custom">;
  name: string;
  values: Omit<ColorGradeConfig, "lookId" | "lutFileName" | "lutIntensity">;
}

export const COLOR_LOOK_PRESETS: Record<Exclude<ColorLookId, "custom">, ColorLookPreset> = {
  natural: {
    id: "natural",
    name: "Natural",
    values: { brightness: 0, contrast: 1, saturation: 1, gamma: 1, temperature: 0, tint: 0 },
  },
  "cinematic-teal": {
    id: "cinematic-teal",
    name: "Cinematic Teal",
    values: { brightness: -0.02, contrast: 1.18, saturation: 1.08, gamma: 0.96, temperature: -0.22, tint: 0.04 },
  },
  "warm-vlog": {
    id: "warm-vlog",
    name: "Warm Vlog",
    values: { brightness: 0.04, contrast: 1.08, saturation: 1.16, gamma: 1.04, temperature: 0.28, tint: -0.04 },
  },
  "crisp-tech": {
    id: "crisp-tech",
    name: "Crisp Tech",
    values: { brightness: 0.02, contrast: 1.16, saturation: 1.05, gamma: 0.98, temperature: -0.14, tint: -0.02 },
  },
  "moody-film": {
    id: "moody-film",
    name: "Moody Film",
    values: { brightness: -0.06, contrast: 1.24, saturation: 0.84, gamma: 0.92, temperature: 0.12, tint: 0.06 },
  },
};

export interface MotionPresetCatalogItem {
  id: MotionPresetId;
  name: string;
  description: string;
}

export const MOTION_PRESET_CATALOG: MotionPresetCatalogItem[] = [
  { id: "none", name: "Statis", description: "Tanpa gerak kamera otomatis." },
  { id: "ken-burns-in", name: "Ken Burns In", description: "Zoom masuk halus sepanjang klip." },
  { id: "ken-burns-out", name: "Ken Burns Out", description: "Zoom keluar perlahan dari fokus." },
  { id: "pan-left", name: "Pan Kiri", description: "Geser halus dari kanan ke kiri." },
  { id: "pan-right", name: "Pan Kanan", description: "Geser halus dari kiri ke kanan." },
  { id: "zoom-pulse", name: "Zoom Pulse", description: "Denyut halus untuk hook/B-roll." },
  { id: "slide-up-reveal", name: "Slide Reveal", description: "Masuk halus naik ke posisi tengah." },
];

export function createDefaultVideoFx(): ClipVideoFx {
  return { presetId: "none", intensity: 0.65 };
}

export function createDefaultColorGrade(): ColorGradeConfig {
  return {
    lookId: "natural",
    ...COLOR_LOOK_PRESETS.natural.values,
    lutIntensity: 1,
  };
}

export function createDefaultMotion(): ClipMotionConfig {
  return { presetId: "none", intensity: 0.6 };
}

export function createDefaultChromaKey(): ChromaKeyConfig {
  return {
    enabled: false,
    keyColor: "#00FF00",
    similarity: 0.15,
    blend: 0.06,
  };
}

export interface EssentialSoundPresetDefinition {
  id: EssentialSoundPresetId;
  name: string;
  description: string;
  createRack: () => AudioRackConfig;
}

export const ESSENTIAL_SOUND_PRESETS: Record<EssentialSoundPresetId, EssentialSoundPresetDefinition> = {
  "clear-talking-head": {
    id: "clear-talking-head",
    name: "Suara Jernih",
    description: "Bersihkan rumble dan angkat kejelasan vokal talking head.",
    createRack: () => ({
      eq: {
        enabled: true,
        bands: [
          { id: "hpf", label: "HPF", type: "highpass", enabled: true, freqHz: 85, gainDb: 0, q: 0.7 },
          { id: "low-mid", label: "Low-Mid", type: "peaking", enabled: true, freqHz: 250, gainDb: -2.5, q: 1.2 },
          { id: "mid", label: "Mid", type: "peaking", enabled: true, freqHz: 1000, gainDb: 0, q: 1.0 },
          { id: "presence", label: "Presence", type: "peaking", enabled: true, freqHz: 3200, gainDb: 2.5, q: 1.1 },
          { id: "air", label: "Air", type: "highshelf", enabled: true, freqHz: 9500, gainDb: 1.5, q: 0.7 },
        ],
      },
      denoise: { enabled: true, reductionDb: 8, noiseFloorDb: -36, gateEnabled: false, gateThresholdDb: -40 },
      deEsser: { enabled: true, intensity: 0.35, maxReduction: 0.5, frequencyNorm: 0.45, listenSibilance: false },
      compressor: { enabled: true, thresholdDb: -18, ratio: 3, attackMs: 10, releaseMs: 80, kneeDb: 3, makeupDb: 2 },
      activePresetId: "clear-talking-head",
    }),
  },
  "podcast-warm": {
    id: "podcast-warm",
    name: "Podcast Hangat",
    description: "Karakter hangat, padat, dan intim untuk storytelling.",
    createRack: () => ({
      eq: {
        enabled: true,
        bands: [
          { id: "hpf", label: "HPF", type: "highpass", enabled: true, freqHz: 75, gainDb: 0, q: 0.7 },
          { id: "low-mid", label: "Low-Mid", type: "peaking", enabled: true, freqHz: 250, gainDb: 1.5, q: 1.2 },
          { id: "mid", label: "Mid", type: "peaking", enabled: true, freqHz: 1000, gainDb: -1.0, q: 1.0 },
          { id: "presence", label: "Presence", type: "peaking", enabled: true, freqHz: 3200, gainDb: 2.0, q: 1.1 },
          { id: "air", label: "Air", type: "highshelf", enabled: true, freqHz: 9500, gainDb: 1.0, q: 0.7 },
        ],
      },
      denoise: { enabled: true, reductionDb: 6, noiseFloorDb: -38, gateEnabled: false, gateThresholdDb: -42 },
      deEsser: { enabled: true, intensity: 0.4, maxReduction: 0.5, frequencyNorm: 0.48, listenSibilance: false },
      compressor: { enabled: true, thresholdDb: -20, ratio: 3.5, attackMs: 12, releaseMs: 100, kneeDb: 4, makeupDb: 3 },
      activePresetId: "podcast-warm",
    }),
  },
  "outdoor-cleanup": {
    id: "outdoor-cleanup",
    name: "Bersih Outdoor",
    description: "Redam angin, noise jalanan, dan aktifkan noise gate.",
    createRack: () => ({
      eq: {
        enabled: true,
        bands: [
          { id: "hpf", label: "HPF", type: "highpass", enabled: true, freqHz: 120, gainDb: 0, q: 0.7 },
          { id: "low-mid", label: "Low-Mid", type: "peaking", enabled: true, freqHz: 250, gainDb: -3.0, q: 1.2 },
          { id: "mid", label: "Mid", type: "peaking", enabled: true, freqHz: 1000, gainDb: 0, q: 1.0 },
          { id: "presence", label: "Presence", type: "peaking", enabled: true, freqHz: 3200, gainDb: 3.0, q: 1.1 },
          { id: "air", label: "Air", type: "highshelf", enabled: true, freqHz: 9500, gainDb: 0, q: 0.7 },
        ],
      },
      denoise: { enabled: true, reductionDb: 16, noiseFloorDb: -30, gateEnabled: true, gateThresholdDb: -36 },
      deEsser: { enabled: true, intensity: 0.3, maxReduction: 0.45, frequencyNorm: 0.5, listenSibilance: false },
      compressor: { enabled: true, thresholdDb: -16, ratio: 4, attackMs: 8, releaseMs: 70, kneeDb: 3, makeupDb: 2.5 },
      activePresetId: "outdoor-cleanup",
    }),
  },
  "broadcast-crisp": {
    id: "broadcast-crisp",
    name: "Broadcast Tajam",
    description: "Dinamika ketat dan artikulasi tajam siap tayang sosmed.",
    createRack: () => ({
      eq: {
        enabled: true,
        bands: [
          { id: "hpf", label: "HPF", type: "highpass", enabled: true, freqHz: 90, gainDb: 0, q: 0.7 },
          { id: "low-mid", label: "Low-Mid", type: "peaking", enabled: true, freqHz: 250, gainDb: -2.0, q: 1.2 },
          { id: "mid", label: "Mid", type: "peaking", enabled: true, freqHz: 1000, gainDb: 0.5, q: 1.0 },
          { id: "presence", label: "Presence", type: "peaking", enabled: true, freqHz: 3200, gainDb: 3.5, q: 1.1 },
          { id: "air", label: "Air", type: "highshelf", enabled: true, freqHz: 9500, gainDb: 2.5, q: 0.7 },
        ],
      },
      denoise: { enabled: true, reductionDb: 10, noiseFloorDb: -34, gateEnabled: false, gateThresholdDb: -38 },
      deEsser: { enabled: true, intensity: 0.5, maxReduction: 0.6, frequencyNorm: 0.42, listenSibilance: false },
      compressor: { enabled: true, thresholdDb: -22, ratio: 4.5, attackMs: 6, releaseMs: 65, kneeDb: 2.5, makeupDb: 4 },
      activePresetId: "broadcast-crisp",
    }),
  },
  "flat-reset": {
    id: "flat-reset",
    name: "Reset Flat",
    description: "Kembalikan seluruh EQ dan dinamika ke posisi netral.",
    createRack: () => createDefaultAudioRack(),
  },
};

export function cloneAudioRack(rack: AudioRackConfig): AudioRackConfig {
  return {
    ...rack,
    eq: {
      ...rack.eq,
      enabled: rack.eq.enabled,
      bands: rack.eq.bands.map((b) => ({ ...b })),
    },
    denoise: { ...rack.denoise },
    deEsser: { ...rack.deEsser },
    compressor: { ...rack.compressor },
    activePresetId: rack.activePresetId,
  };
}

/**
 * Safely upgrades saved M1 project JSON lacking M2+ fields without mutating input,
 * while strictly preserving unknown fields and future/unsupported effects.
 */
export function normalizeProject(project: EditAhProject): EditAhProject {
  const defaultDuck = createDefaultAutoDucking();
  const rawDuck = (project.settings as Partial<ProjectSettings>).autoDucking;
  const autoDucking: AutoDuckingConfig = {
    ...(rawDuck ?? {}),
    enabled: Boolean(rawDuck?.enabled ?? defaultDuck.enabled),
    duckAmountDb: Number.isFinite(rawDuck?.duckAmountDb) ? rawDuck!.duckAmountDb : defaultDuck.duckAmountDb,
    thresholdDb: Number.isFinite(rawDuck?.thresholdDb) ? rawDuck!.thresholdDb : defaultDuck.thresholdDb,
    attackMs: Number.isFinite(rawDuck?.attackMs) ? rawDuck!.attackMs : defaultDuck.attackMs,
    releaseMs: Number.isFinite(rawDuck?.releaseMs) ? rawDuck!.releaseMs : defaultDuck.releaseMs,
  };

  const rawPartial = project as Partial<EditAhProject>;
  const defaultRough = createDefaultRoughCutConfig();
  const rawRough = rawPartial.roughCut;
  const roughCut: RoughCutConfig = {
    ...(rawRough ?? {}),
    pacing: rawRough?.pacing ?? defaultRough.pacing,
    minSilenceMs: Number.isFinite(rawRough?.minSilenceMs) ? rawRough!.minSilenceMs : defaultRough.minSilenceMs,
    silenceThresholdDb: Number.isFinite(rawRough?.silenceThresholdDb)
      ? rawRough!.silenceThresholdDb
      : defaultRough.silenceThresholdDb,
    prePadMs: Number.isFinite(rawRough?.prePadMs) ? rawRough!.prePadMs : defaultRough.prePadMs,
    postPadMs: Number.isFinite(rawRough?.postPadMs) ? rawRough!.postPadMs : defaultRough.postPadMs,
    removeFillers: rawRough?.removeFillers ?? defaultRough.removeFillers,
    removeRetakes: rawRough?.removeRetakes ?? defaultRough.removeRetakes,
    autoPunchIn: rawRough?.autoPunchIn ?? defaultRough.autoPunchIn,
    punchInScale: Number.isFinite(rawRough?.punchInScale) ? rawRough!.punchInScale : defaultRough.punchInScale,
    deClickMs: Number.isFinite(rawRough?.deClickMs) ? rawRough!.deClickMs : defaultRough.deClickMs,
    customGlossary: Array.isArray(rawRough?.customGlossary) ? [...rawRough!.customGlossary] : [],
    ignoredFillers: Array.isArray(rawRough?.ignoredFillers) ? [...rawRough!.ignoredFillers] : [],
  };

  const defaultCap = createDefaultCaptionConfig();
  const rawCap = rawPartial.captions;
  const captions: CaptionConfig = {
    ...(rawCap ?? {}),
    enabled: Boolean(rawCap?.enabled ?? defaultCap.enabled),
    styleId: rawCap?.styleId ?? defaultCap.styleId,
    wordsPerBeat: Number.isFinite(rawCap?.wordsPerBeat) ? rawCap!.wordsPerBeat : defaultCap.wordsPerBeat,
    fontFamily: typeof rawCap?.fontFamily === "string" && rawCap.fontFamily.trim() ? rawCap.fontFamily : defaultCap.fontFamily,
    ...(rawCap?.customFontFile ? { customFontFile: rawCap.customFontFile } : {}),
    fontSizePx: Number.isFinite(rawCap?.fontSizePx) ? rawCap!.fontSizePx : defaultCap.fontSizePx,
    primaryColor: rawCap?.primaryColor ?? defaultCap.primaryColor,
    activeColor: rawCap?.activeColor ?? defaultCap.activeColor,
    outlineColor: rawCap?.outlineColor ?? defaultCap.outlineColor,
    bgColor: rawCap?.bgColor ?? defaultCap.bgColor,
    position: rawCap?.position ?? defaultCap.position,
    uppercase: rawCap?.uppercase ?? defaultCap.uppercase,
    safeZoneRespect: rawCap?.safeZoneRespect ?? defaultCap.safeZoneRespect,
  };

  const transcripts: Record<string, AssetTranscript> = {};
  if (rawPartial.transcripts && typeof rawPartial.transcripts === "object") {
    for (const [assetId, tr] of Object.entries(rawPartial.transcripts)) {
      if (tr && Array.isArray(tr.segments) && Array.isArray(tr.words)) {
        transcripts[assetId] = cloneTranscript(tr);
      }
    }
  }

  const assets: Record<string, MediaAsset> = {};
  if (rawPartial.assets && typeof rawPartial.assets === "object") {
    for (const [assetId, asset] of Object.entries(rawPartial.assets)) {
      if (asset && typeof asset === "object") {
        assets[assetId] = { ...asset };
      }
    }
  }

  const customFonts: CustomFontRecord[] = Array.isArray(rawPartial.customFonts)
    ? rawPartial.customFonts.map((f) => ({ ...f }))
    : [];

  const customLuts: CustomLutRecord[] = Array.isArray(rawPartial.customLuts)
    ? rawPartial.customLuts.map((l) => ({ ...l }))
    : [];

  const overlays: GraphicOverlayItem[] = Array.isArray(rawPartial.overlays)
    ? rawPartial.overlays.map((o) => ({ ...o }))
    : [];

  return {
    ...project,
    settings: {
      ...project.settings,
      autoDucking,
    },
    assets,
    transcripts,
    roughCut,
    captions,
    customFonts,
    customLuts,
    overlays,
    tracks: project.tracks.map((track) => {
      const rack =
        track.kind === "audio"
          ? track.audioRack
            ? cloneAudioRack(track.audioRack)
            : createDefaultAudioRack()
          : undefined;
      return {
        ...track,
        ...(track.kind === "audio" ? { audioRack: rack } : {}),
        clips: track.clips.map((clip) => ({
          ...clip,
          transform: {
            ...clip.transform,
            ...(Array.isArray(clip.transform.keyframes)
              ? {
                  keyframes: clip.transform.keyframes
                    .map((k) => ({ ...k }))
                    .sort((a, b) => a.offsetTicks - b.offsetTicks),
                }
              : {}),
          },
          audio: {
            ...clip.audio,
            keyframes: Array.isArray(clip.audio.keyframes)
              ? clip.audio.keyframes
                  .map((k) => ({ ...k }))
                  .sort((a, b) => a.offsetTicks - b.offsetTicks)
              : [],
          },
        })),
      };
    }),
  };
}

/**
 * Replaces an asset's source metadata/file reference while preserving timeline
 * clip positions, effects, transitions, transcripts, and unknown fields.
 * Safely clamps clips only if the replacement media is shorter than sourceOutTicks.
 */
export function relinkAssetInProject(
  project: EditAhProject,
  assetId: string,
  replacement: MediaAsset
): { project: EditAhProject; affectedClipCount: number; durationClamped: boolean } {
  const existing = project.assets[assetId];
  if (!existing) {
    return { project, affectedClipCount: 0, durationClamped: false };
  }

  const mergedAsset: MediaAsset = {
    ...existing,
    ...replacement,
    id: assetId,
  };

  let affectedClipCount = 0;
  let durationClamped = false;
  const maxDur = Math.max(MIN_CLIP_DURATION_TICKS, Math.round(mergedAsset.durationTicks));

  const nextTracks = project.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => {
      if (clip.assetId !== assetId) return clip;
      affectedClipCount += 1;

      if (mergedAsset.kind === "image" || clip.sourceOutTicks <= maxDur) {
        return clip;
      }

      durationClamped = true;
      const safeOut = maxDur;
      const safeIn = Math.min(clip.sourceInTicks, Math.max(0, safeOut - MIN_CLIP_DURATION_TICKS));
      const speed = Math.max(0.25, clip.speed || 1);
      const nextDuration = Math.max(
        MIN_CLIP_DURATION_TICKS,
        Math.round((safeOut - safeIn) / speed)
      );
      return {
        ...clip,
        sourceInTicks: safeIn,
        sourceOutTicks: safeOut,
        durationTicks: nextDuration,
      };
    }),
  }));

  return {
    project: {
      ...project,
      updatedAt: new Date().toISOString(),
      assets: {
        ...project.assets,
        [assetId]: mergedAsset,
      },
      tracks: nextTracks,
    },
    affectedClipCount,
    durationClamped,
  };
}

export function getDimensionsForAspectRatio(
  ratio: AspectRatio,
  resolution: ExportResolution = "1080p"
): { width: number; height: number } {
  const shortSide = resolution === "720p" ? 720 : 1080;
  const longSide = resolution === "720p" ? 1280 : 1920;

  if (ratio === "9:16") return { width: shortSide, height: longSide };
  if (ratio === "16:9") return { width: longSide, height: shortSide };
  if (ratio === "4:5") {
    return {
      width: shortSide,
      height: resolution === "720p" ? 900 : 1350,
    };
  }
  return { width: shortSide, height: shortSide };
}

export function createDefaultProject(title = "Proyek Baru"): EditAhProject {
  const now = new Date().toISOString();
  const dims = getDimensionsForAspectRatio("9:16", "1080p");
  return {
    schemaVersion: "1.0",
    id: `editah-${Date.now().toString(36)}`,
    title,
    createdAt: now,
    updatedAt: now,
    settings: {
      aspectRatio: "9:16",
      width: dims.width,
      height: dims.height,
      fps: 30,
      sampleRate: 48000,
      magneticMainTrack: true,
      targetLoudnessLufs: -14,
      truePeakCeilingDbtp: -1.0,
      autoDucking: createDefaultAutoDucking(),
    },
    assets: {},
    tracks: [
      {
        id: "v2-overlay",
        name: "V2 Overlay",
        kind: "video",
        role: "overlay",
        order: 0,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: 0,
        pan: 0,
        clips: [],
      },
      {
        id: "v1-main",
        name: "V1 Utama",
        kind: "video",
        role: "main",
        order: 1,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: 0,
        pan: 0,
        clips: [],
      },
      {
        id: "a1-dialogue",
        name: "A1 Suara",
        kind: "audio",
        role: "dialogue",
        order: 2,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: 0,
        pan: 0,
        audioRack: createDefaultAudioRack(),
        clips: [],
      },
      {
        id: "a2-music",
        name: "A2 Musik",
        kind: "audio",
        role: "music",
        order: 3,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: -6,
        pan: 0,
        audioRack: createDefaultAudioRack(),
        clips: [],
      },
    ],
    transcripts: {},
    roughCut: createDefaultRoughCutConfig(),
    captions: createDefaultCaptionConfig(),
    customFonts: [],
    customLuts: [],
    overlays: [],
  };
}

export function validateProject(project: EditAhProject): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (!project.id || project.id.trim().length === 0) {
    errors.push("Project id tidak boleh kosong.");
  }
  if (project.schemaVersion !== "1.0") {
    errors.push(`Schema version tidak didukung: ${String(project.schemaVersion)}.`);
  }
  if (project.settings.sampleRate !== 48000) {
    errors.push("Sample rate internal wajib 48000 Hz.");
  }
  if (project.tracks.length === 0) {
    errors.push("Project harus memiliki minimal satu track.");
  }

  const rc = project.roughCut;
  if (rc) {
    if (!Number.isFinite(rc.minSilenceMs) || rc.minSilenceMs < 150 || rc.minSilenceMs > 2000) {
      errors.push("Rough cut minSilenceMs harus di antara 150..2000 ms.");
    }
    if (!Number.isFinite(rc.silenceThresholdDb) || rc.silenceThresholdDb < -55 || rc.silenceThresholdDb > -15) {
      errors.push("Rough cut silenceThresholdDb harus di antara -55..-15 dB.");
    }
    if (!Number.isFinite(rc.punchInScale) || rc.punchInScale < 1 || rc.punchInScale > 1.25) {
      errors.push("Rough cut punchInScale harus di antara 1.0..1.25.");
    }
  }

  const cap = project.captions;
  if (cap) {
    if (!Number.isFinite(cap.wordsPerBeat) || cap.wordsPerBeat < 1 || cap.wordsPerBeat > 4) {
      errors.push("Captions wordsPerBeat harus di antara 1..4.");
    }
    if (!Number.isFinite(cap.fontSizePx) || cap.fontSizePx < 24 || cap.fontSizePx > 84) {
      errors.push("Captions fontSizePx harus di antara 24..84 px.");
    }
  }

  const duck = project.settings.autoDucking;
  if (duck) {
    if (!Number.isFinite(duck.duckAmountDb) || duck.duckAmountDb < -24 || duck.duckAmountDb > -3) {
      errors.push("Auto-duck amount harus di antara -24..-3 dB.");
    }
    if (!Number.isFinite(duck.thresholdDb) || duck.thresholdDb < -40 || duck.thresholdDb > -10) {
      errors.push("Auto-duck threshold harus di antara -40..-10 dB.");
    }
    if (!Number.isFinite(duck.attackMs) || duck.attackMs < 20 || duck.attackMs > 500) {
      errors.push("Auto-duck attack harus di antara 20..500 ms.");
    }
    if (!Number.isFinite(duck.releaseMs) || duck.releaseMs < 100 || duck.releaseMs > 1200) {
      errors.push("Auto-duck release harus di antara 100..1200 ms.");
    }
  }

  for (const track of project.tracks) {
    if (!Number.isFinite(track.volumeDb) || track.volumeDb < -60 || track.volumeDb > 12) {
      errors.push(`Volume track ${track.name} di luar batas (-60..+12 dB).`);
    }
    if (!Number.isFinite(track.pan) || track.pan < -1 || track.pan > 1) {
      errors.push(`Pan track ${track.name} di luar batas (-1..+1).`);
    }
    if (track.audioRack) {
      const { eq, denoise, deEsser, compressor } = track.audioRack;
      for (const band of eq.bands) {
        if (!Number.isFinite(band.freqHz) || band.freqHz < 20 || band.freqHz > 20000) {
          errors.push(`EQ band ${band.label} pada ${track.name} memiliki frekuensi tidak valid.`);
        }
        if (!Number.isFinite(band.gainDb) || band.gainDb < -18 || band.gainDb > 18) {
          errors.push(`EQ band ${band.label} pada ${track.name} memiliki gain di luar batas (-18..+18 dB).`);
        }
        if (!Number.isFinite(band.q) || band.q < 0.2 || band.q > 10) {
          errors.push(`EQ band ${band.label} pada ${track.name} memiliki Q di luar batas (0.2..10).`);
        }
      }
      if (!Number.isFinite(denoise.reductionDb) || denoise.reductionDb < 0 || denoise.reductionDb > 30) {
        errors.push(`Denoise pada ${track.name} di luar batas (0..30 dB).`);
      }
      if (!Number.isFinite(deEsser.intensity) || deEsser.intensity < 0 || deEsser.intensity > 1) {
        errors.push(`De-Esser intensity pada ${track.name} di luar batas (0..1).`);
      }
      if (!Number.isFinite(compressor.thresholdDb) || compressor.thresholdDb < -40 || compressor.thresholdDb > 0) {
        errors.push(`Compressor threshold pada ${track.name} di luar batas (-40..0 dB).`);
      }
      if (!Number.isFinite(compressor.ratio) || compressor.ratio < 1 || compressor.ratio > 20) {
        errors.push(`Compressor ratio pada ${track.name} di luar batas (1..20).`);
      }
    }

    for (const clip of track.clips) {
      if (!project.assets[clip.assetId]) {
        errors.push(`Klip ${clip.id} merujuk asset yang tidak ada (${clip.assetId}).`);
      }
      if (!Number.isFinite(clip.timelineStartTicks) || clip.timelineStartTicks < 0) {
        errors.push(`Klip ${clip.id} memiliki timelineStartTicks negatif.`);
      }
      if (!Number.isFinite(clip.durationTicks) || clip.durationTicks <= 0) {
        errors.push(`Klip ${clip.id} memiliki durasi tidak valid.`);
      }
      if (clip.sourceOutTicks <= clip.sourceInTicks) {
        errors.push(`Klip ${clip.id} memiliki sourceOutTicks <= sourceInTicks.`);
      }
      if (!Number.isFinite(clip.speed) || clip.speed < 0.25 || clip.speed > 4.0) {
        errors.push(`Klip ${clip.id} memiliki kecepatan di luar batas (0.25x..4.0x).`);
      }
      if (
        !Number.isFinite(clip.audio.gainDb) ||
        clip.audio.gainDb < -60 ||
        clip.audio.gainDb > 12
      ) {
        errors.push(`Gain audio klip ${clip.id} di luar batas (-60..+12 dB).`);
      }
      if (clip.audio.keyframes) {
        for (const kf of clip.audio.keyframes) {
          if (!Number.isFinite(kf.offsetTicks) || kf.offsetTicks < 0 || kf.offsetTicks > clip.durationTicks + 1) {
            errors.push(`Audio keyframe ${kf.id} pada klip ${clip.id} di luar rentang klip.`);
          }
          if (!Number.isFinite(kf.gainDb) || kf.gainDb < -36 || kf.gainDb > 12) {
            errors.push(`Audio keyframe ${kf.id} pada klip ${clip.id} di luar batas (-36..+12 dB).`);
          }
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function makeUniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export { TICKS_PER_SECOND };
