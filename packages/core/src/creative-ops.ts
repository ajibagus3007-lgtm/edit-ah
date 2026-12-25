import {
  ChromaKeyConfig,
  ClipMotionConfig,
  ClipTransition,
  ClipVideoFx,
  COLOR_LOOK_PRESETS,
  ColorCurveChannel,
  ColorCurvePoint,
  ColorCurvesConfig,
  ColorGradeConfig,
  createDefaultChromaKey,
  createDefaultColorCurves,
  createDefaultColorGrade,
  createDefaultMotion,
  createDefaultVideoFx,
  CustomLutRecord,
  EditAhProject,
  MASTER_EQ_PRESETS,
  MasterEqPresetId,
  MasterGraphicEqConfig,
  PolygonMaskConfig,
  SelectiveColorAdjustment,
  SelectiveColorBand,
  SelectiveColorConfig,
  TimelineClip,
} from "./schema.js";

function cloneColorGrade(cg: ColorGradeConfig): ColorGradeConfig {
  const out: ColorGradeConfig = { ...cg };
  if (cg.curves) {
    out.curves = {
      master: cg.curves.master.map((p) => ({ ...p })),
      r: cg.curves.r.map((p) => ({ ...p })),
      g: cg.curves.g.map((p) => ({ ...p })),
      b: cg.curves.b.map((p) => ({ ...p })),
    };
  }
  if (cg.selectiveColor) {
    const sc: SelectiveColorConfig = {};
    for (const [k, v] of Object.entries(cg.selectiveColor)) {
      if (v) sc[k as SelectiveColorBand] = { ...v };
    }
    out.selectiveColor = sc;
  }
  return out;
}

function normalizeCurvePoints(pts: ColorCurvePoint[] | undefined): ColorCurvePoint[] {
  if (!pts || pts.length < 2) {
    return createDefaultColorCurves().master;
  }
  const cleaned = pts
    .map((p) => ({
      x: Number(clamp(p.x, 0, 1).toFixed(3)),
      y: Number(clamp(p.y, 0, 1).toFixed(3)),
    }))
    .sort((a, b) => a.x - b.x);
  // Guarantee endpoints at x=0 and x=1 for valid FFmpeg curves expressions
  cleaned[0] = { x: 0, y: cleaned[0].y };
  cleaned[cleaned.length - 1] = { x: 1, y: cleaned[cleaned.length - 1].y };
  // Enforce strictly increasing x positions
  for (let i = 1; i < cleaned.length; i++) {
    if (cleaned[i].x <= cleaned[i - 1].x) {
      cleaned[i].x = Math.min(1, Number((cleaned[i - 1].x + 0.01).toFixed(3)));
    }
  }
  return cleaned;
}

