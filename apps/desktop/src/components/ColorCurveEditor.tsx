import React, { useRef, useState } from "react";
import {
  ColorCurveChannel,
  ColorCurvePoint,
  createDefaultColorCurves,
  createDefaultColorGrade,
  createIdentityCurvePoints,
  SELECTIVE_COLOR_BANDS,
  SelectiveColorAdjustment,
  SelectiveColorBand,
  TimelineClip,
} from "@editah/core";
import { useEditorStore } from "../store/useEditorStore";

const CHANNEL_META: Array<{ id: ColorCurveChannel; label: string; stroke: string }> = [
  { id: "master", label: "Semua", stroke: "#FFFDF9" },
  { id: "r", label: "Merah", stroke: "#EF4444" },
  { id: "g", label: "Hijau", stroke: "#22C55E" },
  { id: "b", label: "Biru", stroke: "#3B82F6" },
];

const GRAPH_SIZE = 200;
const GRAPH_PAD = 12;
const INNER = GRAPH_SIZE - GRAPH_PAD * 2;

function toSvgX(x: number): number {
  return GRAPH_PAD + Math.min(1, Math.max(0, x)) * INNER;
}

function toSvgY(y: number): number {
  return GRAPH_PAD + (1 - Math.min(1, Math.max(0, y))) * INNER;
}

