import {
  EditAhProject,
  makeUniqueId,
  ParticleLayerItem,
  SpectrumLayerItem,
} from "./schema.js";

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function mulberryUnit(seed: number): number {
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export type SpectrumVisualStyle =
  | "bars"
  | "mirror-bars"
  | "radial"
  | "halo"
  | "orbit"
  | "starburst"
  | "wave"
  | "dual-wave"
  | "ribbon"
  | "area"
  | "led-dots"
  | "reflect"
  | "center-peak"
  | "arc"
  | "vinyl"
  | "scope";

export interface SpectrumPreset {
  id: string;
  name: string;
  style: SpectrumVisualStyle;
  ffmpegMode: "showfreqs" | "showwaves" | "avectorscope";
  supportsLogo: boolean;
  primaryColor: string;
  secondaryColor: string;
  defaultWidthPct: number;
  defaultHeightPct: number;
  defaultBarCount: number;
  defaultY: number;
}

export const SPECTRUM_PRESET_CATALOG: SpectrumPreset[] = [
  { id: "classic-eq", name: "Classic EQ", style: "bars", ffmpegMode: "showfreqs", supportsLogo: false, primaryColor: "#2DD4BF", secondaryColor: "#38BDF8", defaultWidthPct: 76, defaultHeightPct: 24, defaultBarCount: 32, defaultY: 0.42 },
  { id: "mirror-eq", name: "Mirror EQ", style: "mirror-bars", ffmpegMode: "showfreqs", supportsLogo: false, primaryColor: "#FF6B1A", secondaryColor: "#FBBF24", defaultWidthPct: 78, defaultHeightPct: 28, defaultBarCount: 36, defaultY: 0.0 },
  { id: "radial-ring", name: "Radial Ring", style: "radial", ffmpegMode: "showfreqs", supportsLogo: true, primaryColor: "#38BDF8", secondaryColor: "#A855F7", defaultWidthPct: 54, defaultHeightPct: 42, defaultBarCount: 48, defaultY: 0.0 },
  { id: "pulse-halo", name: "Pulse Halo", style: "halo", ffmpegMode: "avectorscope", supportsLogo: true, primaryColor: "#F43F5E", secondaryColor: "#FBBF24", defaultWidthPct: 52, defaultHeightPct: 40, defaultBarCount: 40, defaultY: 0.0 },
  { id: "orbit-rings", name: "Orbit Rings", style: "orbit", ffmpegMode: "avectorscope", supportsLogo: true, primaryColor: "#818CF8", secondaryColor: "#2DD4BF", defaultWidthPct: 56, defaultHeightPct: 44, defaultBarCount: 32, defaultY: 0.0 },
  { id: "starburst-ring", name: "Starburst Ring", style: "starburst", ffmpegMode: "showfreqs", supportsLogo: true, primaryColor: "#FDE047", secondaryColor: "#FF6B1A", defaultWidthPct: 58, defaultHeightPct: 46, defaultBarCount: 48, defaultY: 0.0 },
  { id: "neon-wave", name: "Neon Wave", style: "wave", ffmpegMode: "showwaves", supportsLogo: false, primaryColor: "#22D3EE", secondaryColor: "#6366F1", defaultWidthPct: 84, defaultHeightPct: 22, defaultBarCount: 48, defaultY: 0.35 },
  { id: "dual-wave", name: "Dual Wave", style: "dual-wave", ffmpegMode: "showwaves", supportsLogo: false, primaryColor: "#EC4899", secondaryColor: "#38BDF8", defaultWidthPct: 86, defaultHeightPct: 26, defaultBarCount: 48, defaultY: 0.3 },
  { id: "audio-ribbon", name: "Audio Ribbon", style: "ribbon", ffmpegMode: "showwaves", supportsLogo: false, primaryColor: "#10B981", secondaryColor: "#34D399", defaultWidthPct: 84, defaultHeightPct: 24, defaultBarCount: 40, defaultY: 0.38 },
  { id: "glow-area", name: "Glow Area", style: "area", ffmpegMode: "showfreqs", supportsLogo: false, primaryColor: "#A855F7", secondaryColor: "#EC4899", defaultWidthPct: 82, defaultHeightPct: 24, defaultBarCount: 36, defaultY: 0.44 },
  { id: "led-dots", name: "LED Dots", style: "led-dots", ffmpegMode: "showfreqs", supportsLogo: false, primaryColor: "#22C55E", secondaryColor: "#EAB308", defaultWidthPct: 78, defaultHeightPct: 26, defaultBarCount: 24, defaultY: 0.36 },
  { id: "floor-reflect", name: "Floor Reflect", style: "reflect", ffmpegMode: "showfreqs", supportsLogo: false, primaryColor: "#38BDF8", secondaryColor: "#0EA5E9", defaultWidthPct: 80, defaultHeightPct: 30, defaultBarCount: 32, defaultY: 0.4 },
  { id: "center-peak", name: "Center Peak", style: "center-peak", ffmpegMode: "showfreqs", supportsLogo: false, primaryColor: "#FB7185", secondaryColor: "#F97316", defaultWidthPct: 78, defaultHeightPct: 28, defaultBarCount: 40, defaultY: 0.0 },
  { id: "arc-eq", name: "Arc Equalizer", style: "arc", ffmpegMode: "showfreqs", supportsLogo: false, primaryColor: "#F59E0B", secondaryColor: "#EF4444", defaultWidthPct: 74, defaultHeightPct: 32, defaultBarCount: 32, defaultY: 0.32 },
  { id: "vinyl-turntable", name: "Vinyl Turntable", style: "vinyl", ffmpegMode: "avectorscope", supportsLogo: true, primaryColor: "#E2E8F0", secondaryColor: "#FF6B1A", defaultWidthPct: 50, defaultHeightPct: 40, defaultBarCount: 36, defaultY: 0.0 },
  { id: "stereo-scope", name: "Stereo Scope", style: "scope", ffmpegMode: "avectorscope", supportsLogo: false, primaryColor: "#4ADE80", secondaryColor: "#2DD4BF", defaultWidthPct: 48, defaultHeightPct: 36, defaultBarCount: 40, defaultY: 0.0 },
];

export type ParticleShape =
  | "circle"
  | "glow"
  | "spark"
  | "streak"
  | "rect"
  | "heart"
  | "star"
  | "petal"
  | "ring";

export type ParticleMotionKind =
  | "fall"
  | "rise"
  | "drift"
  | "rain"
  | "twinkle"
  | "burst"
  | "matrix";

export interface ParticlePreset {
  id: string;
  name: string;
  shape: ParticleShape;
  motion: ParticleMotionKind;
  baseCount: number;
  colors: string[];
  baseRadiusNorm: number; // fraction of min(width, height)
}

export const PARTICLE_PRESET_CATALOG: ParticlePreset[] = [
  { id: "snowfall", name: "Snowfall", shape: "circle", motion: "fall", baseCount: 38, colors: ["#FFFFFF", "#E0F2FE"], baseRadiusNorm: 0.008 },
  { id: "golden-dust", name: "Golden Dust", shape: "glow", motion: "drift", baseCount: 28, colors: ["#FDE047", "#F59E0B"], baseRadiusNorm: 0.011 },
  { id: "fire-sparks", name: "Fire Sparks", shape: "spark", motion: "rise", baseCount: 32, colors: ["#FB923C", "#FACC15", "#EF4444"], baseRadiusNorm: 0.007 },
  { id: "cinema-rain", name: "Cinema Rain", shape: "streak", motion: "rain", baseCount: 46, colors: ["#CBD5E1", "#93C5FD"], baseRadiusNorm: 0.004 },
  { id: "confetti", name: "Confetti", shape: "rect", motion: "fall", baseCount: 34, colors: ["#FF6B1A", "#38BDF8", "#22C55E", "#F43F5E", "#FACC15"], baseRadiusNorm: 0.012 },
  { id: "float-hearts", name: "Float Hearts", shape: "heart", motion: "rise", baseCount: 18, colors: ["#FB7185", "#F43F5E", "#FDA4AF"], baseRadiusNorm: 0.016 },
  { id: "twinkle-stars", name: "Twinkle Stars", shape: "star", motion: "twinkle", baseCount: 26, colors: ["#FFFFFF", "#FEF08A"], baseRadiusNorm: 0.011 },
  { id: "fireflies", name: "Fireflies", shape: "glow", motion: "drift", baseCount: 22, colors: ["#BEF264", "#FDE047"], baseRadiusNorm: 0.012 },
  { id: "sakura-petals", name: "Sakura Petals", shape: "petal", motion: "fall", baseCount: 24, colors: ["#FBCFE8", "#F9A8D4", "#FFFFFF"], baseRadiusNorm: 0.013 },
  { id: "neon-bubbles", name: "Neon Bubbles", shape: "ring", motion: "rise", baseCount: 22, colors: ["#22D3EE", "#A855F7", "#EC4899"], baseRadiusNorm: 0.018 },
  { id: "shooting-stars", name: "Shooting Stars", shape: "streak", motion: "rain", baseCount: 18, colors: ["#FFFFFF", "#7DD3FC"], baseRadiusNorm: 0.006 },
  { id: "ember-ash", name: "Ember Ash", shape: "circle", motion: "rise", baseCount: 30, colors: ["#F97316", "#78716C"], baseRadiusNorm: 0.007 },
  { id: "mystic-mist", name: "Mystic Mist", shape: "glow", motion: "drift", baseCount: 14, colors: ["#E2E8F0", "#94A3B8"], baseRadiusNorm: 0.036 },
  { id: "neon-rings", name: "Neon Rings", shape: "ring", motion: "burst", baseCount: 16, colors: ["#2DD4BF", "#818CF8"], baseRadiusNorm: 0.02 },
  { id: "prism-shards", name: "Prism Shards", shape: "rect", motion: "drift", baseCount: 26, colors: ["#38BDF8", "#C084FC", "#F472B6"], baseRadiusNorm: 0.01 },
  { id: "white-feathers", name: "White Feathers", shape: "petal", motion: "fall", baseCount: 18, colors: ["#F8FAFC", "#E2E8F0"], baseRadiusNorm: 0.015 },
  { id: "fireworks-burst", name: "Fireworks Burst", shape: "spark", motion: "burst", baseCount: 34, colors: ["#FDE047", "#FB7185", "#38BDF8"], baseRadiusNorm: 0.009 },
  { id: "cyber-bits", name: "Cyber Bits", shape: "rect", motion: "matrix", baseCount: 34, colors: ["#22C55E", "#4ADE80", "#10B981"], baseRadiusNorm: 0.007 },
  { id: "magic-sparkles", name: "Magic Sparkles", shape: "star", motion: "drift", baseCount: 24, colors: ["#FDE047", "#FFFFFF", "#C084FC"], baseRadiusNorm: 0.012 },
  { id: "soap-bubbles", name: "Soap Bubbles", shape: "ring", motion: "drift", baseCount: 20, colors: ["#BAE6FD", "#FBCFE8", "#FFFFFF"], baseRadiusNorm: 0.019 },
];

export function getSpectrumPresetById(id?: string): SpectrumPreset | undefined {
  if (!id) return undefined;
  return SPECTRUM_PRESET_CATALOG.find((p) => p.id === id);
}

export function getParticlePresetById(id?: string): ParticlePreset | undefined {
  if (!id) return undefined;
  return PARTICLE_PRESET_CATALOG.find((p) => p.id === id);
}

export interface ComputedParticle {
  x01: number;
  y01: number;
  radiusNorm: number;
  alpha: number;
  color: string;
  rotationRad: number;
  shape: ParticleShape;
  vxNorm: number;
  vyNorm: number;
}

/**
 * Pure deterministic, seamlessly periodic particle evaluator.
 * Calling at timeSec = 0 and timeSec = loopPeriodSec produces identical positions/alphas.
 */
export function computeParticlesAtTime(
  layer: ParticleLayerItem,
  timeSec: number,
  loopPeriodSec = 2.5
): ComputedParticle[] {
  const preset = getParticlePresetById(layer.presetId) ?? PARTICLE_PRESET_CATALOG[0];
  const period = Math.max(0.5, loopPeriodSec);
  const density = clamp(layer.density ?? 1, 0.2, 2.0);
  const speed = clamp(layer.speed ?? 1, 0.3, 2.5);
  const size = clamp(layer.size ?? 1, 0.5, 2.2);
  const baseOpacity = clamp(layer.opacity ?? 0.85, 0.1, 1);

  const count = Math.max(4, Math.min(80, Math.round(preset.baseCount * density)));
  const presetHash = hashString(preset.id);
  const tau = Math.PI * 2;
  // Quantize speed multiplier to integer cycle count inside loopPeriodSec so modulo loops seamlessly
  const cycleMult = Math.max(1, Math.round(speed));
  const rawPhase = ((timeSec * cycleMult) / period) % 1;
  const loopP = rawPhase < 0 ? rawPhase + 1 : rawPhase;

  const out: ComputedParticle[] = [];
  for (let i = 0; i < count; i++) {
    const s1 = (presetHash + Math.imul(i + 1, 2654435761)) >>> 0;
    const s2 = (presetHash + Math.imul(i + 17, 1597334677)) >>> 0;
    const s3 = (presetHash + Math.imul(i + 53, 3812015801)) >>> 0;
    const s4 = (presetHash + Math.imul(i + 97, 2246822519)) >>> 0;

    const u = mulberryUnit(s1);
    const v = mulberryUnit(s2);
    const w = mulberryUnit(s3);
    const z = mulberryUnit(s4);

    const p = (loopP + w) % 1;
    const radiusNorm = preset.baseRadiusNorm * size * (0.65 + 0.7 * z);
    const color = layer.colorOverride?.trim()
      ? layer.colorOverride
      : preset.colors[i % preset.colors.length];

    let x01 = u;
    let y01 = v;
    let alpha = baseOpacity * (0.55 + 0.45 * z);
    let rotationRad = z * tau;
    let vxNorm = 0;
    let vyNorm = 0;

    switch (preset.motion) {
      case "fall":
        x01 = (u + 0.04 * Math.sin((loopP + v) * tau)) % 1;
        y01 = p;
        rotationRad = z * tau + loopP * tau;
        alpha *= Math.sin(p * Math.PI);
        vyNorm = 0.03;
        break;
      case "rise":
        x01 = (u + 0.03 * Math.sin((loopP + v) * tau * 2)) % 1;
        y01 = 1 - p;
        alpha *= Math.sin(p * Math.PI);
        vyNorm = -0.04;
        break;
      case "rain":
        x01 = (u + p * 0.14) % 1;
        y01 = p;
        vxNorm = 0.014;
        vyNorm = 0.07;
        rotationRad = Math.atan2(vyNorm, vxNorm);
        alpha *= 0.85;
        break;
      case "drift":
        x01 = (u + 0.06 * Math.sin((loopP + w) * tau)) % 1;
        y01 = (v + 0.05 * Math.cos((loopP + z) * tau)) % 1;
        alpha *= 0.65 + 0.35 * Math.sin((loopP + w) * tau);
        break;
      case "twinkle": {
        const tw = 0.5 + 0.5 * Math.sin((loopP + w) * tau * 2);
        alpha *= 0.15 + 0.85 * tw * tw;
        rotationRad = z * tau + loopP * tau * 0.5;
        break;
      }
      case "burst": {
        const angle = u * tau;
        const dist = p * 0.48;
        x01 = 0.5 + Math.cos(angle) * dist;
        y01 = 0.5 + Math.sin(angle) * dist;
        vxNorm = Math.cos(angle) * 0.03;
        vyNorm = Math.sin(angle) * 0.03;
        alpha *= 1 - p;
        break;
      }
      case "matrix":
        x01 = Math.floor(u * 20) / 20 + 0.025;
        y01 = p;
        alpha *= 0.35 + 0.65 * Math.sin(p * Math.PI);
        vyNorm = 0.05;
        break;
    }

    if (x01 < 0) x01 += 1;
    if (y01 < 0) y01 += 1;

    out.push({
      x01,
      y01,
      radiusNorm,
      alpha: clamp(alpha, 0, 1),
      color,
      rotationRad,
      shape: preset.shape,
      vxNorm,
      vyNorm,
    });
  }

  return out;
}

export function addSpectrumLayer(
  project: EditAhProject,
  item: Omit<SpectrumLayerItem, "id"> & { id?: string }
): { project: EditAhProject; layerId: string } {
  const layerId = item.id ?? makeUniqueId("spec");
  const normalized: SpectrumLayerItem = {
    ...item,
    id: layerId,
    startTicks: Math.max(0, Math.round(item.startTicks)),
    durationTicks: Math.max(24000, Math.round(item.durationTicks)),
    x: clamp(item.x, -0.9, 0.9),
    y: clamp(item.y, -0.9, 0.9),
    widthPct: clamp(item.widthPct, 20, 100),
    heightPct: clamp(item.heightPct, 10, 70),
    opacity: clamp(item.opacity, 0.1, 1),
    sensitivity: clamp(item.sensitivity, 0.4, 2.5),
    barCount: Math.round(clamp(item.barCount, 16, 64)),
  };

  return {
    layerId,
    project: {
      ...project,
      updatedAt: new Date().toISOString(),
      spectrumLayers: [...(project.spectrumLayers ?? []), normalized],
    },
  };
}

export function updateSpectrumLayer(
  project: EditAhProject,
  layerId: string,
  patch: Partial<Omit<SpectrumLayerItem, "id">>
): EditAhProject {
  const list = project.spectrumLayers ?? [];
  if (!list.some((s) => s.id === layerId)) return project;

  return {
    ...project,
    updatedAt: new Date().toISOString(),
    spectrumLayers: list.map((s) =>
      s.id !== layerId
        ? s
        : {
            ...s,
            ...patch,
            startTicks: Math.max(0, Math.round(patch.startTicks ?? s.startTicks)),
            durationTicks: Math.max(24000, Math.round(patch.durationTicks ?? s.durationTicks)),
            x: clamp(patch.x ?? s.x, -0.9, 0.9),
            y: clamp(patch.y ?? s.y, -0.9, 0.9),
            widthPct: clamp(patch.widthPct ?? s.widthPct, 20, 100),
            heightPct: clamp(patch.heightPct ?? s.heightPct, 10, 70),
            opacity: clamp(patch.opacity ?? s.opacity, 0.1, 1),
            sensitivity: clamp(patch.sensitivity ?? s.sensitivity, 0.4, 2.5),
            barCount: Math.round(clamp(patch.barCount ?? s.barCount, 16, 64)),
          }
    ),
  };
}

export function removeSpectrumLayer(project: EditAhProject, layerId: string): EditAhProject {
  const list = project.spectrumLayers ?? [];
  const next = list.filter((s) => s.id !== layerId);
  if (next.length === list.length) return project;
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    spectrumLayers: next,
  };
}

