import {
  AudioKeyframe,
  AudioRackConfig,
  AutoDuckingConfig,
  cloneAudioRack,
  cloneTranscript,
  createDefaultAudioRack,
  DEFAULT_AUDIO_CLIP_SETTINGS,
  DEFAULT_CLIP_TRANSFORM,
  EditAhProject,
  ESSENTIAL_SOUND_PRESETS,
  EssentialSoundPresetId,
  makeUniqueId,
  MediaAsset,
  TimelineClip,
  Track,
} from "./schema.js";
import { MIN_CLIP_DURATION_TICKS, secondsToTicks, ticksToSeconds } from "./timebase.js";

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function clampAudioRack(rack: AudioRackConfig): AudioRackConfig {
  return {
    eq: {
      enabled: Boolean(rack.eq.enabled),
      bands: rack.eq.bands.map((b) => ({
        ...b,
        freqHz: clamp(Math.round(b.freqHz), 20, 20000),
        gainDb: Number(clamp(b.gainDb, -18, 18).toFixed(2)),
        q: Number(clamp(b.q, 0.2, 10).toFixed(2)),
      })),
    },
    denoise: {
      enabled: Boolean(rack.denoise.enabled),
      reductionDb: Number(clamp(rack.denoise.reductionDb, 0, 30).toFixed(1)),
      noiseFloorDb: Number(clamp(rack.denoise.noiseFloorDb, -60, -20).toFixed(1)),
      gateEnabled: Boolean(rack.denoise.gateEnabled),
      gateThresholdDb: Number(clamp(rack.denoise.gateThresholdDb, -60, -10).toFixed(1)),
    },
    deEsser: {
      enabled: Boolean(rack.deEsser.enabled),
      intensity: Number(clamp(rack.deEsser.intensity, 0, 1).toFixed(2)),
      maxReduction: Number(clamp(rack.deEsser.maxReduction, 0, 1).toFixed(2)),
      frequencyNorm: Number(clamp(rack.deEsser.frequencyNorm, 0, 1).toFixed(2)),
      listenSibilance: Boolean(rack.deEsser.listenSibilance),
    },
    compressor: {
      enabled: Boolean(rack.compressor.enabled),
      thresholdDb: Number(clamp(rack.compressor.thresholdDb, -40, 0).toFixed(1)),
      ratio: Number(clamp(rack.compressor.ratio, 1, 20).toFixed(2)),
      attackMs: Number(clamp(rack.compressor.attackMs, 1, 100).toFixed(1)),
      releaseMs: Number(clamp(rack.compressor.releaseMs, 20, 1000).toFixed(1)),
      kneeDb: Number(clamp(rack.compressor.kneeDb, 0, 12).toFixed(1)),
      makeupDb: Number(clamp(rack.compressor.makeupDb, 0, 18).toFixed(1)),
    },
    activePresetId: rack.activePresetId,
  };
}

