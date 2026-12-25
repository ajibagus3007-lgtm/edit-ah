import {
  ClipTransform,
  EditAhProject,
  GraphicOverlayItem,
  KeyframeEasing,
  makeUniqueId,
  TransformKeyframe,
} from "./schema.js";

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function applyEasing(u: number, easing: KeyframeEasing): number {
  const t = clamp(u, 0, 1);
  if (easing === "ease-in") {
    return t * t * t;
  }
  if (easing === "ease-out") {
    return 1 - Math.pow(1 - t, 3);
  }
  if (easing === "ease-in-out") {
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  }
  return t;
}

/**
 * Evaluates a clip's effective transform (x, y, scale, rotation, opacity) at a
 * relative offset inside the clip. Returns `base` unchanged when no keyframes exist.
 */
export function evaluateTransformAtOffset(
  base: ClipTransform,
  offsetTicks: number
): { x: number; y: number; scale: number; rotation: number; opacity: number } {
  const kfs = base.keyframes;
  if (!kfs || kfs.length === 0) {
    return {
      x: base.x,
      y: base.y,
      scale: base.scale,
      rotation: base.rotation,
      opacity: base.opacity,
    };
  }

  const sorted = [...kfs].sort((a, b) => a.offsetTicks - b.offsetTicks);
  if (sorted.length === 1 || offsetTicks <= sorted[0].offsetTicks) {
    const k = sorted[0];
    return { x: k.x, y: k.y, scale: k.scale, rotation: k.rotation, opacity: k.opacity };
  }
  const last = sorted[sorted.length - 1];
  if (offsetTicks >= last.offsetTicks) {
    return {
      x: last.x,
      y: last.y,
      scale: last.scale,
      rotation: last.rotation,
      opacity: last.opacity,
    };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (offsetTicks >= a.offsetTicks && offsetTicks <= b.offsetTicks) {
      const span = Math.max(1, b.offsetTicks - a.offsetTicks);
      const u = applyEasing((offsetTicks - a.offsetTicks) / span, b.easing ?? "linear");
      return {
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u,
        scale: a.scale + (b.scale - a.scale) * u,
        rotation: a.rotation + (b.rotation - a.rotation) * u,
        opacity: a.opacity + (b.opacity - a.opacity) * u,
      };
    }
  }

  return { x: base.x, y: base.y, scale: base.scale, rotation: base.rotation, opacity: base.opacity };
}

export function upsertClipTransformKeyframe(
  project: EditAhProject,
  clipId: string,
  offsetTicks: number,
  patch: Partial<Pick<TransformKeyframe, "x" | "y" | "scale" | "rotation" | "opacity">>,
  easing: KeyframeEasing = "ease-out",
  keyframeId?: string
): EditAhProject {
  let changed = false;
  const nextTracks = project.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => {
      if (clip.id !== clipId) return clip;
      changed = true;
      const safeOffset = Math.max(0, Math.min(clip.durationTicks, Math.round(offsetTicks)));
      const existing = [...(clip.transform.keyframes ?? [])];
      const baseAtOffset = evaluateTransformAtOffset(clip.transform, safeOffset);

      const newKf: TransformKeyframe = {
        id: keyframeId ?? makeUniqueId("tkf"),
        offsetTicks: safeOffset,
        x: clamp(patch.x ?? baseAtOffset.x, -1, 1),
        y: clamp(patch.y ?? baseAtOffset.y, -1, 1),
        scale: clamp(patch.scale ?? baseAtOffset.scale, 0.25, 3.0),
        rotation: clamp(patch.rotation ?? baseAtOffset.rotation, -360, 360),
        opacity: clamp(patch.opacity ?? baseAtOffset.opacity, 0, 1),
        easing,
      };

      const matchIdx = existing.findIndex(
        (k) => (keyframeId && k.id === keyframeId) || Math.abs(k.offsetTicks - safeOffset) <= 4000
      );
      if (matchIdx >= 0) {
        newKf.id = existing[matchIdx].id;
        existing[matchIdx] = newKf;
      } else {
        existing.push(newKf);
      }

      existing.sort((a, b) => a.offsetTicks - b.offsetTicks);
      return {
        ...clip,
        transform: {
          ...clip.transform,
          keyframes: existing,
        },
      };
    }),
  }));

  if (!changed) return project;
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    tracks: nextTracks,
  };
}

