import {
  ChromaKeyConfig,
  ClipMotionConfig,
  ClipTransition,
  ClipVideoFx,
  COLOR_LOOK_PRESETS,
  ColorGradeConfig,
  createDefaultChromaKey,
  createDefaultColorGrade,
  createDefaultMotion,
  createDefaultVideoFx,
  CustomLutRecord,
  EditAhProject,
  TimelineClip,
} from "./schema.js";

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function cloneForCreative(project: EditAhProject): EditAhProject {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    settings: {
      ...project.settings,
      autoDucking: { ...project.settings.autoDucking },
    },
    assets: { ...project.assets },
    customFonts: project.customFonts.map((f) => ({ ...f })),
    customLuts: project.customLuts.map((l) => ({ ...l })),
    roughCut: {
      ...project.roughCut,
      customGlossary: [...project.roughCut.customGlossary],
      ignoredFillers: [...project.roughCut.ignoredFillers],
    },
    captions: { ...project.captions },
    transcripts: { ...project.transcripts },
    tracks: project.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => ({
        ...c,
        transform: { ...c.transform },
        audio: {
          ...c.audio,
          keyframes: c.audio.keyframes ? c.audio.keyframes.map((k) => ({ ...k })) : [],
        },
        ...(c.transitionIn ? { transitionIn: { ...c.transitionIn } } : {}),
        ...(c.videoFx ? { videoFx: { ...c.videoFx } } : {}),
        ...(c.colorGrade ? { colorGrade: { ...c.colorGrade } } : {}),
        ...(c.motion ? { motion: { ...c.motion } } : {}),
        ...(c.chromaKey ? { chromaKey: { ...c.chromaKey } } : {}),
      })),
    })),
  };
}

function findClipMut(project: EditAhProject, clipId: string): TimelineClip | null {
  for (const t of project.tracks) {
    const found = t.clips.find((c) => c.id === clipId);
    if (found) return found;
  }
  return null;
}

export function setClipTransition(
  project: EditAhProject,
  clipId: string,
  transition: ClipTransition
): EditAhProject {
  const next = cloneForCreative(project);
  const clip = findClipMut(next, clipId);
  if (!clip || clip.kind === "audio") return project;

  if (transition.type === "none") {
    delete clip.transitionIn;
  } else {
    clip.transitionIn = {
      type: transition.type,
      durationSec: Number(clamp(transition.durationSec, 0.15, 1.2).toFixed(2)),
    };
  }
  return next;
}

/**
 * Applies a scene transition to every non-first clip on V1 Utama in one click.
 */
export function applyTransitionToAllScenes(
  project: EditAhProject,
  transition: ClipTransition
): { project: EditAhProject; appliedCount: number } {
  const next = cloneForCreative(project);
  const mainTrack = next.tracks.find((t) => t.role === "main");
  if (!mainTrack || mainTrack.clips.length <= 1) {
    return { project, appliedCount: 0 };
  }

  const sorted = [...mainTrack.clips].sort(
    (a, b) => a.timelineStartTicks - b.timelineStartTicks
  );
  let appliedCount = 0;
  for (let i = 1; i < sorted.length; i++) {
    if (transition.type === "none") {
      delete sorted[i].transitionIn;
    } else {
      sorted[i].transitionIn = {
        type: transition.type,
        durationSec: Number(clamp(transition.durationSec, 0.15, 1.2).toFixed(2)),
      };
      appliedCount += 1;
    }
  }
  return { project: next, appliedCount };
}

export function setClipVideoFx(
  project: EditAhProject,
  clipId: string,
  patch: Partial<ClipVideoFx>
): EditAhProject {
  const next = cloneForCreative(project);
  const clip = findClipMut(next, clipId);
  if (!clip || clip.kind === "audio") return project;

  const base = clip.videoFx ?? createDefaultVideoFx();
  clip.videoFx = {
    presetId: patch.presetId ?? base.presetId,
    intensity: Number(clamp(patch.intensity ?? base.intensity, 0, 1).toFixed(2)),
  };
  return next;
}