function cloneProject(project: EditAhProject): EditAhProject {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    settings: {
      ...project.settings,
      autoDucking: { ...project.settings.autoDucking },
      ...(project.settings.beatTicks ? { beatTicks: [...project.settings.beatTicks] } : {}),
    },
    assets: { ...project.assets },
    transcripts: Object.fromEntries(
      Object.entries(project.transcripts ?? {}).map(([k, v]) => [k, cloneTranscript(v)])
    ),
    roughCut: {
      ...project.roughCut,
      customGlossary: [...(project.roughCut?.customGlossary ?? [])],
      ignoredFillers: [...(project.roughCut?.ignoredFillers ?? [])],
    },
    captions: { ...project.captions },
    overlays: (project.overlays ?? []).map((o) => ({
      ...o,
      ...(o.gradientColors
        ? { gradientColors: [o.gradientColors[0], o.gradientColors[1]] as [string, string] }
        : {}),
    })),
    spectrumLayers: (project.spectrumLayers ?? []).map((s) => ({ ...s })),
    particleLayers: (project.particleLayers ?? []).map((p) => ({ ...p })),
    customFonts: (project.customFonts ?? []).map((f) => ({ ...f })),
    customLuts: (project.customLuts ?? []).map((l) => ({ ...l })),
    tracks: project.tracks.map((t) => ({
      ...t,
      ...(t.audioRack ? { audioRack: cloneAudioRack(t.audioRack) } : {}),
      clips: t.clips.map((c) => ({
        ...c,
        transform: {
          ...c.transform,
          ...(c.transform.keyframes
            ? { keyframes: c.transform.keyframes.map((k) => ({ ...k })) }
            : {}),
        },
        audio: {
          ...c.audio,
          keyframes: c.audio.keyframes ? c.audio.keyframes.map((k) => ({ ...k })) : [],
        },
        ...(c.transitionIn ? { transitionIn: { ...c.transitionIn } } : {}),
        ...(c.videoFx ? { videoFx: { ...c.videoFx } } : {}),
        ...(c.colorGrade
          ? {
              colorGrade: {
                ...c.colorGrade,
                ...(c.colorGrade.curves
                  ? {
                      curves: {
                        master: c.colorGrade.curves.master.map((p) => ({ ...p })),
                        r: c.colorGrade.curves.r.map((p) => ({ ...p })),
                        g: c.colorGrade.curves.g.map((p) => ({ ...p })),
                        b: c.colorGrade.curves.b.map((p) => ({ ...p })),
                      },
                    }
                  : {}),
                ...(c.colorGrade.selectiveColor
                  ? {
                      selectiveColor: Object.fromEntries(
                        Object.entries(c.colorGrade.selectiveColor).map(([k, v]) => [
                          k,
                          v ? { ...v } : v,
                        ])
                      ),
                    }
                  : {}),
              },
            }
          : {}),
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

function compactTrackClips(track: Track): void {
  track.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
  let cursor = 0;
  for (const clip of track.clips) {
    clip.timelineStartTicks = cursor;
    cursor += clip.durationTicks;
  }
}

function findClipLocation(
  project: EditAhProject,
  clipId: string
): { track: Track; clip: TimelineClip; index: number } | null {
  for (const track of project.tracks) {
    const index = track.clips.findIndex((c) => c.id === clipId);
    if (index !== -1) {
      return { track, clip: track.clips[index], index };
    }
  }
  return null;
}

function findLinkedSiblings(
  project: EditAhProject,
  clip: TimelineClip
): Array<{ track: Track; clip: TimelineClip; index: number }> {
  if (!clip.linkGroupId) return [];
  const results: Array<{ track: Track; clip: TimelineClip; index: number }> = [];
  for (const track of project.tracks) {
    track.clips.forEach((c, index) => {
      if (c.id !== clip.id && c.linkGroupId === clip.linkGroupId) {
        results.push({ track, clip: c, index });
      }
    });
  }
  return results;
}

export function getTrackEndTicks(track: Track): number {
  let maxEnd = 0;
  for (const c of track.clips) {
    const end = c.timelineStartTicks + c.durationTicks;
    if (end > maxEnd) maxEnd = end;
  }
  return maxEnd;
}

export function computeTimelineDurationTicks(project: EditAhProject): number {
  let maxEnd = 0;
  for (const t of project.tracks) {
    const end = getTrackEndTicks(t);
    if (end > maxEnd) maxEnd = end;
  }
  return maxEnd;
}

export function addAssetToProject(
  project: EditAhProject,
  asset: MediaAsset
): EditAhProject {
  const next = cloneProject(project);
  next.assets[asset.id] = { ...asset };
  return next;
}

export function removeAssetFromProject(
  project: EditAhProject,
  assetId: string
): { project: EditAhProject; removedClipCount: number } {
  const hasAsset = Boolean(project.assets[assetId]);
  const hasTranscript = Boolean(project.transcripts?.[assetId]);
  const hasRefs = project.tracks.some((t) => t.clips.some((c) => c.assetId === assetId));
  if (!hasAsset && !hasTranscript && !hasRefs) {
    return { project, removedClipCount: 0 };
  }

  const next = cloneProject(project);
  let removedClipCount = 0;
  let mainTrackAffected = false;

  for (const track of next.tracks) {
    const before = track.clips.length;
    track.clips = track.clips.filter((c) => c.assetId !== assetId);
    const removedHere = before - track.clips.length;
    if (removedHere > 0) {
      removedClipCount += removedHere;
      if (track.role === "main") mainTrackAffected = true;
    }
  }

  // Clear orphaned linkGroupId values that now only belong to a single clip
  if (removedClipCount > 0) {
    const linkCounts = new Map<string, number>();
    for (const track of next.tracks) {
      for (const clip of track.clips) {
        if (clip.linkGroupId) {
          linkCounts.set(clip.linkGroupId, (linkCounts.get(clip.linkGroupId) ?? 0) + 1);
        }
      }
    }
    for (const track of next.tracks) {
      for (const clip of track.clips) {
        if (clip.linkGroupId && (linkCounts.get(clip.linkGroupId) ?? 0) <= 1) {
          clip.linkGroupId = undefined;
        }
      }
    }
  }

  if (mainTrackAffected && next.settings.magneticMainTrack) {
    const mainTrack = next.tracks.find((t) => t.role === "main");
    if (mainTrack) compactTrackClips(mainTrack);
  }

  delete next.assets[assetId];
  if (next.transcripts?.[assetId]) {
    delete next.transcripts[assetId];
  }

  return { project: next, removedClipCount };
}

export function addAssetToTimeline(
  project: EditAhProject,
  asset: MediaAsset,
  options?: { trackId?: string; startTicks?: number }
): { project: EditAhProject; createdClipIds: string[] } {
  const next = cloneProject(project);
  next.assets[asset.id] = { ...asset };

  const createdClipIds: string[] = [];
  const safeDur =
    asset.kind === "image"
      ? secondsToTicks(4)
      : Math.max(MIN_CLIP_DURATION_TICKS, Math.round(asset.durationTicks));

  if (asset.kind === "audio") {
    const targetTrack =
      next.tracks.find((t) => t.id === options?.trackId && t.kind === "audio") ??
      next.tracks.find((t) => t.role === "music") ??
      next.tracks.find((t) => t.kind === "audio");
    if (!targetTrack) return { project: next, createdClipIds };

    const startTicks = options?.startTicks ?? getTrackEndTicks(targetTrack);
    const clipId = makeUniqueId("clip-a");
    targetTrack.clips.push({
      id: clipId,
      assetId: asset.id,
      label: asset.name,
      kind: "audio",
      timelineStartTicks: Math.max(0, Math.round(startTicks)),
      durationTicks: safeDur,
      sourceInTicks: 0,
      sourceOutTicks: safeDur,
      speed: 1,
      preservePitch: true,
      transform: { ...DEFAULT_CLIP_TRANSFORM },
      audio: { ...DEFAULT_AUDIO_CLIP_SETTINGS },
    });
    targetTrack.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
    createdClipIds.push(clipId);
    return { project: next, createdClipIds };
  }

  if (asset.kind === "image") {
    const targetTrack =
      next.tracks.find((t) => t.id === options?.trackId && t.kind === "video") ??
      next.tracks.find((t) => t.role === "overlay") ??
      next.tracks.find((t) => t.role === "main");
    if (!targetTrack) return { project: next, createdClipIds };

    const startTicks = options?.startTicks ?? getTrackEndTicks(targetTrack);
    const clipId = makeUniqueId("clip-img");
    targetTrack.clips.push({
      id: clipId,
      assetId: asset.id,
      label: asset.name,
      kind: "image",
      timelineStartTicks: Math.max(0, Math.round(startTicks)),
      durationTicks: safeDur,
      sourceInTicks: 0,
      sourceOutTicks: safeDur,
      speed: 1,
      preservePitch: true,
      transform: { ...DEFAULT_CLIP_TRANSFORM },
      audio: { ...DEFAULT_AUDIO_CLIP_SETTINGS, muted: true },
    });
    targetTrack.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
    createdClipIds.push(clipId);
    return { project: next, createdClipIds };
  }

  // Video asset -> V1 Main + linked A1 Dialogue when asset has audio
  const mainVideoTrack =
    next.tracks.find((t) => t.id === options?.trackId && t.kind === "video") ??
    next.tracks.find((t) => t.role === "main") ??
    next.tracks.find((t) => t.kind === "video");
  if (!mainVideoTrack) return { project: next, createdClipIds };

  const startTicks = options?.startTicks ?? getTrackEndTicks(mainVideoTrack);
  const linkGroupId = asset.hasAudio ? makeUniqueId("link") : undefined;
  const videoClipId = makeUniqueId("clip-v");

  mainVideoTrack.clips.push({
    id: videoClipId,
    assetId: asset.id,
    label: asset.name,
    kind: "video",
    linkGroupId,
    timelineStartTicks: Math.max(0, Math.round(startTicks)),
    durationTicks: safeDur,
    sourceInTicks: 0,
    sourceOutTicks: safeDur,
    speed: 1,
    preservePitch: true,
    transform: { ...DEFAULT_CLIP_TRANSFORM },
    audio: { ...DEFAULT_AUDIO_CLIP_SETTINGS },
  });
  mainVideoTrack.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
  createdClipIds.push(videoClipId);

  if (asset.hasAudio && linkGroupId) {
    const dialogueTrack =
      next.tracks.find((t) => t.role === "dialogue") ??
      next.tracks.find((t) => t.kind === "audio");
    if (dialogueTrack) {
      const audioClipId = makeUniqueId("clip-a");
      dialogueTrack.clips.push({
        id: audioClipId,
        assetId: asset.id,
        label: asset.name,
        kind: "audio",
        linkGroupId,
        timelineStartTicks: Math.max(0, Math.round(startTicks)),
        durationTicks: safeDur,
        sourceInTicks: 0,
        sourceOutTicks: safeDur,
        speed: 1,
        preservePitch: true,
        transform: { ...DEFAULT_CLIP_TRANSFORM },
        audio: { ...DEFAULT_AUDIO_CLIP_SETTINGS },
      });
      dialogueTrack.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
      createdClipIds.push(audioClipId);
    }
  }

  return { project: next, createdClipIds };
}

function splitSingleClip(
  track: Track,
  clip: TimelineClip,
  playheadTicks: number,
  newLinkGroupId?: string
): { left: TimelineClip; right: TimelineClip } | null {
  const start = clip.timelineStartTicks;
  const end = start + clip.durationTicks;
  if (
    playheadTicks <= start + MIN_CLIP_DURATION_TICKS ||
    playheadTicks >= end - MIN_CLIP_DURATION_TICKS
  ) {
    return null;
  }

  const leftDur = Math.round(playheadTicks - start);
  const rightDur = clip.durationTicks - leftDur;
  const sourceSplitTicks = clip.sourceInTicks + Math.round(leftDur * clip.speed);
  const existingKfs = clip.audio.keyframes ?? [];
  const leftKfs = existingKfs
    .filter((k) => k.offsetTicks <= leftDur)
    .map((k) => ({ ...k }));
  const rightKfs = existingKfs
    .filter((k) => k.offsetTicks >= leftDur && k.offsetTicks <= clip.durationTicks)
    .map((k) => ({ ...k, id: makeUniqueId("akf"), offsetTicks: k.offsetTicks - leftDur }));

  const rightClip: TimelineClip = {
    ...clip,
    id: makeUniqueId(clip.kind === "audio" ? "clip-a" : "clip-v"),
    linkGroupId: newLinkGroupId,
    timelineStartTicks: start + leftDur,
    durationTicks: rightDur,
    sourceInTicks: sourceSplitTicks,
    sourceOutTicks: clip.sourceOutTicks,
    transform: { ...clip.transform },
    audio: { ...clip.audio, keyframes: rightKfs },
  };

  clip.durationTicks = leftDur;
  clip.sourceOutTicks = sourceSplitTicks;
  clip.audio = { ...clip.audio, keyframes: leftKfs };

  const idx = track.clips.findIndex((c) => c.id === clip.id);
  track.clips.splice(idx + 1, 0, rightClip);
  return { left: clip, right: rightClip };
}

export function splitClipAtTick(
  project: EditAhProject,
  clipId: string,
  playheadTicks: number
): { project: EditAhProject; rightClipId: string | null } {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked) return { project, rightClipId: null };

  const siblings = findLinkedSiblings(next, loc.clip);
  const rightLinkGroup =
    loc.clip.linkGroupId && siblings.length > 0 ? makeUniqueId("link") : undefined;

  const primarySplit = splitSingleClip(
    loc.track,
    loc.clip,
    playheadTicks,
    rightLinkGroup
  );
  if (!primarySplit) return { project, rightClipId: null };

  for (const sib of siblings) {
    if (sib.track.locked) continue;
    splitSingleClip(sib.track, sib.clip, playheadTicks, rightLinkGroup);
  }

  return { project: next, rightClipId: primarySplit.right.id };
}

function applyEdgeTrimToClip(
  clip: TimelineClip,
  asset: MediaAsset | undefined,
  edge: "start" | "end",
  targetTick: number
): boolean {
  const maxSource = asset && asset.kind !== "image" ? asset.durationTicks : Number.MAX_SAFE_INTEGER;
  const start = clip.timelineStartTicks;
  const end = start + clip.durationTicks;

  if (edge === "start") {
    const minTimelineStart = Math.max(
      0,
      start - Math.floor(clip.sourceInTicks / clip.speed)
    );
    const maxTimelineStart = end - MIN_CLIP_DURATION_TICKS;
    const clampedStart = Math.min(maxTimelineStart, Math.max(minTimelineStart, Math.round(targetTick)));
    const deltaTimeline = clampedStart - start;
    if (deltaTimeline === 0) return false;

    clip.timelineStartTicks = clampedStart;
    clip.durationTicks -= deltaTimeline;
    clip.sourceInTicks = Math.max(0, clip.sourceInTicks + Math.round(deltaTimeline * clip.speed));
    return true;
  }

  const maxSourceExtra = Math.max(0, maxSource - clip.sourceOutTicks);
  const maxTimelineEnd =
    asset && asset.kind !== "image"
      ? end + Math.floor(maxSourceExtra / clip.speed)
      : end + secondsToTicks(30);
  const minTimelineEnd = start + MIN_CLIP_DURATION_TICKS;
  const clampedEnd = Math.max(minTimelineEnd, Math.min(maxTimelineEnd, Math.round(targetTick)));
  const deltaTimeline = clampedEnd - end;
  if (deltaTimeline === 0) return false;

  clip.durationTicks += deltaTimeline;
  clip.sourceOutTicks = Math.min(
    maxSource,
    clip.sourceOutTicks + Math.round(deltaTimeline * clip.speed)
  );
  return true;
}

export function trimClipEdge(
  project: EditAhProject,
  clipId: string,
  edge: "start" | "end",
  targetTick: number,
  options?: { independentAudio?: boolean }
): EditAhProject {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked) return project;

  const asset = next.assets[loc.clip.assetId];
  const changed = applyEdgeTrimToClip(loc.clip, asset, edge, targetTick);
  if (!changed) return project;

  if (!options?.independentAudio) {
    for (const sib of findLinkedSiblings(next, loc.clip)) {
      if (sib.track.locked) continue;
      applyEdgeTrimToClip(sib.clip, next.assets[sib.clip.assetId], edge, targetTick);
    }
  }

  return next;
}

/**
 * Premiere-style Q (left) and W (right) ripple trim to playhead.
 */
export function rippleTrimToPlayhead(
  project: EditAhProject,
  clipId: string,
  side: "left" | "right",
  playheadTicks: number
): EditAhProject {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked) return project;

  const start = loc.clip.timelineStartTicks;
  const end = start + loc.clip.durationTicks;
  if (
    playheadTicks <= start + MIN_CLIP_DURATION_TICKS ||
    playheadTicks >= end - MIN_CLIP_DURATION_TICKS
  ) {
    return project;
  }

  const siblings = findLinkedSiblings(next, loc.clip);

  if (side === "left") {
    const shift = Math.round(playheadTicks - start);
    const affectedTracks = new Set<Track>([loc.track]);

    applyEdgeTrimToClip(loc.clip, next.assets[loc.clip.assetId], "start", playheadTicks);
    loc.clip.timelineStartTicks = start;

    for (const sib of siblings) {
      if (sib.track.locked) continue;
      applyEdgeTrimToClip(sib.clip, next.assets[sib.clip.assetId], "start", playheadTicks);
      sib.clip.timelineStartTicks = Math.max(0, sib.clip.timelineStartTicks - shift);
      affectedTracks.add(sib.track);
    }

    for (const track of affectedTracks) {
      for (const c of track.clips) {
        if (c.timelineStartTicks >= end - 1 && c.id !== loc.clip.id) {
          c.timelineStartTicks = Math.max(0, c.timelineStartTicks - shift);
        }
      }
      track.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
    }
    return next;
  }

  const shift = Math.round(end - playheadTicks);
  const affectedTracks = new Set<Track>([loc.track]);
  applyEdgeTrimToClip(loc.clip, next.assets[loc.clip.assetId], "end", playheadTicks);

  for (const sib of siblings) {
    if (sib.track.locked) continue;
    applyEdgeTrimToClip(sib.clip, next.assets[sib.clip.assetId], "end", playheadTicks);
    affectedTracks.add(sib.track);
  }

  for (const track of affectedTracks) {
    for (const c of track.clips) {
      if (c.timelineStartTicks >= end - 1 && c.id !== loc.clip.id) {
        c.timelineStartTicks = Math.max(0, c.timelineStartTicks - shift);
      }
    }
    track.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
  }

  return next;
}

export function moveClip(
  project: EditAhProject,
  clipId: string,
  nextStartTicks: number
): EditAhProject {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked) return project;

  const clampedStart = Math.max(0, Math.round(nextStartTicks));
  const delta = clampedStart - loc.clip.timelineStartTicks;
  if (delta === 0) return project;

  loc.clip.timelineStartTicks = clampedStart;
  for (const sib of findLinkedSiblings(next, loc.clip)) {
    if (sib.track.locked) continue;
    sib.clip.timelineStartTicks = Math.max(0, sib.clip.timelineStartTicks + delta);
    sib.track.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
  }
  loc.track.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
  return next;
}

export function deleteClip(
  project: EditAhProject,
  clipId: string,
  options?: { ripple?: boolean }
): EditAhProject {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked) return project;

  const shouldRipple = options?.ripple ?? (loc.track.role === "main" && next.settings.magneticMainTrack);
  const deletedStart = loc.clip.timelineStartTicks;
  const deletedDur = loc.clip.durationTicks;
  const siblings = findLinkedSiblings(next, loc.clip);

  const affectedTracks = new Set<Track>([loc.track]);
  loc.track.clips.splice(loc.index, 1);

  for (const sib of siblings) {
    if (sib.track.locked) continue;
    const sibIdx = sib.track.clips.findIndex((c) => c.id === sib.clip.id);
    if (sibIdx !== -1) {
      sib.track.clips.splice(sibIdx, 1);
      affectedTracks.add(sib.track);
    }
  }

  if (shouldRipple) {
    for (const track of affectedTracks) {
      if (track.role === "main" && next.settings.magneticMainTrack) {
        compactTrackClips(track);
      } else {
        for (const c of track.clips) {
          if (c.timelineStartTicks > deletedStart) {
            c.timelineStartTicks = Math.max(0, c.timelineStartTicks - deletedDur);
          }
        }
      }
    }
  }

  return next;
}

export function toggleClipLink(
  project: EditAhProject,
  clipId: string
): { project: EditAhProject; linked: boolean } {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc) return { project, linked: false };

  if (loc.clip.linkGroupId) {
    const groupId = loc.clip.linkGroupId;
    for (const track of next.tracks) {
      for (const c of track.clips) {
        if (c.linkGroupId === groupId) {
          c.linkGroupId = undefined;
        }
      }
    }
    return { project: next, linked: false };
  }

  // Attempt to re-link with overlapping opposite-kind clip from same asset
  for (const track of next.tracks) {
    if (track.kind === loc.track.kind) continue;
    const candidate = track.clips.find(
      (c) =>
        !c.linkGroupId &&
        c.assetId === loc.clip.assetId &&
        Math.abs(c.timelineStartTicks - loc.clip.timelineStartTicks) < secondsToTicks(1.5)
    );
    if (candidate) {
      const linkGroupId = makeUniqueId("link");
      loc.clip.linkGroupId = linkGroupId;
      candidate.linkGroupId = linkGroupId;
      return { project: next, linked: true };
    }
  }

  return { project, linked: false };
}

export function updateClipProperties(
  project: EditAhProject,
  clipId: string,
  patch: {
    label?: string;
    speed?: number;
    preservePitch?: boolean;
    transform?: Partial<TimelineClip["transform"]>;
    audio?: Partial<TimelineClip["audio"]>;
  }
): EditAhProject {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked) return project;

  const { clip } = loc;
  if (patch.label !== undefined) clip.label = patch.label;
  if (patch.preservePitch !== undefined) clip.preservePitch = patch.preservePitch;
  if (patch.transform) {
    const rawFit = patch.transform.fitMode ?? clip.transform.fitMode ?? "contain";
    const safeFit =
      rawFit === "cover" || rawFit === "blur-bg" || rawFit === "contain"
        ? rawFit
        : "contain";
    clip.transform = {
      ...clip.transform,
      ...patch.transform,
      x: clamp(patch.transform.x ?? clip.transform.x, -1, 1),
      y: clamp(patch.transform.y ?? clip.transform.y, -1, 1),
      scale: Math.min(3, Math.max(0.25, patch.transform.scale ?? clip.transform.scale)),
      rotation: clamp(patch.transform.rotation ?? clip.transform.rotation, -360, 360),
      opacity: Math.min(1, Math.max(0, patch.transform.opacity ?? clip.transform.opacity)),
      fitMode: safeFit,
      flipH: Boolean(patch.transform.flipH ?? clip.transform.flipH ?? false),
      flipV: Boolean(patch.transform.flipV ?? clip.transform.flipV ?? false),
    };
  }
  if (patch.audio) {
    clip.audio = {
      ...clip.audio,
      ...patch.audio,
      gainDb: Math.min(12, Math.max(-60, patch.audio.gainDb ?? clip.audio.gainDb)),
      fadeInMs: Math.min(5000, Math.max(0, patch.audio.fadeInMs ?? clip.audio.fadeInMs)),
      fadeOutMs: Math.min(5000, Math.max(0, patch.audio.fadeOutMs ?? clip.audio.fadeOutMs)),
    };
  }
  if (patch.speed !== undefined && Number.isFinite(patch.speed)) {
    const clampedSpeed = Math.min(4.0, Math.max(0.25, Number(patch.speed.toFixed(2))));
    const sourceSpan = Math.max(MIN_CLIP_DURATION_TICKS, clip.sourceOutTicks - clip.sourceInTicks);
    clip.speed = clampedSpeed;
    clip.durationTicks = Math.max(
      MIN_CLIP_DURATION_TICKS,
      Math.round(sourceSpan / clampedSpeed)
    );

    for (const sib of findLinkedSiblings(next, clip)) {
      if (sib.track.locked) continue;
      const sibSpan = Math.max(
        MIN_CLIP_DURATION_TICKS,
        sib.clip.sourceOutTicks - sib.clip.sourceInTicks
      );
      sib.clip.speed = clampedSpeed;
      sib.clip.durationTicks = Math.max(
        MIN_CLIP_DURATION_TICKS,
        Math.round(sibSpan / clampedSpeed)
      );
    }

    if (loc.track.role === "main" && next.settings.magneticMainTrack) {
      compactTrackClips(loc.track);
    }
  }

  return next;
}

