import { MIN_CLIP_DURATION_TICKS, TICKS_PER_SECOND } from "./timebase.js";

export type AspectRatio = "9:16" | "16:9" | "1:1" | "4:5";
export type CanvasBgMode = "black" | "blur" | "color";
export type FramingGridMode =
  | "off"
  | "thirds"
  | "golden-ratio"
  | "golden-spiral"
  | "center-cross"
  | "safe-margins"
  | "diagonals"
  | "square-grid";
export type FpsOption = 24 | 25 | 30 | 60;
export type ExportResolution = "720p" | "1080p" | "1440p" | "4k";
export type ExportFormat = "mp4" | "webm" | "mp3";
export type LoudnessTarget = -14 | -16 | -23;
export type TrackKind = "video" | "audio";
export type TrackRole = "overlay" | "main" | "dialogue" | "music" | "sfx";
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
  provider: "vad-sample" | "vad-script" | "srt-import" | "lrc-import" | "whisper-local";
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

export {
  CAPTION_STYLE_PRESETS,
  CAPTION_STYLE_LIST,
  FREE_GOOGLE_FONT_CATALOG,
  type CaptionStyleId,
  type CaptionCategory,
  type CaptionAnimationMode,
  type CaptionStylePreset,
  type FreeGoogleFontEntry,
} from "./caption-templates.js";
import type { CaptionStyleId } from "./caption-templates.js";
import { CAPTION_STYLE_PRESETS } from "./caption-templates.js";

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
  hideBracketedNotes?: boolean;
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
  | "fadegrays"
  | "fadefast"
  | "fadeslow"
  | "dissolve"
  | "wipeleft"
  | "wiperight"
  | "wipeup"
  | "wipedown"
  | "wipetl"
  | "wipetr"
  | "wipebl"
  | "wipebr"
  | "slideleft"
  | "slideright"
  | "slideup"
  | "slidedown"
  | "coverleft"
  | "coverright"
  | "coverup"
  | "coverdown"
  | "revealleft"
  | "revealright"
  | "revealup"
  | "revealdown"
  | "smoothleft"
  | "smoothright"
  | "smoothup"
  | "smoothdown"
  | "circleopen"
  | "circleclose"
  | "circlecrop"
  | "rectcrop"
  | "vertopen"
  | "vertclose"
  | "horzopen"
  | "horzclose"
  | "diagtl"
  | "diagtr"
  | "diagbl"
  | "diagbr"
  | "hlslice"
  | "hrslice"
  | "vuslice"
  | "vdslice"
  | "hlwind"
  | "hrwind"
  | "vuwind"
  | "vdwind"
  | "hblur"
  | "squeezeh"
  | "squeezev"
  | "zoomin"
  | "pixelize"
  | "radial"
  | "distance";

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
  | "cyber-cool"
  | "beat-glow"
  | "beat-side-blur"
  | "beat-shockwave";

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

export type ColorCurveChannel = "master" | "r" | "g" | "b";

export interface ColorCurvePoint {
  x: number; // 0 .. 1
  y: number; // 0 .. 1
}

export type ColorCurvesConfig = Record<ColorCurveChannel, ColorCurvePoint[]>;

export type SelectiveColorBand =
  | "reds"
  | "yellows"
  | "greens"
  | "cyans"
  | "blues"
  | "magentas"
  | "whites"
  | "neutrals";

export interface SelectiveColorAdjustment {
  c: number; // -1 .. 1 (cyan <-> red)
  m: number; // -1 .. 1 (magenta <-> green)
  y: number; // -1 .. 1 (yellow <-> blue)
  k: number; // -1 .. 1 (black / darkening <-> lightening)
}

export type SelectiveColorConfig = Partial<Record<SelectiveColorBand, SelectiveColorAdjustment>>;

export interface SelectiveColorBandMeta {
  id: SelectiveColorBand;
  label: string;
  swatch: string;
  hint: string;
}