export function removeClipTransformKeyframe(
  project: EditAhProject,
  clipId: string,
  keyframeId: string
): EditAhProject {
  let changed = false;
  const nextTracks = project.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => {
      if (clip.id !== clipId) return clip;
      const list = clip.transform.keyframes ?? [];
      const filtered = list.filter((k) => k.id !== keyframeId);
      if (filtered.length === list.length) return clip;
      changed = true;
      return {
        ...clip,
        transform: {
          ...clip.transform,
          keyframes: filtered,
        },
      };
    }),
  }));

  if (!changed) return project;
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    tracks: nextTracks,
  };
}

export function pasteClipTransformKeyframes(
  project: EditAhProject,
  clipId: string,
  sourceKeyframes: TransformKeyframe[],
  mode: "from-start" | "at-playhead",
  playheadOffsetTicks = 0
): EditAhProject {
  if (!sourceKeyframes || sourceKeyframes.length === 0) return project;
  const sortedSrc = [...sourceKeyframes].sort((a, b) => a.offsetTicks - b.offsetTicks);
  const firstSrcOffset = sortedSrc[0].offsetTicks;

  let changed = false;
  const nextTracks = project.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => {
      if (clip.id !== clipId) return clip;
      changed = true;
      const baseOffset =
        mode === "at-playhead"
          ? Math.max(0, Math.min(clip.durationTicks, Math.round(playheadOffsetTicks)))
          : 0;

      const existing = [...(clip.transform.keyframes ?? [])];
      for (const kf of sortedSrc) {
        const shiftedOffset = Math.max(
          0,
          Math.min(clip.durationTicks, Math.round(baseOffset + (kf.offsetTicks - firstSrcOffset)))
        );
        const pasted: TransformKeyframe = {
          id: makeUniqueId("tkf"),
          offsetTicks: shiftedOffset,
          x: clamp(kf.x, -1, 1),
          y: clamp(kf.y, -1, 1),
          scale: clamp(kf.scale, 0.25, 3.0),
          rotation: clamp(kf.rotation, -360, 360),
          opacity: clamp(kf.opacity, 0, 1),
          easing: kf.easing,
        };
        const nearIdx = existing.findIndex(
          (item) => Math.abs(item.offsetTicks - shiftedOffset) <= 4000
        );
        if (nearIdx >= 0) {
          pasted.id = existing[nearIdx].id;
          existing[nearIdx] = pasted;
        } else {
          existing.push(pasted);
        }
      }
      existing.sort((a, b) => a.offsetTicks - b.offsetTicks);
      return {
        ...clip,
        transform: {
          ...clip.transform,
          keyframes: existing,
        },
      };
    }),
  }));

  if (!changed) return project;
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    tracks: nextTracks,
  };
}