export function updateTrackProperties(
  project: EditAhProject,
  trackId: string,
  patch: Partial<Pick<Track, "muted" | "solo" | "locked" | "volumeDb" | "pan">>
): EditAhProject {
  const next = cloneProject(project);
  const track = next.tracks.find((t) => t.id === trackId);
  if (!track) return project;

  if (patch.muted !== undefined) track.muted = patch.muted;
  if (patch.solo !== undefined) track.solo = patch.solo;
  if (patch.locked !== undefined) track.locked = patch.locked;
  if (patch.volumeDb !== undefined && Number.isFinite(patch.volumeDb)) {
    track.volumeDb = Math.min(12, Math.max(-60, patch.volumeDb));
  }
  if (patch.pan !== undefined && Number.isFinite(patch.pan)) {
    track.pan = Math.min(1, Math.max(-1, patch.pan));
  }
  return next;
}

export interface ActiveClipFrame {
  track: Track;
  clip: TimelineClip;
  sourceTimeSec: number;
}

export function getActiveClipsAtTick(
  project: EditAhProject,
  tick: number
): ActiveClipFrame[] {
  const results: ActiveClipFrame[] = [];
  const safeTick = Math.max(0, Math.round(tick));
  const anySolo = project.tracks.some((t) => t.kind === "audio" && t.solo);

  for (const track of project.tracks) {
    if (track.muted) continue;
    if (track.kind === "audio" && anySolo && !track.solo) continue;

    for (const clip of track.clips) {
      if (
        safeTick >= clip.timelineStartTicks &&
        safeTick < clip.timelineStartTicks + clip.durationTicks
      ) {
        const offsetTicks = safeTick - clip.timelineStartTicks;
        const sourceTick = clip.sourceInTicks + offsetTicks * clip.speed;
        results.push({
          track,
          clip,
          sourceTimeSec: ticksToSeconds(sourceTick),
        });
      }
    }
  }
  return results;
}