function normalizeSelectiveColor(
  sel: SelectiveColorConfig | undefined
): SelectiveColorConfig | undefined {
  if (!sel) return undefined;
  const out: SelectiveColorConfig = {};
  let hasAny = false;
  for (const [key, adj] of Object.entries(sel) as Array<[SelectiveColorBand, SelectiveColorAdjustment | undefined]>) {
    if (!adj) continue;
    const norm: SelectiveColorAdjustment = {
      c: Number(clamp(adj.c, -1, 1).toFixed(2)),
      m: Number(clamp(adj.m, -1, 1).toFixed(2)),
      y: Number(clamp(adj.y, -1, 1).toFixed(2)),
      k: Number(clamp(adj.k, -1, 1).toFixed(2)),
    };
    if (
      Math.abs(norm.c) >= 0.01 ||
      Math.abs(norm.m) >= 0.01 ||
      Math.abs(norm.y) >= 0.01 ||
      Math.abs(norm.k) >= 0.01
    ) {
      out[key] = norm;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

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
      ...(project.settings.beatTicks ? { beatTicks: [...project.settings.beatTicks] } : {}),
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
    overlays: (project.overlays ?? []).map((o) => ({
      ...o,
      ...(o.gradientColors
        ? { gradientColors: [o.gradientColors[0], o.gradientColors[1]] as [string, string] }
        : {}),
    })),
    spectrumLayers: (project.spectrumLayers ?? []).map((s) => ({ ...s })),
    particleLayers: (project.particleLayers ?? []).map((p) => ({ ...p })),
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
        ...(c.colorGrade ? { colorGrade: cloneColorGrade(c.colorGrade) } : {}),
        ...(c.motion ? { motion: { ...c.motion } } : {}),
        ...(c.chromaKey ? { chromaKey: { ...c.chromaKey } } : {}),
        ...(c.polygonMask
          ? {
              polygonMask: {
                ...c.polygonMask,
                points: c.polygonMask.points.map((p) => ({ ...p })),
              },
            }
          : {}),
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

  let base = clip.colorGrade ? cloneColorGrade(clip.colorGrade) : createDefaultColorGrade();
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

  let nextCurves: ColorCurvesConfig | undefined = base.curves;
  if ("curves" in patch) {
    if (!patch.curves) {
      nextCurves = undefined;
    } else {
      const defaults = createDefaultColorCurves();
      const channels: ColorCurveChannel[] = ["master", "r", "g", "b"];
      nextCurves = {
        master: normalizeCurvePoints(patch.curves.master ?? base.curves?.master ?? defaults.master),
        r: normalizeCurvePoints(patch.curves.r ?? base.curves?.r ?? defaults.r),
        g: normalizeCurvePoints(patch.curves.g ?? base.curves?.g ?? defaults.g),
        b: normalizeCurvePoints(patch.curves.b ?? base.curves?.b ?? defaults.b),
      };
      const isIdentity = channels.every((ch) =>
        nextCurves![ch].every((pt) => Math.abs(pt.y - pt.x) < 0.008)
      );
      if (isIdentity) nextCurves = undefined;
    }
  }

  const nextSelective =
    "selectiveColor" in patch
      ? normalizeSelectiveColor(patch.selectiveColor)
      : normalizeSelectiveColor(base.selectiveColor);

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
    ...(nextCurves ? { curves: nextCurves } : { curves: undefined }),
    ...(nextSelective ? { selectiveColor: nextSelective } : { selectiveColor: undefined }),
  };
  if (!clip.colorGrade.curves) delete clip.colorGrade.curves;
  if (!clip.colorGrade.selectiveColor) delete clip.colorGrade.selectiveColor;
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
    let br = Math.max(0.4, 1 + color.brightness);
    let con = color.contrast;
    let sat = color.saturation;
    let sepiaAmt = color.temperature > 0.04 ? color.temperature * 0.35 : 0;
    let hueDeg = color.temperature < -0.04 ? color.temperature * 18 : 0;

    // Approximate master curve midtone brightness & shadow-highlight contrast live in preview
    if (color.curves?.master && color.curves.master.length >= 3) {
      const m = color.curves.master;
      const sampleAt = (xTarget: number) => {
        const closest = m.reduce((best, pt) =>
          Math.abs(pt.x - xTarget) < Math.abs(best.x - xTarget) ? pt : best
        );
        return closest.y - closest.x;
      };
      const midDelta = sampleAt(0.5);
      const hiDelta = sampleAt(0.75);
      const loDelta = sampleAt(0.25);
      br = Math.max(0.4, br + midDelta * 0.9);
      con = Math.max(0.5, con + (hiDelta - loDelta) * 0.9);
    }

    // Gentle warmth/hue preview hint for R/B curves
    if (color.curves?.r && color.curves?.b) {
      const rMid = color.curves.r.find((p) => Math.abs(p.x - 0.5) < 0.15);
      const bMid = color.curves.b.find((p) => Math.abs(p.x - 0.5) < 0.15);
      const rbDiff = ((rMid ? rMid.y - rMid.x : 0) - (bMid ? bMid.y - bMid.x : 0));
      if (rbDiff > 0.03) sepiaAmt = Math.min(0.6, sepiaAmt + rbDiff * 0.8);
      if (rbDiff < -0.03) hueDeg += rbDiff * 24;
    }

    if (color.selectiveColor) {
      const totalShift = Object.values(color.selectiveColor).reduce(
        (acc, adj) =>
          acc + (adj ? Math.abs(adj.c) + Math.abs(adj.m) + Math.abs(adj.y) : 0),
        0
      );
      if (totalShift > 0.05) {
        sat = Math.min(2.0, sat + Math.min(0.2, totalShift * 0.06));
      }
    }

    if (Math.abs(br - 1) > 0.01) parts.push(`brightness(${br.toFixed(2)})`);
    if (Math.abs(con - 1) > 0.01) parts.push(`contrast(${con.toFixed(2)})`);
    if (Math.abs(sat - 1) > 0.01) parts.push(`saturate(${sat.toFixed(2)})`);
    if (sepiaAmt > 0.01) parts.push(`sepia(${sepiaAmt.toFixed(2)})`);
    if (Math.abs(hueDeg) > 1) parts.push(`hue-rotate(${Math.round(hueDeg)}deg)`);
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
      case "beat-glow":
        parts.push(`brightness(${(1 + 0.1 * k).toFixed(2)})`, `saturate(${(1 + 0.2 * k).toFixed(2)})`);
        break;
      case "beat-side-blur":
        parts.push(`contrast(${(1 + 0.14 * k).toFixed(2)})`, `blur(${(k * 1.6).toFixed(1)}px)`);
        break;
      case "beat-shockwave":
        parts.push(`contrast(${(1 + 0.22 * k).toFixed(2)})`, `saturate(${(1 + 0.28 * k).toFixed(2)})`);
        break;
      default:
        break;
    }
  }

  return parts.length > 0 ? parts.join(" ") : "none";
}