export function setClipColorGrade(
  project: EditAhProject,
  clipId: string,
  patch: Partial<ColorGradeConfig>
): EditAhProject {
  const next = cloneForCreative(project);
  const clip = findClipMut(next, clipId);
  if (!clip || clip.kind === "audio") return project;

  let base = clip.colorGrade ? { ...clip.colorGrade } : createDefaultColorGrade();
  if (patch.lookId && patch.lookId !== "custom" && patch.lookId in COLOR_LOOK_PRESETS) {
    const preset = COLOR_LOOK_PRESETS[patch.lookId];
    base = {
      ...base,
      lookId: preset.id,
      ...preset.values,
    };
  } else if (patch.lookId === undefined && patch.lutFileName === undefined) {
    base.lookId = "custom";
  }

  clip.colorGrade = {
    ...base,
    ...patch,
    brightness: Number(clamp(patch.brightness ?? base.brightness, -0.5, 0.5).toFixed(3)),
    contrast: Number(clamp(patch.contrast ?? base.contrast, 0.5, 1.8).toFixed(3)),
    saturation: Number(clamp(patch.saturation ?? base.saturation, 0, 2.0).toFixed(3)),
    gamma: Number(clamp(patch.gamma ?? base.gamma, 0.5, 1.8).toFixed(3)),
    temperature: Number(clamp(patch.temperature ?? base.temperature, -1, 1).toFixed(3)),
    tint: Number(clamp(patch.tint ?? base.tint, -1, 1).toFixed(3)),
    lutIntensity: Number(clamp(patch.lutIntensity ?? base.lutIntensity, 0, 1).toFixed(2)),
  };
  return next;
}

export function setClipMotion(
  project: EditAhProject,
  clipId: string,
  patch: Partial<ClipMotionConfig>
): EditAhProject {
  const next = cloneForCreative(project);
  const clip = findClipMut(next, clipId);
  if (!clip || clip.kind === "audio") return project;

  const base = clip.motion ?? createDefaultMotion();
  clip.motion = {
    presetId: patch.presetId ?? base.presetId,
    intensity: Number(clamp(patch.intensity ?? base.intensity, 0, 1).toFixed(2)),
  };
  return next;
}

export function setClipChromaKey(
  project: EditAhProject,
  clipId: string,
  patch: Partial<ChromaKeyConfig>
): EditAhProject {
  const next = cloneForCreative(project);
  const clip = findClipMut(next, clipId);
  if (!clip || clip.kind === "audio") return project;

  const base = clip.chromaKey ?? createDefaultChromaKey();
  clip.chromaKey = {
    enabled: patch.enabled ?? base.enabled,
    keyColor: /^#[0-9a-fA-F]{6}$/.test(patch.keyColor ?? "") ? patch.keyColor! : base.keyColor,
    similarity: Number(clamp(patch.similarity ?? base.similarity, 0.01, 0.5).toFixed(2)),
    blend: Number(clamp(patch.blend ?? base.blend, 0, 0.3).toFixed(2)),
  };
  return next;
}

export function addCustomLutRecord(
  project: EditAhProject,
  lut: CustomLutRecord
): EditAhProject {
  const exists = project.customLuts.some((l) => l.fileName === lut.fileName);
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    customLuts: exists
      ? project.customLuts.map((l) => (l.fileName === lut.fileName ? lut : l))
      : [...project.customLuts, lut],
  };
}

/**
 * Shared real-time motion transform evaluator for animated B-Roll / talking-head clips.
 */