export function isTrackAudible(project: EditAhProject, track: Track): boolean {
  if (track.muted) return false;
  const anySolo = project.tracks.some((t) => t.kind === "audio" && t.solo);
  if (anySolo && !track.solo) return false;
  return true;
}

export function dbToLinear(db: number): number {
  if (!Number.isFinite(db) || db <= -59.5) return 0;
  return Math.pow(10, db / 20);
}

export function updateTrackAudioRack(
  project: EditAhProject,
  trackId: string,
  updater: (rack: AudioRackConfig) => AudioRackConfig,
  options?: { preservePresetId?: boolean }
): EditAhProject {
  const next = cloneProject(project);
  const track = next.tracks.find((t) => t.id === trackId && t.kind === "audio");
  if (!track) return project;

  const baseRack = track.audioRack ? cloneAudioRack(track.audioRack) : createDefaultAudioRack();
  const updated = updater(baseRack);
  const clamped = clampAudioRack(updated);
  if (!options?.preservePresetId) {
    clamped.activePresetId = "custom";
  }
  track.audioRack = clamped;
  return next;
}

export function applyEssentialSoundPreset(
  project: EditAhProject,
  trackId: string,
  presetId: EssentialSoundPresetId
): EditAhProject {
  const preset = ESSENTIAL_SOUND_PRESETS[presetId];
  if (!preset) return project;
  return updateTrackAudioRack(project, trackId, () => preset.createRack(), {
    preservePresetId: true,
  });
}

