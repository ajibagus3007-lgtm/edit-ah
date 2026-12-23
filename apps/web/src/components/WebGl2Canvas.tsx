import { useEffect, useRef, useState } from "react";
import type { GraphicOverlayItem } from "@editah/core";

interface Props {
  aspectRatio: string;
  localVideoUrl: string | null;
  captionText: string;
  overlays: GraphicOverlayItem[];
  playheadSec: number;
  onTimeUpdateSec?: (sec: number) => void;
}

/**
 * WebGL2 baseline preview frame renderer with graceful 2D fallback (ADR-003 / ADR-012).
 * Draws the subtle brand gradient background on WebGL2 and composites HTML5 video + live overlays.
 */
export function WebGl2Canvas({
  aspectRatio,
  localVideoUrl,
  captionText,
  overlays,
  onTimeUpdateSec,
}: Props) {
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const [rendererMode, setRendererMode] = useState<"WebGL2" | "Canvas2D">("WebGL2");

  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2");
    if (!gl) {
      setRendererMode("Canvas2D");
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#0b0d12";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    setRendererMode("WebGL2");
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.067, 0.075, 0.094, 1.0); // #111318 Obsidian
    gl.clear(gl.COLOR_BUFFER_BIT);
  }, [aspectRatio]);

  const cssAspect =
    aspectRatio === "16:9"
      ? "16 / 9"
      : aspectRatio === "1:1"
        ? "1 / 1"
        : aspectRatio === "4:5"
          ? "4 / 5"
          : "9 / 16";

  return (
    <div className="relative mx-auto flex max-h-[420px] w-full items-center justify-center overflow-hidden rounded-xl border border-[var(--border)] bg-black" style={{ aspectRatio: cssAspect, maxWidth: aspectRatio === "16:9" ? "640px" : "270px" }}>
      <canvas
        ref={glCanvasRef}
        width={640}
        height={360}
        aria-hidden="true"
        className="absolute inset-0 h-full w-full"
      />
      {localVideoUrl ? (
        <video
          src={localVideoUrl}
          controls
          playsInline
          onTimeUpdate={(e) => onTimeUpdateSec?.((e.target as HTMLVideoElement).currentTime)}
          className="relative z-10 h-full w-full object-contain"
        />
      ) : (
        <div className="relative z-10 px-6 text-center text-xs text-zinc-400">
          Lampirkan file video/proxy lokal untuk preview di browser (tetap 100% lokal di perangkat Anda).
        </div>
      )}

      {overlays.map((ov) => (
        <div
          key={ov.id}
          className="pointer-events-none absolute z-20 rounded-full px-3 py-1 text-center font-bold"
          style={{
            left: `${50 + ov.x * 50}%`,
            top: `${50 + ov.y * 50}%`,
            width: `${ov.widthPct}%`,
            transform: "translate(-50%, -50%)",
            backgroundColor: ov.bgColor,
            color: ov.color,
            opacity: ov.opacity,
            fontSize: "12px",
          }}
        >
          {ov.text}
        </div>
      ))}

      {captionText.trim().length > 0 && (
        <div className="pointer-events-none absolute inset-x-3 bottom-12 z-20 text-center">
          <span className="inline-block rounded-md bg-black/75 px-2.5 py-1 text-xs font-extrabold uppercase text-amber-300">
            {captionText}
          </span>
        </div>
      )}

      <span className="pointer-events-none absolute top-2 right-2 z-20 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
        {rendererMode}
      </span>
    </div>
  );
}