export function addGraphicOverlay(
  project: EditAhProject,
  item: Omit<GraphicOverlayItem, "id"> & { id?: string }
): { project: EditAhProject; overlayId: string } {
  const overlayId = item.id ?? makeUniqueId("ovl");
  const normalized: GraphicOverlayItem = {
    ...item,
    id: overlayId,
    startTicks: Math.max(0, Math.round(item.startTicks)),
    durationTicks: Math.max(24000, Math.round(item.durationTicks)),
    x: clamp(item.x, -0.9, 0.9),
    y: clamp(item.y, -0.9, 0.9),
    widthPct: clamp(item.widthPct, 10, 95),
    fontSizePx: Math.round(clamp(item.fontSizePx, 16, 120)),
    opacity: clamp(item.opacity, 0.05, 1),
    ...(item.rotationDeg !== undefined ? { rotationDeg: clamp(item.rotationDeg, -180, 180) } : {}),
    ...(item.animDurationSec !== undefined
      ? { animDurationSec: clamp(item.animDurationSec, 0.15, 1.5) }
      : {}),
    ...(item.shadowBlur !== undefined ? { shadowBlur: clamp(item.shadowBlur, 0, 24) } : {}),
    ...(item.outlineWidth !== undefined ? { outlineWidth: clamp(item.outlineWidth, 0, 8) } : {}),
    ...(item.gradientColors
      ? { gradientColors: [item.gradientColors[0], item.gradientColors[1]] as [string, string] }
      : {}),
  };

  return {
    overlayId,
    project: {
      ...project,
      updatedAt: new Date().toISOString(),
      overlays: [...(project.overlays ?? []), normalized],
    },
  };
}

export function updateGraphicOverlay(
  project: EditAhProject,
  overlayId: string,
  patch: Partial<Omit<GraphicOverlayItem, "id">>
): EditAhProject {
  const list = project.overlays ?? [];
  if (!list.some((o) => o.id === overlayId)) return project;

  return {
    ...project,
    updatedAt: new Date().toISOString(),
    overlays: list.map((o) => {
      if (o.id !== overlayId) return o;
      return {
        ...o,
        ...patch,
        startTicks: Math.max(0, Math.round(patch.startTicks ?? o.startTicks)),
        durationTicks: Math.max(24000, Math.round(patch.durationTicks ?? o.durationTicks)),
        x: clamp(patch.x ?? o.x, -0.9, 0.9),
        y: clamp(patch.y ?? o.y, -0.9, 0.9),
        widthPct: clamp(patch.widthPct ?? o.widthPct, 10, 95),
        fontSizePx: Math.round(clamp(patch.fontSizePx ?? o.fontSizePx, 16, 120)),
        opacity: clamp(patch.opacity ?? o.opacity, 0.05, 1),
        ...(patch.rotationDeg !== undefined || o.rotationDeg !== undefined
          ? { rotationDeg: clamp(patch.rotationDeg ?? o.rotationDeg ?? 0, -180, 180) }
          : {}),
        ...(patch.animDurationSec !== undefined || o.animDurationSec !== undefined
          ? { animDurationSec: clamp(patch.animDurationSec ?? o.animDurationSec ?? 0.45, 0.15, 1.5) }
          : {}),
        ...(patch.shadowBlur !== undefined || o.shadowBlur !== undefined
          ? { shadowBlur: clamp(patch.shadowBlur ?? o.shadowBlur ?? 0, 0, 24) }
          : {}),
        ...(patch.outlineWidth !== undefined || o.outlineWidth !== undefined
          ? { outlineWidth: clamp(patch.outlineWidth ?? o.outlineWidth ?? 0, 0, 8) }
          : {}),
        ...(patch.gradientColors
          ? { gradientColors: [patch.gradientColors[0], patch.gradientColors[1]] as [string, string] }
          : o.gradientColors && !("gradientColors" in patch)
            ? { gradientColors: [o.gradientColors[0], o.gradientColors[1]] as [string, string] }
            : {}),
      };
    }),
  };
}

export function removeGraphicOverlay(
  project: EditAhProject,
  overlayId: string
): EditAhProject {
  const list = project.overlays ?? [];
  const filtered = list.filter((o) => o.id !== overlayId);
  if (filtered.length === list.length) return project;
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    overlays: filtered,
  };
}

export function getActiveOverlaysAtTick(
  project: EditAhProject,
  tick: number
): GraphicOverlayItem[] {
  return (project.overlays ?? []).filter(
    (o) => tick >= o.startTicks && tick < o.startTicks + o.durationTicks
  );
}