export function updateAutoDucking(
  project: EditAhProject,
  patch: Partial<AutoDuckingConfig>
): EditAhProject {
  const next = cloneProject(project);
  const cur = next.settings.autoDucking;
  next.settings.autoDucking = {
    enabled: patch.enabled ?? cur.enabled,
    duckAmountDb: Number(clamp(patch.duckAmountDb ?? cur.duckAmountDb, -24, -3).toFixed(1)),
    thresholdDb: Number(clamp(patch.thresholdDb ?? cur.thresholdDb, -40, -10).toFixed(1)),
    attackMs: Math.round(clamp(patch.attackMs ?? cur.attackMs, 20, 500)),
    releaseMs: Math.round(clamp(patch.releaseMs ?? cur.releaseMs, 100, 1200)),
  };
  return next;
}

export function upsertClipAudioKeyframe(
  project: EditAhProject,
  clipId: string,
  offsetTicks: number,
  gainDb: number,
  keyframeId?: string
): EditAhProject {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked) return project;

  const safeOffset = Math.round(clamp(offsetTicks, 0, loc.clip.durationTicks));
  const safeGain = Number(clamp(gainDb, -36, 12).toFixed(1));
  const list: AudioKeyframe[] = loc.clip.audio.keyframes
    ? loc.clip.audio.keyframes.map((k) => ({ ...k }))
    : [];

  if (keyframeId) {
    const idx = list.findIndex((k) => k.id === keyframeId);
    if (idx !== -1) {
      list[idx] = { ...list[idx], offsetTicks: safeOffset, gainDb: safeGain };
      list.sort((a, b) => a.offsetTicks - b.offsetTicks);
      loc.clip.audio.keyframes = list;
      return next;
    }
  }

  const mergeThreshold = 24_000; // 0.1s
  const nearIdx = list.findIndex((k) => Math.abs(k.offsetTicks - safeOffset) <= mergeThreshold);
  if (nearIdx !== -1) {
    list[nearIdx] = { ...list[nearIdx], offsetTicks: safeOffset, gainDb: safeGain };
  } else {
    list.push({
      id: keyframeId ?? makeUniqueId("akf"),
      offsetTicks: safeOffset,
      gainDb: safeGain,
    });
  }

  list.sort((a, b) => a.offsetTicks - b.offsetTicks);
  loc.clip.audio.keyframes = list;
  return next;
}