export const SELECTIVE_COLOR_BANDS: SelectiveColorBandMeta[] = [
  { id: "reds", label: "Merah", swatch: "#EF4444", hint: "Hanya mengubah warna merah & kulit hangat." },
  { id: "yellows", label: "Kuning", swatch: "#F59E0B", hint: "Hanya mengubah warna kuning & oranye." },
  { id: "greens", label: "Hijau", swatch: "#22C55E", hint: "Hanya mengubah warna hijau & dedaunan." },
  { id: "cyans", label: "Cyan", swatch: "#06B6D4", hint: "Hanya mengubah warna cyan & langit terang." },
  { id: "blues", label: "Biru", swatch: "#3B82F6", hint: "Hanya mengubah warna biru & bayangan sejuk." },
  { id: "magentas", label: "Magenta", swatch: "#A855F7", hint: "Hanya mengubah warna ungu & magenta." },
  { id: "whites", label: "Sorotan", swatch: "#F8FAFC", hint: "Hanya mengubah area terang / highlight." },
  { id: "neutrals", label: "Netral", swatch: "#94A3B8", hint: "Hanya mengubah midtone / abu-abu netral." },
];

export function createIdentityCurvePoints(): ColorCurvePoint[] {
  return [
    { x: 0, y: 0 },
    { x: 0.25, y: 0.25 },
    { x: 0.5, y: 0.5 },
    { x: 0.75, y: 0.75 },
    { x: 1, y: 1 },
  ];
}

export function createDefaultColorCurves(): ColorCurvesConfig {
  return {
    master: createIdentityCurvePoints(),
    r: createIdentityCurvePoints(),
    g: createIdentityCurvePoints(),
    b: createIdentityCurvePoints(),
  };
}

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
  curves?: ColorCurvesConfig;
  selectiveColor?: SelectiveColorConfig;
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

export type KeyframeEasing = "linear" | "ease-in" | "ease-out" | "ease-in-out";

export type ClipFitMode = "contain" | "cover" | "blur-bg";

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
  fitMode?: ClipFitMode;
  flipH?: boolean;
  flipV?: boolean;
  keyframes?: TransformKeyframe[];
}

export type OverlayLayerKind = "text" | "shape" | "sticker";

export type OverlayInOutAnimation =
  | "none"
  | "fade"
  | "pop-bounce"
  | "elastic"
  | "heavy-drop"
  | "slide-left"
  | "slide-right"
  | "slide-up"
  | "slide-down"
  | "zoom-in"
  | "zoom-out"
  | "slam"
  | "typewriter"
  | "blur-focus"
  | "glitch-snap"
  | "flip-3d"
  | "wipe-linear"
  | "word-pop";

export type OverlayLoopAnimation =
  | "static"
  | "pulse"
  | "float"
  | "wave"
  | "beat"
  | "shimmer"
  | "glow"
  | "shake"
  | "swing"
  | "flicker"
  | "chroma"
  | "rgb";

export interface GraphicOverlayItem {
  id: string;
  kind: OverlayLayerKind;
  label: string;
  text: string;
  shapeType?: "pill" | "rect" | "badge";
  stickerPresetId?: string;
  stickerAssetId?: string;
  startTicks: number;
  durationTicks: number;
  x: number;         // normalized -0.9 .. 0.9
  y: number;         // normalized -0.9 .. 0.9
  widthPct: number;  // 10 .. 95
  fontSizePx: number;
  color: string;     // #RRGGBB
  bgColor: string;   // #RRGGBB
  opacity: number;   // 0.05 .. 1
  rotationDeg?: number;
  inAnimation?: OverlayInOutAnimation;
  outAnimation?: OverlayInOutAnimation;
  loopAnimation?: OverlayLoopAnimation;
  animDurationSec?: number;
  gradientColors?: [string, string];
  shadowColor?: string;
  shadowBlur?: number;
  outlineWidth?: number;
  outlineColor?: string;
  fontFamily?: string;
}