export function getActiveSpectrumLayersAtTick(
  project: EditAhProject,
  tick: number
): SpectrumLayerItem[] {
  return (project.spectrumLayers ?? []).filter(
    (s) => tick >= s.startTicks && tick < s.startTicks + s.durationTicks
  );
}

export function addParticleLayer(
  project: EditAhProject,
  item: Omit<ParticleLayerItem, "id"> & { id?: string }
): { project: EditAhProject; layerId: string } {
  const layerId = item.id ?? makeUniqueId("ptcl");
  const normalized: ParticleLayerItem = {
    ...item,
    id: layerId,
    startTicks: Math.max(0, Math.round(item.startTicks)),
    durationTicks: Math.max(24000, Math.round(item.durationTicks)),
    density: clamp(item.density, 0.2, 2.0),
    speed: clamp(item.speed, 0.3, 2.5),
    size: clamp(item.size, 0.5, 2.2),
    opacity: clamp(item.opacity, 0.1, 1),
  };

  return {
    layerId,
    project: {
      ...project,
      updatedAt: new Date().toISOString(),
      particleLayers: [...(project.particleLayers ?? []), normalized],
    },
  };
}

export function updateParticleLayer(
  project: EditAhProject,
  layerId: string,
  patch: Partial<Omit<ParticleLayerItem, "id">>
): EditAhProject {
  const list = project.particleLayers ?? [];
  if (!list.some((p) => p.id === layerId)) return project;

  return {
    ...project,
    updatedAt: new Date().toISOString(),
    particleLayers: list.map((p) =>
      p.id !== layerId
        ? p
        : {
            ...p,
            ...patch,
            startTicks: Math.max(0, Math.round(patch.startTicks ?? p.startTicks)),
            durationTicks: Math.max(24000, Math.round(patch.durationTicks ?? p.durationTicks)),
            density: clamp(patch.density ?? p.density, 0.2, 2.0),
            speed: clamp(patch.speed ?? p.speed, 0.3, 2.5),
            size: clamp(patch.size ?? p.size, 0.5, 2.2),
            opacity: clamp(patch.opacity ?? p.opacity, 0.1, 1),
          }
    ),
  };
}

export function removeParticleLayer(project: EditAhProject, layerId: string): EditAhProject {
  const list = project.particleLayers ?? [];
  const next = list.filter((p) => p.id !== layerId);
  if (next.length === list.length) return project;
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    particleLayers: next,
  };
}

export function getActiveParticleLayersAtTick(
  project: EditAhProject,
  tick: number
): ParticleLayerItem[] {
  return (project.particleLayers ?? []).filter(
    (p) => tick >= p.startTicks && tick < p.startTicks + p.durationTicks
  );
}