export function removeClipAudioKeyframe(
  project: EditAhProject,
  clipId: string,
  keyframeId: string
): EditAhProject {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked || !loc.clip.audio.keyframes) return project;

  const filtered = loc.clip.audio.keyframes.filter((k) => k.id !== keyframeId);
  if (filtered.length === loc.clip.audio.keyframes.length) return project;
  loc.clip.audio.keyframes = filtered;
  return next;
}

export function clearClipAudioKeyframes(
  project: EditAhProject,
  clipId: string
): EditAhProject {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked) return project;
  loc.clip.audio.keyframes = [];
  return next;
}

/**
 * Evaluates absolute clip volume envelope (dB) at a given offset from clip start.
 * Falls back to clip.audio.gainDb when no keyframes exist.
 */
export function evaluateClipAudioGainDbAtOffset(
  clip: TimelineClip,
  offsetTicks: number
): number {
  const kfs = clip.audio.keyframes;
  if (!kfs || kfs.length === 0) return clip.audio.gainDb;
  if (kfs.length === 1) return clamp(kfs[0].gainDb, -36, 12);

  const sorted = [...kfs].sort((a, b) => a.offsetTicks - b.offsetTicks);
  const safeOffset = clamp(offsetTicks, 0, clip.durationTicks);

  if (safeOffset <= sorted[0].offsetTicks) return clamp(sorted[0].gainDb, -36, 12);
  const last = sorted[sorted.length - 1];
  if (safeOffset >= last.offsetTicks) return clamp(last.gainDb, -36, 12);

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (safeOffset >= a.offsetTicks && safeOffset <= b.offsetTicks) {
      const span = b.offsetTicks - a.offsetTicks;
      if (span <= 0) return clamp(b.gainDb, -36, 12);
      const t = (safeOffset - a.offsetTicks) / span;
      return clamp(a.gainDb + (b.gainDb - a.gainDb) * t, -36, 12);
    }
  }
  return clip.audio.gainDb;
}