export interface SpectrumLayerItem {
  id: string;
  presetId: string;
  label: string;
  startTicks: number;
  durationTicks: number;
  x: number;              // -0.9 .. 0.9
  y: number;              // -0.9 .. 0.9
  widthPct: number;       // 20 .. 100
  heightPct: number;      // 10 .. 70
  primaryColor: string;   // #RRGGBB
  secondaryColor: string; // #RRGGBB
  opacity: number;        // 0.1 .. 1
  sensitivity: number;    // 0.4 .. 2.5
  barCount: number;       // 16 .. 64
  centerLogoAssetId?: string;
}

export interface ParticleLayerItem {
  id: string;
  presetId: string;
  label: string;
  startTicks: number;
  durationTicks: number;
  density: number;        // 0.2 .. 2.0
  speed: number;          // 0.3 .. 2.5
  size: number;           // 0.5 .. 2.2
  opacity: number;        // 0.1 .. 1
  colorOverride?: string; // optional #RRGGBB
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

export interface MaskPoint {
  x: number; // normalized 0 .. 1
  y: number; // normalized 0 .. 1
}

export interface PolygonMaskConfig {
  enabled: boolean;
  points: MaskPoint[]; // >= 3 vertices
  featherPx: number;   // 0 .. 40
  inverted: boolean;
}

export type MasterEqPresetId =
  | "flat"
  | "bass-boost"
  | "vocal"
  | "club-remix"
  | "pop"
  | "rock"
  | "lofi"
  | "warm"
  | "bright"
  | "acoustic"
  | "edm-festival"
  | "cinema-wide"
  | "sub-heavy"
  | "podcast-pro"
  | "karaoke"
  | "late-night";

export interface MasterGraphicEqConfig {
  enabled: boolean;
  preAmpDb: number;  // -12 .. +12
  bandsDb: number[]; // length 12 (32Hz..20kHz), each -12 .. +12
  activePresetId: MasterEqPresetId | "custom";
}

export const MASTER_EQ_FREQS = [
  32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 12000, 16000, 20000,
] as const;

export const MASTER_EQ_PRESETS: Array<{
  id: MasterEqPresetId;
  name: string;
  preAmpDb: number;
  bandsDb: number[];
}> = [
  { id: "flat", name: "Flat", preAmpDb: 0, bandsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: "bass-boost", name: "Bass Boost", preAmpDb: -1, bandsDb: [6, 5, 4, 2, 0, 0, 0, 0, 1, 1, 0, 0] },
  { id: "vocal", name: "Vocal", preAmpDb: 0, bandsDb: [-4, -3, -1, 1, 2, 3, 4, 3, 1, 0, 0, -1] },
  { id: "club-remix", name: "Club / Remix", preAmpDb: -2, bandsDb: [5, 6, 4, 1, -1, 0, 2, 3, 4, 4, 3, 2] },
  { id: "pop", name: "Pop", preAmpDb: 0, bandsDb: [-1, 1, 2, 1, 0, 1, 2, 3, 3, 2, 1, 0] },
  { id: "rock", name: "Rock", preAmpDb: -1, bandsDb: [4, 3, 1, -1, -2, -1, 1, 3, 4, 4, 3, 2] },
  { id: "lofi", name: "Lo-Fi", preAmpDb: 0, bandsDb: [-3, 1, 3, 2, 1, -1, -3, -5, -7, -9, -10, -12] },
  { id: "warm", name: "Warm", preAmpDb: 0, bandsDb: [2, 3, 2, 2, 1, 0, -1, -2, -2, -3, -3, -4] },
  { id: "bright", name: "Bright", preAmpDb: -1, bandsDb: [-2, -1, 0, 0, 0, 1, 2, 3, 4, 5, 5, 4] },
  { id: "acoustic", name: "Acoustic", preAmpDb: 0, bandsDb: [2, 2, 1, 0, 1, 1, 2, 3, 3, 2, 1, 0] },
  { id: "edm-festival", name: "EDM / Festival", preAmpDb: -2, bandsDb: [7, 6, 3, 0, -2, -1, 1, 3, 5, 5, 4, 3] },
  { id: "cinema-wide", name: "Cinema Wide", preAmpDb: -1, bandsDb: [5, 4, 2, 0, -1, 0, 1, 2, 3, 4, 4, 3] },
  { id: "sub-heavy", name: "Sub Heavy", preAmpDb: -2, bandsDb: [8, 7, 4, 1, 0, 0, 0, 0, 0, 1, 1, 0] },
  { id: "podcast-pro", name: "Podcast Pro", preAmpDb: 0, bandsDb: [-8, -5, -1, 1, 1, 2, 3, 4, 2, 1, 0, -2] },
  { id: "karaoke", name: "Karaoke", preAmpDb: 0, bandsDb: [2, 2, 1, 0, -4, -6, -6, -3, 1, 2, 2, 1] },
  { id: "late-night", name: "Late Night", preAmpDb: -1, bandsDb: [-4, -2, 0, 1, 2, 2, 1, 0, -1, -2, -3, -4] },
];

export function createDefaultMasterGraphicEq(): MasterGraphicEqConfig {
  return {
    enabled: false,
    preAmpDb: 0,
    bandsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    activePresetId: "flat",
  };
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
  polygonMask?: PolygonMaskConfig;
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
  canvasBgMode?: CanvasBgMode;
  canvasBgColor?: string;
  masterEq?: MasterGraphicEqConfig;
  beatTicks?: number[];
  beatBpm?: number | null;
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
  spectrumLayers?: SpectrumLayerItem[];
  particleLayers?: ParticleLayerItem[];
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
  format?: ExportFormat;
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
  fitMode: "contain",
  flipH: false,
  flipV: false,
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
    hideBracketedNotes: false,
  };
}

