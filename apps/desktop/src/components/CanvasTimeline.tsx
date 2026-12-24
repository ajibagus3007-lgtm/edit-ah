import React, { useEffect, useRef, useState } from "react";
import {
  buildActiveCaptionBeats,
  computeTimelineDurationTicks,
  secondsToTicks,
  snapTicksToGrid,
  ticksToSeconds,
  TimelineClip,
  Track,
} from "@editah/core";
import {
  Link2Off,
  Lock,
  Magnet,
  MousePointer2,
  Scissors,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { eventHasFiles, importDroppedFiles } from "../lib/mediaDrop";

const RULER_HEIGHT = 24;
const TRACK_HEIGHT = 44;
const TRACK_GAP = 4;
const HANDLE_PX = 8;

type DragState =
  | { kind: "scrub" }
  | { kind: "move"; clipId: string; offsetTicks: number }
  | { kind: "trim-start"; clipId: string; independentAudio: boolean }
  | { kind: "trim-end"; clipId: string; independentAudio: boolean }
  | {
      kind: "audio-kf";
      clipId: string;
      keyframeId: string;
      clipStartTicks: number;
      clipDurationTicks: number;
      cy: number;
      ch: number;
    };

function kfDbToY(gainDb: number, cy: number, ch: number): number {
  const safe = Math.min(12, Math.max(-36, gainDb));
  const top = cy + 16;
  const bot = cy + ch - 4;
  return top + ((12 - safe) / 48) * (bot - top);
}

function yToKfDb(y: number, cy: number, ch: number): number {
  const top = cy + 16;
  const bot = cy + ch - 4;
  const ratio = Math.min(1, Math.max(0, (y - top) / Math.max(1, bot - top)));
  return Number((12 - ratio * 48).toFixed(1));
}

export function CanvasTimeline() {
  const project = useEditorStore((s) => s.history.present);
  const waveforms = useEditorStore((s) => s.waveforms);
  const theme = useEditorStore((s) => s.theme);
  const playheadTicks = useEditorStore((s) => s.playheadTicks);
  const zoomPxPerSec = useEditorStore((s) => s.zoomPxPerSec);
  const activeTool = useEditorStore((s) => s.activeTool);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const safeSnapTicks = useEditorStore((s) => s.musicBeatTicks);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);

  const setPlayheadTicks = useEditorStore((s) => s.setPlayheadTicks);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const setZoomPxPerSec = useEditorStore((s) => s.setZoomPxPerSec);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const toggleSnap = useEditorStore((s) => s.toggleSnap);
  const selectClip = useEditorStore((s) => s.selectClip);
  const splitSelectedOrAtPlayhead = useEditorStore((s) => s.splitSelectedOrAtPlayhead);
  const rippleTrim = useEditorStore((s) => s.rippleTrim);
  const toggleLinkSelected = useEditorStore((s) => s.toggleLinkSelected);
  const removeClip = useEditorStore((s) => s.removeClip);
  const trimClip = useEditorStore((s) => s.trimClip);
  const moveClipTo = useEditorStore((s) => s.moveClipTo);
  const updateTrack = useEditorStore((s) => s.updateTrack);
  const upsertAudioKeyframe = useEditorStore((s) => s.upsertAudioKeyframe);
  const importAssetAtStart = useEditorStore((s) => s.importAssetAtStart);
  const setToast = useEditorStore((s) => s.setToast);

  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [viewportW, setViewportW] = useState(800);
  const [dragOverTimeline, setDragOverTimeline] = useState(false);

  const totalSec = Math.max(
    12,
    ticksToSeconds(computeTimelineDurationTicks(project)) + 6
  );
  const canvasW = Math.max(viewportW, Math.ceil(totalSec * zoomPxPerSec));
  const canvasH =
    RULER_HEIGHT + project.tracks.length * (TRACK_HEIGHT + TRACK_GAP) + 8;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 100) setViewportW(Math.floor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Draw virtualized 60fps Canvas Timeline synced to Dark / Light theme tokens
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasW * dpr);
    canvas.height = Math.round(canvasH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cs = getComputedStyle(document.documentElement);
    const colCanvas = cs.getPropertyValue("--bg-canvas").trim();
    const colPanel = cs.getPropertyValue("--bg-panel").trim();
    const colBorder = cs.getPropertyValue("--border").trim();
    const colMuted = cs.getPropertyValue("--text-muted").trim();
    const colAccent = cs.getPropertyValue("--accent").trim();
    const colVideo = cs.getPropertyValue("--track-video").trim();
    const colVideoBorder = cs.getPropertyValue("--track-video-border").trim();
    const colAudio = cs.getPropertyValue("--track-audio").trim();
    const colAudioBorder = cs.getPropertyValue("--track-audio-border").trim();
    const colImage = cs.getPropertyValue("--track-image").trim();
    const colTick = cs.getPropertyValue("--ruler-tick").trim();
    const colWave = cs.getPropertyValue("--wave-color").trim();

    // Background well
    ctx.fillStyle = colCanvas;
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Ruler strip
    ctx.fillStyle = colPanel;
    ctx.fillRect(0, 0, canvasW, RULER_HEIGHT);
    ctx.strokeStyle = colBorder;
    ctx.beginPath();
    ctx.moveTo(0, RULER_HEIGHT + 0.5);
    ctx.lineTo(canvasW, RULER_HEIGHT + 0.5);
    ctx.stroke();

    const majorStepSec = zoomPxPerSec >= 120 ? 1 : zoomPxPerSec >= 60 ? 2 : 5;
    ctx.font = '10px "JetBrains Mono", Consolas, monospace';
    ctx.textBaseline = "top";
    for (let s = 0; s <= Math.ceil(totalSec); s += majorStepSec) {
      const x = Math.round(s * zoomPxPerSec) + 0.5;
      ctx.strokeStyle = colTick;
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT - 9);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();

      const mm = String(Math.floor(s / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      ctx.fillStyle = colMuted;
      ctx.fillText(`${mm}:${ss}`, x + 3, 4);
    }

    // Subtle caption beat markers on bottom edge of ruler when Auto Captions enabled
    if (project.captions?.enabled) {
      const capBeats = buildActiveCaptionBeats(project);
      ctx.fillStyle = colAccent;
      ctx.globalAlpha = 0.7;
      for (const beat of capBeats) {
        const bx = ticksToSeconds(beat.startTicks) * zoomPxPerSec;
        const bw = Math.max(4, ticksToSeconds(beat.endTicks - beat.startTicks) * zoomPxPerSec);
        ctx.fillRect(bx, RULER_HEIGHT - 4, bw, 3);
      }
      ctx.globalAlpha = 1;
    }

    // Amber diamond beat markers on ruler when music beats are detected
    if (safeSnapTicks.length > 0) {
      ctx.fillStyle = "#FFB703";
      for (const bt of safeSnapTicks) {
        const bx = ticksToSeconds(bt) * zoomPxPerSec;
        ctx.beginPath();
        ctx.moveTo(bx, RULER_HEIGHT - 10);
        ctx.lineTo(bx + 4, RULER_HEIGHT - 5);
        ctx.lineTo(bx, RULER_HEIGHT);
        ctx.lineTo(bx - 4, RULER_HEIGHT - 5);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Tracks
    project.tracks.forEach((track, tIdx) => {
      const ty = RULER_HEIGHT + 4 + tIdx * (TRACK_HEIGHT + TRACK_GAP);
      ctx.fillStyle = colPanel;
      ctx.globalAlpha = track.muted ? 0.42 : 0.72;
      ctx.fillRect(0, ty, canvasW, TRACK_HEIGHT);
      ctx.globalAlpha = 1;

      ctx.strokeStyle = colBorder;
      ctx.beginPath();
      ctx.moveTo(0, ty + TRACK_HEIGHT + 0.5);
      ctx.lineTo(canvasW, ty + TRACK_HEIGHT + 0.5);
      ctx.stroke();

      for (const clip of track.clips) {
        const cx = ticksToSeconds(clip.timelineStartTicks) * zoomPxPerSec;
        const cw = Math.max(8, ticksToSeconds(clip.durationTicks) * zoomPxPerSec);
        const cy = ty + 3;
        const ch = TRACK_HEIGHT - 6;
        const isSelected = clip.id === selectedClipId;

        const baseColor =
          clip.kind === "audio"
            ? colAudio
            : clip.kind === "image"
              ? colImage
              : colVideo;
        const strokeColor = isSelected
          ? colAccent
          : clip.kind === "audio"
            ? colAudioBorder
            : colVideoBorder;

        // Rounded clip rectangle (4px radius)
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(cx, cy, cw, ch, 4);
        ctx.fillStyle = baseColor;
        ctx.globalAlpha = track.muted || clip.audio.muted ? 0.45 : 0.92;
        ctx.fill();
        ctx.clip();

        // Draw real PCM waveform peaks inside audio clips
        if (clip.kind === "audio") {
          const peaks = waveforms[clip.assetId];
          const asset = project.assets[clip.assetId];
          if (peaks && peaks.length > 0 && asset && asset.durationTicks > 0) {
            const startRatio = clip.sourceInTicks / asset.durationTicks;
            const endRatio = clip.sourceOutTicks / asset.durationTicks;
            const midY = cy + ch / 2;
            const maxBarH = ch * 0.78;
            ctx.fillStyle = colWave;
            const stepPx = 3;
            const count = Math.max(1, Math.floor(cw / stepPx));
            for (let i = 0; i < count; i++) {
              const r = startRatio + ((endRatio - startRatio) * i) / count;
              const pIdx = Math.min(peaks.length - 1, Math.max(0, Math.floor(r * peaks.length)));
              const amp = Math.max(0.06, peaks[pIdx] ?? 0);
              const barH = amp * maxBarH;
              ctx.fillRect(cx + i * stepPx, midY - barH / 2, 2, barH);
            }
          }
        }

        // Draw rubber-band volume automation line & keyframe diamonds on audio clips
        if (clip.kind === "audio") {
          const kfs = clip.audio.keyframes ?? [];
          ctx.save();
          ctx.strokeStyle = "#F59E0B";
          ctx.lineWidth = 1.5;
          if (kfs.length >= 2) {
            const sorted = [...kfs].sort((a, b) => a.offsetTicks - b.offsetTicks);
            ctx.beginPath();
            ctx.moveTo(cx, kfDbToY(sorted[0].gainDb, cy, ch));
            for (const kf of sorted) {
              const kx = cx + ticksToSeconds(kf.offsetTicks) * zoomPxPerSec;
              const ky = kfDbToY(kf.gainDb, cy, ch);
              ctx.lineTo(kx, ky);
            }
            ctx.lineTo(cx + cw, kfDbToY(sorted[sorted.length - 1].gainDb, cy, ch));
            ctx.stroke();
          } else {
            const flatDb = kfs.length === 1 ? kfs[0].gainDb : clip.audio.gainDb;
            const fy = kfDbToY(flatDb, cy, ch);
            ctx.globalAlpha = 0.55;
            ctx.beginPath();
            ctx.moveTo(cx, fy);
            ctx.lineTo(cx + cw, fy);
            ctx.stroke();
          }
          ctx.restore();

          for (const kf of kfs) {
            const kx = cx + ticksToSeconds(kf.offsetTicks) * zoomPxPerSec;
            const ky = kfDbToY(kf.gainDb, cy, ch);
            ctx.save();
            ctx.fillStyle = "#F59E0B";
            ctx.strokeStyle = "#0B0E11";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(kx, ky - 4.5);
            ctx.lineTo(kx + 4.5, ky);
            ctx.lineTo(kx, ky + 4.5);
            ctx.lineTo(kx - 4.5, ky);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }

        // Clip label pill strip
        if (cw > 36) {
          ctx.fillStyle = "rgba(0,0,0,0.34)";
          ctx.fillRect(cx, cy, cw, 15);
          ctx.fillStyle = "#FFFFFF";
          ctx.font = '600 10px "Plus Jakarta Sans", "Segoe UI", sans-serif';
          ctx.textBaseline = "middle";
          const linkTag =
            track.role === "dialogue" && !clip.linkGroupId ? " (Unlinked)" : "";
          ctx.fillText(`${clip.label}${linkTag}`.slice(0, 42), cx + 6, cy + 8);
        }

        ctx.restore();

        // Selection or subtle clip outline
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.beginPath();
        ctx.roundRect(cx + 0.5, cy + 0.5, cw - 1, ch - 1, 4);
        ctx.stroke();

        // Transition boundary diamond badge on clips with transitionIn
        if (clip.kind !== "audio" && clip.transitionIn && clip.transitionIn.type !== "none") {
          ctx.save();
          ctx.fillStyle = "#F59E0B";
          ctx.strokeStyle = "#0B0E11";
          ctx.lineWidth = 1;
          const tx = cx + 1;
          const tyMid = cy + ch / 2;
          ctx.beginPath();
          ctx.moveTo(tx, tyMid - 6);
          ctx.lineTo(tx + 6, tyMid);
          ctx.lineTo(tx, tyMid + 6);
          ctx.lineTo(tx - 6, tyMid);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Subtle FX / Color / Motion dot badge in top-right corner of video clip
        if (
          clip.kind !== "audio" &&
          ((clip.videoFx && clip.videoFx.presetId !== "none") ||
            (clip.colorGrade && clip.colorGrade.lookId !== "natural") ||
            (clip.motion && clip.motion.presetId !== "none"))
        ) {
          ctx.save();
          ctx.fillStyle = "#38BDF8";
          ctx.beginPath();
          ctx.arc(cx + cw - 7, cy + 7.5, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Highlight left/right trim grips on selected clip
        if (isSelected) {
          ctx.fillStyle = colAccent;
          ctx.fillRect(cx + 1, cy + 8, 3, ch - 16);
          ctx.fillRect(cx + cw - 4, cy + 8, 3, ch - 16);
        }
      }
    });

    // Playhead indicator
    const px = Math.round(ticksToSeconds(playheadTicks) * zoomPxPerSec) + 0.5;
    ctx.strokeStyle = colAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, canvasH);
    ctx.stroke();

    ctx.fillStyle = colAccent;
    ctx.beginPath();
    ctx.moveTo(px - 6, 0);
    ctx.lineTo(px + 6, 0);
    ctx.lineTo(px + 6, 8);
    ctx.lineTo(px, 14);
    ctx.lineTo(px - 6, 8);
    ctx.closePath();
    ctx.fill();
  }, [project, waveforms, theme, playheadTicks, zoomPxPerSec, selectedClipId, safeSnapTicks, canvasW, canvasH, totalSec]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const hitTestClip = (x: number, y: number): { track: Track; clip: TimelineClip; edge: "start" | "end" | "body" } | null => {
    if (y < RULER_HEIGHT + 4) return null;
    const tIdx = Math.floor((y - (RULER_HEIGHT + 4)) / (TRACK_HEIGHT + TRACK_GAP));
    const track = project.tracks[tIdx];
    if (!track) return null;

    for (let i = track.clips.length - 1; i >= 0; i--) {
      const clip = track.clips[i];
      const cx = ticksToSeconds(clip.timelineStartTicks) * zoomPxPerSec;
      const cw = Math.max(8, ticksToSeconds(clip.durationTicks) * zoomPxPerSec);
      if (x >= cx - 2 && x <= cx + cw + 2) {
        if (x <= cx + HANDLE_PX) return { track, clip, edge: "start" };
        if (x >= cx + cw - HANDLE_PX) return { track, clip, edge: "end" };
        return { track, clip, edge: "body" };
      }
    }
    return null;
  };

  const getSnapTick = (rawTicks: number, excludeClipId?: string): number => {
    if (!snapEnabled) return rawTicks;
    const candidates: number[] = [0, playheadTicks, ...safeSnapTicks];
    for (const t of project.tracks) {
      for (const c of t.clips) {
        if (c.id === excludeClipId) continue;
        candidates.push(c.timelineStartTicks, c.timelineStartTicks + c.durationTicks);
      }
    }
    return snapTicksToGrid(rawTicks, candidates, secondsToTicks(0.18));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getCoords(e);
    const rawTicks = secondsToTicks(Math.max(0, x / zoomPxPerSec));
    e.currentTarget.setPointerCapture(e.pointerId);

    if (y <= RULER_HEIGHT) {
      setPlaying(false);
      setPlayheadTicks(rawTicks);
      dragRef.current = { kind: "scrub" };
      return;
    }

    const hit = hitTestClip(x, y);
    if (!hit) {
      selectClip(null);
      setPlaying(false);
      setPlayheadTicks(rawTicks);
      dragRef.current = { kind: "scrub" };
      return;
    }

    selectClip(hit.clip.id);
    if (activeTool === "blade") {
      splitSelectedOrAtPlayhead(hit.clip.id, getSnapTick(rawTicks, hit.clip.id));
      return;
    }

    // Audio clip rubber-band keyframe hit test & Ctrl+Click creation
    if (hit.clip.kind === "audio") {
      const tIdx = project.tracks.findIndex((t) => t.id === hit.track.id);
      const cy = RULER_HEIGHT + 4 + tIdx * (TRACK_HEIGHT + TRACK_GAP) + 3;
      const ch = TRACK_HEIGHT - 6;
      const cx = ticksToSeconds(hit.clip.timelineStartTicks) * zoomPxPerSec;
      const kfs = hit.clip.audio.keyframes ?? [];
      for (const kf of kfs) {
        const kx = cx + ticksToSeconds(kf.offsetTicks) * zoomPxPerSec;
        const ky = kfDbToY(kf.gainDb, cy, ch);
        if (Math.hypot(x - kx, y - ky) <= 8) {
          dragRef.current = {
            kind: "audio-kf",
            clipId: hit.clip.id,
            keyframeId: kf.id,
            clipStartTicks: hit.clip.timelineStartTicks,
            clipDurationTicks: hit.clip.durationTicks,
            cy,
            ch,
          };
          return;
        }
      }
      if (e.ctrlKey || e.metaKey) {
        const offsetTicks = Math.max(0, Math.min(hit.clip.durationTicks, rawTicks - hit.clip.timelineStartTicks));
        const gainDb = yToKfDb(y, cy, ch);
        upsertAudioKeyframe(hit.clip.id, offsetTicks, gainDb);
        return;
      }
    }

    if (hit.edge === "start") {
      dragRef.current = {
        kind: "trim-start",
        clipId: hit.clip.id,
        independentAudio: e.altKey && hit.clip.kind === "audio",
      };
      return;
    }
    if (hit.edge === "end") {
      dragRef.current = {
        kind: "trim-end",
        clipId: hit.clip.id,
        independentAudio: e.altKey && hit.clip.kind === "audio",
      };
      return;
    }

    dragRef.current = {
      kind: "move",
      clipId: hit.clip.id,
      offsetTicks: rawTicks - hit.clip.timelineStartTicks,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const { x, y } = getCoords(e);
    const rawTicks = secondsToTicks(Math.max(0, x / zoomPxPerSec));

    if (drag.kind === "scrub") {
      setPlayheadTicks(rawTicks);
    } else if (drag.kind === "audio-kf") {
      const offsetTicks = Math.max(
        0,
        Math.min(drag.clipDurationTicks, rawTicks - drag.clipStartTicks)
      );
      const gainDb = yToKfDb(y, drag.cy, drag.ch);
      upsertAudioKeyframe(drag.clipId, offsetTicks, gainDb, drag.keyframeId);
    } else if (drag.kind === "trim-start") {
      trimClip(drag.clipId, "start", getSnapTick(rawTicks, drag.clipId), drag.independentAudio);
    } else if (drag.kind === "trim-end") {
      trimClip(drag.clipId, "end", getSnapTick(rawTicks, drag.clipId), drag.independentAudio);
    } else if (drag.kind === "move") {
      const targetStart = Math.max(0, rawTicks - drag.offsetTicks);
      moveClipTo(drag.clipId, getSnapTick(targetStart, drag.clipId));
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <section
      aria-label="Timeline editing multi-track"
      className="flex h-[200px] md:h-[290px] shrink-0 flex-col border-t"
      style={{
        backgroundColor: "var(--bg-panel)",
        borderColor: "var(--border)",
      }}
    >
      {/* Slim Timeline Toolbar */}
      <div
        className="flex h-10 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b px-3"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="tool-select-btn"
            onClick={() => setActiveTool("select")}
            title="Select Tool (V)"
            aria-label="Select tool"
            className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold"
            style={{
              backgroundColor: activeTool === "select" ? "var(--accent-soft)" : "transparent",
              color: activeTool === "select" ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <MousePointer2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Select</span>
          </button>

          <button
            type="button"
            data-testid="tool-blade-btn"
            onClick={() => setActiveTool("blade")}
            title="Blade / Split Tool (B)"
            aria-label="Blade tool"
            className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold"
            style={{
              backgroundColor: activeTool === "blade" ? "var(--accent-soft)" : "transparent",
              color: activeTool === "blade" ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Split</span>
          </button>

          <span
            className="mx-1 h-4 w-px"
            style={{ backgroundColor: "var(--border)" }}
            aria-hidden="true"
          />

          <button
            type="button"
            data-testid="timeline-split-action"
            onClick={() => splitSelectedOrAtPlayhead()}
            title="Potong klip tepat di playhead"
            className="inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            Potong
          </button>

          <button
            type="button"
            onClick={() => rippleTrim("left")}
            title="Ripple Trim Kiri ke playhead (Q)"
            className="hidden sm:inline-flex h-7 items-center rounded border px-2 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            Trim Q
          </button>

          <button
            type="button"
            onClick={() => rippleTrim("right")}
            title="Ripple Trim Kanan ke playhead (W)"
            className="hidden sm:inline-flex h-7 items-center rounded border px-2 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            Trim W
          </button>

          <button
            type="button"
            data-testid="timeline-unlink-btn"
            disabled={!selectedClipId}
            onClick={() => toggleLinkSelected()}
            title="Lepas atau hubungkan audio dan video (Ctrl+L)"
            className="inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            <Link2Off className="h-3 w-3" aria-hidden="true" />
            <span className="hidden md:inline">Unlink</span>
          </button>

          <button
            type="button"
            disabled={!selectedClipId}
            onClick={() => removeClip()}
            title="Hapus klip terpilih (Delete)"
            aria-label="Hapus klip"
            className="inline-flex h-7 w-7 items-center justify-center rounded border hover:bg-[var(--danger-soft)]"
            style={{ borderColor: "var(--border)", color: "var(--danger)" }}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSnap}
            title="Toggle Magnetic Snapping"
            aria-label="Toggle snapping"
            className="inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-semibold"
            style={{
              borderColor: snapEnabled ? "var(--accent)" : "var(--border)",
              backgroundColor: snapEnabled ? "var(--accent-soft)" : "transparent",
              color: snapEnabled ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <Magnet className="h-3 w-3" aria-hidden="true" />
            <span className="hidden sm:inline">Snap</span>
          </button>

          <button
            type="button"
            onClick={() => setZoomPxPerSec(zoomPxPerSec - 18)}
            aria-label="Perkecil zoom timeline"
            className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span
            className="w-11 text-center font-mono text-[10px] tabular-nums"
            style={{ color: "var(--text-muted)" }}
          >
            {zoomPxPerSec}px
          </span>
          <button
            type="button"
            onClick={() => setZoomPxPerSec(zoomPxPerSec + 18)}
            aria-label="Perbesar zoom timeline"
            className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              const dur = Math.max(4, ticksToSeconds(computeTimelineDurationTicks(project)));
              setZoomPxPerSec(Math.floor((viewportW - 40) / dur));
            }}
            title="Pas-kan durasi timeline ke layar"
            aria-label="Fit zoom timeline"
            className="inline-flex h-7 items-center rounded border px-2 text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
          >
            Fit
          </button>
        </div>
      </div>

      {/* Track Headers + Virtualized Canvas (shared vertical scroll so all 5 tracks stay aligned) */}
      <div className="flex flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        {/* Track Labels */}
        <div
          className="w-28 sm:w-36 shrink-0 border-r"
          style={{
            backgroundColor: "var(--bg-panel)",
            borderColor: "var(--border)",
            minHeight: `${canvasH}px`,
          }}
        >
          <div
            className="flex h-6 items-center border-b px-2 text-[10px] font-semibold"
            style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
          >
            Track
          </div>
          <div className="flex flex-col pt-1 gap-1">
            {project.tracks.map((track) => (
              <div
                key={track.id}
                className="flex h-[44px] items-center justify-between gap-1 px-2"
                style={{
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <span className="truncate text-[11px] font-semibold">
                  {track.name}
                </span>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={`Mute ${track.name}`}
                    onClick={() => updateTrack(track.id, { muted: !track.muted })}
                    className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                    style={{
                      color: track.muted ? "var(--danger)" : "var(--text-muted)",
                    }}
                  >
                    {track.muted ? (
                      <VolumeX className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Lock ${track.name}`}
                    onClick={() => updateTrack(track.id, { locked: !track.locked })}
                    className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                    style={{
                      color: track.locked ? "var(--warning)" : "var(--text-muted)",
                    }}
                  >
                    {track.locked ? (
                      <Lock className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Unlock className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Scrollable 60fps Canvas with drag-and-drop file import */}
        <div
          ref={scrollRef}
          data-testid="timeline-dropzone"
          className="relative flex-1 overflow-x-auto overflow-y-hidden"
          style={{
            backgroundColor: "var(--bg-canvas)",
            outline: dragOverTimeline ? "2px dashed var(--accent)" : "none",
            outlineOffset: "-3px",
          }}
          onDragEnter={(e) => {
            if (!eventHasFiles(e)) return;
            e.preventDefault();
            setDragOverTimeline(true);
          }}
          onDragOver={(e) => {
            if (!eventHasFiles(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setDragOverTimeline(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            setDragOverTimeline(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragOverTimeline(false);
            if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = e.clientX - rect.left + e.currentTarget.scrollLeft;
            const rawTicks = secondsToTicks(Math.max(0, relX / Math.max(10, zoomPxPerSec)));
            const snapCandidates = [
              0,
              playheadTicks,
              ...safeSnapTicks,
              ...project.tracks.flatMap((t) =>
                t.clips.flatMap((c) => [c.timelineStartTicks, c.timelineStartTicks + c.durationTicks])
              ),
            ];
            const targetTicks = snapEnabled
              ? snapTicksToGrid(rawTicks, snapCandidates, secondsToTicks(0.18))
              : rawTicks;
            void importDroppedFiles({
              files: e.dataTransfer.files,
              onImported: (asset, peaks) => {
                const trackId =
                  asset.kind === "audio"
                    ? "a2-music"
                    : asset.kind === "image"
                      ? "v2-overlay"
                      : "v1-main";
                importAssetAtStart(asset, peaks, trackId, targetTicks);
              },
              onToast: setToast,
            });
          }}
        >
          {dragOverTimeline && (
            <div
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center text-xs font-bold"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              Lepas file untuk langsung menaruh klip di timeline
            </div>
          )}
          <canvas
            ref={canvasRef}
            data-testid="timeline-canvas"
            style={{
              width: `${canvasW}px`,
              height: `${canvasH}px`,
              display: "block",
              touchAction: "pan-x",
              cursor: activeTool === "blade" ? "crosshair" : "pointer",
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        </div>
      </div>
    </section>
  );
}