function cloneClipDeep(clip: TimelineClip): TimelineClip {
  return {
    ...clip,
    id: makeUniqueId("clip"),
    linkGroupId: undefined,
    transform: {
      ...clip.transform,
      ...(clip.transform.keyframes
        ? { keyframes: clip.transform.keyframes.map((k) => ({ ...k, id: makeUniqueId("kf") })) }
        : {}),
    },
    audio: {
      ...clip.audio,
      keyframes: clip.audio.keyframes
        ? clip.audio.keyframes.map((k) => ({ ...k, id: makeUniqueId("akf") }))
        : [],
    },
    ...(clip.transitionIn ? { transitionIn: { ...clip.transitionIn } } : {}),
    ...(clip.videoFx ? { videoFx: { ...clip.videoFx } } : {}),
    ...(clip.colorGrade
      ? {
          colorGrade: {
            ...clip.colorGrade,
            ...(clip.colorGrade.curves
              ? {
                  curves: {
                    master: clip.colorGrade.curves.master.map((p) => ({ ...p })),
                    r: clip.colorGrade.curves.r.map((p) => ({ ...p })),
                    g: clip.colorGrade.curves.g.map((p) => ({ ...p })),
                    b: clip.colorGrade.curves.b.map((p) => ({ ...p })),
                  },
                }
              : {}),
            ...(clip.colorGrade.selectiveColor
              ? {
                  selectiveColor: Object.fromEntries(
                    Object.entries(clip.colorGrade.selectiveColor).map(([k, v]) => [
                      k,
                      v ? { ...v } : v,
                    ])
                  ),
                }
              : {}),
          },
        }
      : {}),
    ...(clip.motion ? { motion: { ...clip.motion } } : {}),
    ...(clip.chromaKey ? { chromaKey: { ...clip.chromaKey } } : {}),
    ...(clip.polygonMask
      ? {
          polygonMask: {
            ...clip.polygonMask,
            points: clip.polygonMask.points.map((p) => ({ ...p })),
          },
        }
      : {}),
  };
}

/**
 * Duplicates a clip directly after itself (Ctrl+D). Preserves transform, audio, FX, and keyframes.
 */
export function duplicateClip(
  project: EditAhProject,
  clipId: string
): { project: EditAhProject; newClipId: string | null } {
  const next = cloneProject(project);
  const loc = findClipLocation(next, clipId);
  if (!loc || loc.track.locked) return { project, newClipId: null };

  const copy = cloneClipDeep(loc.clip);
  const insertAt = loc.clip.timelineStartTicks + loc.clip.durationTicks;
  copy.timelineStartTicks = insertAt;
  copy.label = `${loc.clip.label} (Salinan)`;

  for (const existing of loc.track.clips) {
    if (existing.timelineStartTicks >= insertAt) {
      existing.timelineStartTicks += copy.durationTicks;
    }
  }
  loc.track.clips.push(copy);
  loc.track.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);

  return { project: next, newClipId: copy.id };
}

/**
 * Pastes a previously copied clip snapshot at targetTicks on a compatible track (Ctrl+V).
 */