export function evaluateMotionTransformAtProgress(
  baseScale: number,
  motion: ClipMotionConfig | undefined,
  progress01: number
): { scale: number; translateXPct: number; translateYPct: number; opacity: number } {
  const p = clamp(progress01, 0, 1);
  if (!motion || motion.presetId === "none" || motion.intensity <= 0.01) {
    return { scale: baseScale, translateXPct: 0, translateYPct: 0, opacity: 1 };
  }
  const k = clamp(motion.intensity, 0, 1);
  const ease = 0.5 - 0.5 * Math.cos(Math.PI * p);

  switch (motion.presetId) {
    case "ken-burns-in":
      return { scale: baseScale * (1 + 0.14 * k * ease), translateXPct: 0, translateYPct: 0, opacity: 1 };
    case "ken-burns-out":
      return { scale: baseScale * (1 + 0.14 * k * (1 - ease)), translateXPct: 0, translateYPct: 0, opacity: 1 };
    case "pan-left":
      return { scale: baseScale * (1 + 0.1 * k), translateXPct: (4 - 8 * ease) * k, translateYPct: 0, opacity: 1 };
    case "pan-right":
      return { scale: baseScale * (1 + 0.1 * k), translateXPct: (-4 + 8 * ease) * k, translateYPct: 0, opacity: 1 };
    case "zoom-pulse":
      return { scale: baseScale * (1 + 0.1 * k * Math.sin(Math.PI * p)), translateXPct: 0, translateYPct: 0, opacity: 1 };
    case "slide-up-reveal": {
      const reveal = Math.min(1, p * 4);
      const easeOut = 1 - Math.pow(1 - reveal, 3);
      return {
        scale: baseScale,
        translateXPct: 0,
        translateYPct: (1 - easeOut) * 12 * k,
        opacity: 0.25 + 0.75 * easeOut,
      };
    }
    default:
      return { scale: baseScale, translateXPct: 0, translateYPct: 0, opacity: 1 };
  }
}

/**
 * Generates a fast 60fps CSS filter string approximating Color Grade + Video FX in live Monitor preview.
 */
export function buildPreviewCssFilter(
  color: ColorGradeConfig | undefined,
  fx: ClipVideoFx | undefined
): string {
  const parts: string[] = [];

  if (color) {
    const br = Math.max(0.4, 1 + color.brightness);
    if (Math.abs(br - 1) > 0.01) parts.push(`brightness(${br.toFixed(2)})`);
    if (Math.abs(color.contrast - 1) > 0.01) parts.push(`contrast(${color.contrast.toFixed(2)})`);
    if (Math.abs(color.saturation - 1) > 0.01) parts.push(`saturate(${color.saturation.toFixed(2)})`);
    if (color.temperature > 0.04) parts.push(`sepia(${(color.temperature * 0.35).toFixed(2)})`);
    if (color.temperature < -0.04) parts.push(`hue-rotate(${Math.round(color.temperature * 18)}deg)`);
  }

  if (fx && fx.presetId !== "none" && fx.intensity > 0.01) {
    const k = clamp(fx.intensity, 0, 1);
    switch (fx.presetId) {
      case "glow":
        parts.push(`brightness(${(1 + 0.14 * k).toFixed(2)})`, `contrast(${(1 + 0.08 * k).toFixed(2)})`, `saturate(${(1 + 0.2 * k).toFixed(2)})`);
        break;
      case "film-grain":
        parts.push(`contrast(${(1 + 0.12 * k).toFixed(2)})`, `sepia(${(0.14 * k).toFixed(2)})`);
        break;
      case "vignette":
        parts.push(`contrast(${(1 + 0.12 * k).toFixed(2)})`);
        break;
      case "blur":
        parts.push(`blur(${(k * 4.5).toFixed(1)}px)`);
        break;
      case "sharpen":
        parts.push(`contrast(${(1 + 0.16 * k).toFixed(2)})`, `saturate(${(1 + 0.08 * k).toFixed(2)})`);
        break;
      case "rgb-glitch":
        parts.push(`contrast(${(1 + 0.2 * k).toFixed(2)})`, `hue-rotate(${Math.round(k * 20)}deg)`);
        break;
      case "retro-vhs":
        parts.push(`sepia(${(0.32 * k).toFixed(2)})`, `contrast(${(1 + 0.14 * k).toFixed(2)})`, `saturate(${(1 - 0.18 * k).toFixed(2)})`);
        break;
      case "bw-noir":
        parts.push(`grayscale(${k.toFixed(2)})`, `contrast(${(1 + 0.35 * k).toFixed(2)})`);
        break;
      case "dream-warm":
        parts.push(`sepia(${(0.28 * k).toFixed(2)})`, `brightness(${(1 + 0.08 * k).toFixed(2)})`, `blur(${(0.8 * k).toFixed(1)}px)`);
        break;
      case "cyber-cool":
        parts.push(`saturate(${(1 + 0.38 * k).toFixed(2)})`, `hue-rotate(${Math.round(-16 * k)}deg)`, `contrast(${(1 + 0.16 * k).toFixed(2)})`);
        break;
      default:
        break;
    }
  }

  return parts.length > 0 ? parts.join(" ") : "none";
}