export function createPresetPolygonMask(
  shape: "rect" | "diamond" | "triangle" | "octagon"
): PolygonMaskConfig {
  switch (shape) {
    case "diamond":
      return {
        enabled: true,
        points: [
          { x: 0.5, y: 0.08 },
          { x: 0.9, y: 0.5 },
          { x: 0.5, y: 0.92 },
          { x: 0.1, y: 0.5 },
        ],
        featherPx: 4,
        inverted: false,
      };
    case "triangle":
      return {
        enabled: true,
        points: [
          { x: 0.5, y: 0.1 },
          { x: 0.9, y: 0.88 },
          { x: 0.1, y: 0.88 },
        ],
        featherPx: 2,
        inverted: false,
      };
    case "octagon":
      return {
        enabled: true,
        points: [
          { x: 0.3, y: 0.08 },
          { x: 0.7, y: 0.08 },
          { x: 0.92, y: 0.3 },
          { x: 0.92, y: 0.7 },
          { x: 0.7, y: 0.92 },
          { x: 0.3, y: 0.92 },
          { x: 0.08, y: 0.7 },
          { x: 0.08, y: 0.3 },
        ],
        featherPx: 4,
        inverted: false,
      };
    case "rect":
    default:
      return {
        enabled: true,
        points: [
          { x: 0.12, y: 0.12 },
          { x: 0.88, y: 0.12 },
          { x: 0.88, y: 0.88 },
          { x: 0.12, y: 0.88 },
        ],
        featherPx: 2,
        inverted: false,
      };
  }
}

export function setClipPolygonMask(
  project: EditAhProject,
  clipId: string,
  patch: Partial<PolygonMaskConfig> | null
): EditAhProject {
  const next = cloneForCreative(project);
  const clip = findClipMut(next, clipId);
  if (!clip || clip.kind === "audio") return project;

  if (patch === null) {
    delete clip.polygonMask;
    return next;
  }

  const prev: PolygonMaskConfig = clip.polygonMask ?? {
    enabled: false,
    points: [],
    featherPx: 2,
    inverted: false,
  };
  const nextPoints = (patch.points ?? prev.points).map((p) => ({
    x: Number(clamp(p.x, 0, 1).toFixed(4)),
    y: Number(clamp(p.y, 0, 1).toFixed(4)),
  }));

  clip.polygonMask = {
    enabled: Boolean(patch.enabled ?? prev.enabled),
    points: nextPoints,
    featherPx: Number(clamp(patch.featherPx ?? prev.featherPx, 0, 40).toFixed(1)),
    inverted: Boolean(patch.inverted ?? prev.inverted),
  };
  return next;
}

export function updateProjectMasterEq(
  project: EditAhProject,
  patch: Partial<MasterGraphicEqConfig>
): EditAhProject {
  const next = cloneForCreative(project);
  const prev: MasterGraphicEqConfig = next.settings.masterEq ?? {
    enabled: false,
    preAmpDb: 0,
    bandsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    activePresetId: "flat",
  };
  const bandsDb = Array.from({ length: 12 }, (_, idx) => {
    const val = patch.bandsDb ? patch.bandsDb[idx] : prev.bandsDb[idx];
    return Number(clamp(val ?? 0, -12, 12).toFixed(1));
  });
  next.settings.masterEq = {
    enabled: Boolean(patch.enabled ?? prev.enabled),
    preAmpDb: Number(clamp(patch.preAmpDb ?? prev.preAmpDb, -12, 12).toFixed(1)),
    bandsDb,
    activePresetId: patch.activePresetId ?? "custom",
  };
  return next;
}

export function applyMasterEqPreset(
  project: EditAhProject,
  presetId: MasterEqPresetId
): EditAhProject {
  const found = MASTER_EQ_PRESETS.find((p) => p.id === presetId);
  if (!found) return project;
  return updateProjectMasterEq(project, {
    enabled: presetId !== "flat",
    preAmpDb: found.preAmpDb,
    bandsDb: [...found.bandsDb],
    activePresetId: found.id,
  });
}

/**
 * Shared deterministic beat pulse evaluator (0..1) used identically by preview and FFmpeg export.
 * Peaks at 1.0 on exact beat timestamps and falls off quadratically over windowSec.
 * Falls back to a steady 120 BPM pulse only when no beat timestamps exist yet.
 */
export function evaluateBeatPulseAtSec(
  timeSec: number,
  beatTimesSec: number[],
  windowSec = 0.14
): number {
  if (!beatTimesSec || beatTimesSec.length === 0) {
    return Math.pow(Math.abs(Math.sin(Math.PI * 2 * timeSec)), 4);
  }
  const w = Math.max(0.03, windowSec);
  let sum = 0;
  for (let i = 0; i < beatTimesSec.length; i++) {
    const dt = Math.abs(timeSec - beatTimesSec[i]);
    if (dt < w) {
      const lin = 1 - dt / w;
      sum += lin * lin;
    }
  }
  return Math.min(1, Math.max(0, sum));
}