export function cloneTranscript(t: AssetTranscript): AssetTranscript {
  return {
    ...t,
    segments: t.segments.map((s) => ({ ...s })),
    words: t.words.map((w) => ({ ...w })),
  };
}

export {
  TRANSITION_CATALOG,
  getDefaultSfxIdForTransition,
  type TransitionCatalogItem,
  type TransitionCategory,
  type SfxCatalogEntry,
} from "./transitions-catalog.js";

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
  { id: "beat-glow", name: "Beat Glow", description: "Kilau cahaya berdenyut mengikuti beat audio.", defaultIntensity: 0.65 },
  { id: "beat-side-blur", name: "Beat Side Blur", description: "Vignette & blur tepi dramatis untuk drop musik.", defaultIntensity: 0.6 },
  { id: "beat-shockwave", name: "Beat Shockwave", description: "Getar warna & RGB punch mengikuti irama.", defaultIntensity: 0.65 },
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
    hideBracketedNotes: Boolean(rawCap?.hideBracketedNotes ?? false),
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
    ? rawPartial.overlays.map((o) => ({
        ...o,
        ...(Array.isArray(o.gradientColors) && o.gradientColors.length === 2
          ? { gradientColors: [o.gradientColors[0], o.gradientColors[1]] as [string, string] }
          : {}),
      }))
    : [];

  const spectrumLayers: SpectrumLayerItem[] = Array.isArray(rawPartial.spectrumLayers)
    ? rawPartial.spectrumLayers.map((s) => ({ ...s }))
    : [];

  const particleLayers: ParticleLayerItem[] = Array.isArray(rawPartial.particleLayers)
    ? rawPartial.particleLayers.map((p) => ({ ...p }))
    : [];

  const normalizedTracks = project.tracks.map((track) => {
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
        ...(clip.polygonMask
          ? {
              polygonMask: {
                enabled: Boolean(clip.polygonMask.enabled),
                points: Array.isArray(clip.polygonMask.points)
                  ? clip.polygonMask.points.map((p) => ({
                      x: Number(Math.min(1, Math.max(0, p.x)).toFixed(4)),
                      y: Number(Math.min(1, Math.max(0, p.y)).toFixed(4)),
                    }))
                  : [],
                featherPx: Number.isFinite(clip.polygonMask.featherPx)
                  ? Math.min(40, Math.max(0, clip.polygonMask.featherPx))
                  : 0,
                inverted: Boolean(clip.polygonMask.inverted),
              },
            }
          : {}),
      })),
    };
  });

  // Auto-add A3 SFX track when upgrading older saved projects
  if (!normalizedTracks.some((t) => t.role === "sfx")) {
    normalizedTracks.push({
      id: "a3-sfx",
      name: "A3 SFX",
      kind: "audio",
      role: "sfx",
      order: normalizedTracks.length,
      muted: false,
      solo: false,
      locked: false,
      volumeDb: -8,
      pan: 0,
      audioRack: createDefaultAudioRack(),
      clips: [],
    });
  }

  const rawBgMode = (project.settings as Partial<ProjectSettings>).canvasBgMode;
  const canvasBgMode: CanvasBgMode =
    rawBgMode === "blur" || rawBgMode === "color" ? rawBgMode : "black";
  const rawBgColor = (project.settings as Partial<ProjectSettings>).canvasBgColor;
  const canvasBgColor =
    typeof rawBgColor === "string" && /^#[0-9a-fA-F]{6}$/.test(rawBgColor.trim())
      ? rawBgColor.trim()
      : "#000000";

  const rawMasterEq = (project.settings as Partial<ProjectSettings>).masterEq;
  const masterEq: MasterGraphicEqConfig = {
    enabled: Boolean(rawMasterEq?.enabled ?? false),
    preAmpDb: Number.isFinite(rawMasterEq?.preAmpDb)
      ? Math.min(12, Math.max(-12, rawMasterEq!.preAmpDb))
      : 0,
    bandsDb: Array.from({ length: 12 }, (_, idx) => {
      const v = rawMasterEq?.bandsDb?.[idx];
      return Number.isFinite(v) ? Math.min(12, Math.max(-12, v!)) : 0;
    }),
    activePresetId: rawMasterEq?.activePresetId ?? "flat",
  };

  const rawBeatTicks = (project.settings as Partial<ProjectSettings>).beatTicks;
  const beatTicks = Array.isArray(rawBeatTicks)
    ? rawBeatTicks
        .filter((v): v is number => Number.isFinite(v) && v >= 0)
        .map((v) => Math.round(v))
        .sort((a, b) => a - b)
    : [];
  const rawBeatBpm = (project.settings as Partial<ProjectSettings>).beatBpm;
  const beatBpm = Number.isFinite(rawBeatBpm) ? Number(rawBeatBpm) : null;

  return {
    ...project,
    settings: {
      ...project.settings,
      autoDucking,
      canvasBgMode,
      canvasBgColor,
      masterEq,
      beatTicks,
      beatBpm,
    },
    assets,
    transcripts,
    roughCut,
    captions,
    customFonts,
    customLuts,
    overlays,
    spectrumLayers,
    particleLayers,
    tracks: normalizedTracks,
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
  const shortSide =
    resolution === "720p"
      ? 720
      : resolution === "1440p"
        ? 1440
        : resolution === "4k"
          ? 2160
          : 1080;
  const longSide =
    resolution === "720p"
      ? 1280
      : resolution === "1440p"
        ? 2560
        : resolution === "4k"
          ? 3840
          : 1920;

  if (ratio === "9:16") return { width: shortSide, height: longSide };
  if (ratio === "16:9") return { width: longSide, height: shortSide };
  if (ratio === "4:5") {
    return {
      width: shortSide,
      height: Math.round((shortSide * 5) / 4 / 2) * 2,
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
      canvasBgMode: "black",
      canvasBgColor: "#000000",
      masterEq: createDefaultMasterGraphicEq(),
      beatTicks: [],
      beatBpm: null,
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
      {
        id: "a3-sfx",
        name: "A3 SFX",
        kind: "audio",
        role: "sfx",
        order: 4,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: -8,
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
    spectrumLayers: [],
    particleLayers: [],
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