export function ColorCurveEditor({
  clip,
  compact = false,
}: {
  clip: TimelineClip;
  compact?: boolean;
}) {
  const applyClipColor = useEditorStore((s) => s.applyClipColor);
  const [channel, setChannel] = useState<ColorCurveChannel>("master");
  const [activeBand, setActiveBand] = useState<SelectiveColorBand>("reds");
  const dragIdxRef = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const color = clip.colorGrade ?? createDefaultColorGrade();
  const curves = color.curves ?? createDefaultColorCurves();
  const points: ColorCurvePoint[] = curves[channel] ?? createIdentityCurvePoints();
  const activeMeta = CHANNEL_META.find((m) => m.id === channel) ?? CHANNEL_META[0];
  const selMap = color.selectiveColor ?? {};
  const bandMeta = SELECTIVE_COLOR_BANDS.find((b) => b.id === activeBand) ?? SELECTIVE_COLOR_BANDS[0];
  const bandAdj: SelectiveColorAdjustment = selMap[activeBand] ?? { c: 0, m: 0, y: 0, k: 0 };

  const commitCurveChannel = (nextPts: ColorCurvePoint[]) => {
    applyClipColor(clip.id, {
      curves: {
        ...curves,
        [channel]: nextPts,
      },
    });
  };

  const updatePointFromEvent = (e: React.PointerEvent<SVGSVGElement>, idx: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = GRAPH_SIZE / Math.max(1, rect.width);
    const scaleY = GRAPH_SIZE / Math.max(1, rect.height);
    const sx = (e.clientX - rect.left) * scaleX;
    const sy = (e.clientY - rect.top) * scaleY;

    const rawY = Number(Math.min(1, Math.max(0, 1 - (sy - GRAPH_PAD) / INNER)).toFixed(3));
    const isEndpoint = idx === 0 || idx === points.length - 1;
    const minX = idx > 0 ? points[idx - 1].x + 0.04 : 0;
    const maxX = idx < points.length - 1 ? points[idx + 1].x - 0.04 : 1;
    const rawX = isEndpoint
      ? points[idx].x
      : Number(Math.min(maxX, Math.max(minX, (sx - GRAPH_PAD) / INNER)).toFixed(3));

    const nextPts = points.map((p, i) => (i === idx ? { x: rawX, y: rawY } : p));
    commitCurveChannel(nextPts);
  };

  const polylineStr = points.map((p) => `${toSvgX(p.x).toFixed(1)},${toSvgY(p.y).toFixed(1)}`).join(" ");

  const updateBandField = (field: keyof SelectiveColorAdjustment, val: number) => {
    applyClipColor(clip.id, {
      selectiveColor: {
        ...selMap,
        [activeBand]: {
          ...bandAdj,
          [field]: val,
        },
      },
    });
  };

  return (
    <div className="space-y-3" data-testid="color-curve-editor">
      {/* Kurva RGB */}
      <div
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold">Kurva</span>
          <button
            type="button"
            data-testid="reset-curve-btn"
            onClick={() => commitCurveChannel(createIdentityCurvePoints())}
            className="rounded border px-2 py-0.5 text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
          >
            Reset kurva
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1">
          {CHANNEL_META.map((ch) => {
            const active = channel === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                data-testid={`curve-ch-${ch.id}`}
                onClick={() => setChannel(ch.id)}
                className="h-6 rounded-full border text-[10px] font-semibold transition-colors"
                style={{
                  borderColor: active ? ch.stroke : "var(--border)",
                  backgroundColor: active ? "rgba(255,255,255,0.08)" : "var(--bg-app)",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                }}
              >
                {ch.label}
              </button>
            );
          })}
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 0 ${GRAPH_SIZE} ${GRAPH_SIZE}`}
          className={`w-full rounded-md border select-none touch-none ${compact ? "max-h-[140px]" : "max-h-[175px]"}`}
          style={{
            backgroundColor: "#0c0f14",
            borderColor: "var(--border)",
            cursor: "crosshair",
          }}
          onPointerMove={(e) => {
            if (dragIdxRef.current !== null) {
              updatePointFromEvent(e, dragIdxRef.current);
            }
          }}
          onPointerUp={() => {
            dragIdxRef.current = null;
          }}
          onPointerLeave={() => {
            dragIdxRef.current = null;
          }}
        >
          {/* 4x4 grid */}
          {[0, 0.25, 0.5, 0.75, 1].map((g) => (
            <g key={g}>
              <line
                x1={toSvgX(g)}
                y1={GRAPH_PAD}
                x2={toSvgX(g)}
                y2={GRAPH_SIZE - GRAPH_PAD}
                stroke="rgba(255,255,255,0.10)"
                strokeWidth={1}
              />
              <line
                x1={GRAPH_PAD}
                y1={toSvgY(g)}
                x2={GRAPH_SIZE - GRAPH_PAD}
                y2={toSvgY(g)}
                stroke="rgba(255,255,255,0.10)"
                strokeWidth={1}
              />
            </g>
          ))}

          {/* Identity diagonal reference */}
          <line
            x1={toSvgX(0)}
            y1={toSvgY(0)}
            x2={toSvgX(1)}
            y2={toSvgY(1)}
            stroke="rgba(255,255,255,0.22)"
            strokeDasharray="3 3"
            strokeWidth={1}
          />

          {/* Active curve */}
          <polyline
            fill="none"
            stroke={activeMeta.stroke}
            strokeWidth={2.2}
            points={polylineStr}
          />

          {/* Draggable control handles */}
          {points.map((pt, idx) => (
            <circle
              key={idx}
              cx={toSvgX(pt.x)}
              cy={toSvgY(pt.y)}
              r={6}
              fill="#111318"
              stroke={activeMeta.stroke}
              strokeWidth={2}
              style={{ cursor: "grab" }}
              onPointerDown={(e) => {
                e.stopPropagation();
                dragIdxRef.current = idx;
                (e.target as Element).setPointerCapture?.(e.pointerId);
                svgRef.current?.setPointerCapture?.(e.pointerId);
              }}
            />
          ))}
        </svg>
        <p className="text-[9px] leading-snug" style={{ color: "var(--text-muted)" }}>
          Tarik titik kurva untuk atur bayangan, midtone, dan highlight. Presisi penuh dirender lewat FFmpeg saat Ekspor.
        </p>
      </div>

      {/* Selective Color / HSL per warna (8 real FFmpeg selectivecolor bands) */}
      <div
        className="rounded-lg border p-2.5 space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold">HSL per warna</span>
          <button
            type="button"
            data-testid="reset-hsl-btn"
            onClick={() => applyClipColor(clip.id, { selectiveColor: undefined })}
            className="rounded border px-2 py-0.5 text-[10px] font-semibold hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
          >
            Reset warna
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SELECTIVE_COLOR_BANDS.map((band) => {
            const active = activeBand === band.id;
            const mod = selMap[band.id];
            const hasChange =
              mod &&
              (Math.abs(mod.c) >= 0.01 ||
                Math.abs(mod.m) >= 0.01 ||
                Math.abs(mod.y) >= 0.01 ||
                Math.abs(mod.k) >= 0.01);
            return (
              <button
                key={band.id}
                type="button"
                data-testid={`hsl-band-${band.id}`}
                title={band.label}
                aria-label={`Pilih warna ${band.label}`}
                onClick={() => setActiveBand(band.id)}
                className="relative h-5 w-5 rounded-full border-2 transition-transform"
                style={{
                  backgroundColor: band.swatch,
                  borderColor: active ? "#FFFDF9" : "rgba(0,0,0,0.45)",
                  transform: active ? "scale(1.18)" : "scale(1)",
                }}
              >
                {hasChange && (
                  <span
                    className="absolute -bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
          {bandMeta.hint}
        </p>

        <div className="space-y-1.5 text-[10px]">
          {(
            [
              { key: "c", label: "Cyan / Merah", val: bandAdj.c },
              { key: "m", label: "Magenta / Hijau", val: bandAdj.m },
              { key: "y", label: "Kuning / Biru", val: bandAdj.y },
              { key: "k", label: "Gelap / Terang", val: bandAdj.k },
            ] as const
          ).map((row) => (
            <div key={row.key} className="space-y-0.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span style={{ color: "var(--text-muted)" }}>{row.label}</span>
                <span>{Math.round(row.val * 100)}</span>
              </div>
              <input
                type="range"
                aria-label={`${bandMeta.label} ${row.label}`}
                min={-1}
                max={1}
                step={0.05}
                value={row.val}
                onChange={(e) => updateBandField(row.key, Number(e.target.value))}
                className="w-full accent-[var(--accent)]"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