export function pasteClipAtPlayhead(
  project: EditAhProject,
  sourceClip: TimelineClip,
  targetTicks: number
): { project: EditAhProject; newClipId: string | null } {
  const next = cloneProject(project);
  if (!next.assets[sourceClip.assetId]) return { project, newClipId: null };

  const desiredTrack =
    sourceClip.kind === "audio"
      ? next.tracks.find((t) => t.kind === "audio" && !t.locked && t.role === "music") ??
        next.tracks.find((t) => t.kind === "audio" && !t.locked)
      : next.tracks.find((t) => t.role === "overlay" && !t.locked) ??
        next.tracks.find((t) => t.role === "main" && !t.locked);

  if (!desiredTrack) return { project, newClipId: null };

  const copy = cloneClipDeep(sourceClip);
  copy.timelineStartTicks = Math.max(0, Math.round(targetTicks));

  if (desiredTrack.role === "main" && next.settings.magneticMainTrack) {
    for (const existing of desiredTrack.clips) {
      if (existing.timelineStartTicks >= copy.timelineStartTicks) {
        existing.timelineStartTicks += copy.durationTicks;
      }
    }
  }

  desiredTrack.clips.push(copy);
  desiredTrack.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
  return { project: next, newClipId: copy.id };
}

/**
 * Match End (Shift+W): trims or removes all unlocked track segments past playheadTicks.
 */
export function matchEndAllTracksToPlayhead(
  project: EditAhProject,
  playheadTicks: number
): { project: EditAhProject; affectedCount: number } {
  const safeTick = Math.max(MIN_CLIP_DURATION_TICKS, Math.round(playheadTicks));
  const next = cloneProject(project);
  let affectedCount = 0;

  for (const track of next.tracks) {
    if (track.locked) continue;
    const kept: TimelineClip[] = [];
    for (const clip of track.clips) {
      if (clip.timelineStartTicks >= safeTick) {
        affectedCount += 1;
        continue;
      }
      const end = clip.timelineStartTicks + clip.durationTicks;
      if (end > safeTick) {
        const asset = next.assets[clip.assetId];
        if (applyEdgeTrimToClip(clip, asset, "end", safeTick)) {
          affectedCount += 1;
        }
      }
      kept.push(clip);
    }
    track.clips = kept;
  }

  return affectedCount > 0 ? { project: next, affectedCount } : { project, affectedCount: 0 };
}

/**
 * Inserts a captured still freeze-frame image clip at playheadTicks and shifts subsequent clips on that track.
 */
export function insertFreezeFrameClip(
  project: EditAhProject,
  freezeAsset: MediaAsset,
  targetTrackId: string,
  playheadTicks: number,
  durationSec = 2
): { project: EditAhProject; newClipId: string | null } {
  const next = cloneProject(project);
  const track = next.tracks.find((t) => t.id === targetTrackId && t.kind === "video");
  if (!track || track.locked) return { project, newClipId: null };

  next.assets[freezeAsset.id] = { ...freezeAsset };
  const safeTick = Math.max(0, Math.round(playheadTicks));
  const durTicks = Math.max(MIN_CLIP_DURATION_TICKS, secondsToTicks(durationSec));

  // If playhead sits inside an existing clip on this track, split it cleanly first
  const inside = track.clips.find(
    (c) =>
      safeTick > c.timelineStartTicks + MIN_CLIP_DURATION_TICKS &&
      safeTick < c.timelineStartTicks + c.durationTicks - MIN_CLIP_DURATION_TICKS
  );

  let insertTick = safeTick;
  if (inside) {
    const splitRes = splitClipAtTick(next, inside.id, safeTick);
    if (splitRes.rightClipId) {
      const upgraded = splitRes.project;
      const upgradedTrack = upgraded.tracks.find((t) => t.id === targetTrackId)!;
      const rightClip = upgradedTrack.clips.find((c) => c.id === splitRes.rightClipId);
      if (rightClip) {
        insertTick = rightClip.timelineStartTicks;
      }
      for (const c of upgradedTrack.clips) {
        if (c.timelineStartTicks >= insertTick) {
          c.timelineStartTicks += durTicks;
        }
      }
      const freezeClip: TimelineClip = {
        id: makeUniqueId("clip"),
        assetId: freezeAsset.id,
        label: freezeAsset.name,
        kind: "image",
        timelineStartTicks: insertTick,
        durationTicks: durTicks,
        sourceInTicks: 0,
        sourceOutTicks: durTicks,
        speed: 1,
        preservePitch: true,
        transform: { ...DEFAULT_CLIP_TRANSFORM },
        audio: { ...DEFAULT_AUDIO_CLIP_SETTINGS, muted: true },
      };
      upgradedTrack.clips.push(freezeClip);
      upgradedTrack.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
      return { project: upgraded, newClipId: freezeClip.id };
    }
  }

  for (const c of track.clips) {
    if (c.timelineStartTicks >= insertTick) {
      c.timelineStartTicks += durTicks;
    }
  }
  const freezeClip: TimelineClip = {
    id: makeUniqueId("clip"),
    assetId: freezeAsset.id,
    label: freezeAsset.name,
    kind: "image",
    timelineStartTicks: insertTick,
    durationTicks: durTicks,
    sourceInTicks: 0,
    sourceOutTicks: durTicks,
    speed: 1,
    preservePitch: true,
    transform: { ...DEFAULT_CLIP_TRANSFORM },
    audio: { ...DEFAULT_AUDIO_CLIP_SETTINGS, muted: true },
  };
  track.clips.push(freezeClip);
  track.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
  return { project: next, newClipId: freezeClip.id };
}
