import { useEffect, useRef } from "react";
import { webAudioEngine } from "../audio/webAudioEngine";
import { useEditorStore } from "../store/useEditorStore";

const SCALE_MARKS = [0, -6, -12, -24, -36];

function dbToNorm(db: number): number {
  const safe = Math.max(-60, Math.min(0, Number.isFinite(db) ? db : -60));
  return (safe + 60) / 60;
}

/**
 * Vertical master audio peak meter docked on the right edge of the timeline.
 * Updates imperatively inside rAF only during playback (zero React re-renders per frame).
 */
export function MasterPeakMeter() {
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLButtonElement>(null);
  const dbLabelRef = useRef<HTMLSpanElement>(null);
  const peakHoldRef = useRef(-60);
  const clippedRef = useRef(false);

  const resetClip = () => {
    clippedRef.current = false;
    peakHoldRef.current = -60;
    if (overRef.current) {
      overRef.current.style.backgroundColor = "transparent";
      overRef.current.style.color = "var(--text-muted)";
      overRef.current.style.borderColor = "var(--border)";
    }
    if (dbLabelRef.current) {
      dbLabelRef.current.textContent = "-inf";
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const drawMeter = (peakDb: number) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Background track
      ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
      ctx.fillRect(0, 0, w, h);

      const level = dbToNorm(peakDb);
      const fillH = Math.round(level * h);

      if (fillH > 0) {
        const grad = ctx.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, "#22c55e");
        grad.addColorStop(0.75, "#22c55e");
        grad.addColorStop(0.84, "#FFB703");
        grad.addColorStop(0.96, "#ef4444");
        grad.addColorStop(1, "#ef4444");
        ctx.fillStyle = grad;
        ctx.fillRect(0, h - fillH, w, fillH);
      }

      // Peak-hold line
      const holdLevel = dbToNorm(peakHoldRef.current);
      if (holdLevel > 0.02) {
        const hy = Math.max(0, Math.min(h - 2, Math.round(h - holdLevel * h)));
        ctx.fillStyle = peakHoldRef.current >= -1 ? "#ef4444" : "#FFFDF9";
        ctx.fillRect(0, hy, w, 2);
      }

      // Subtle tick marks for 0, -6, -12, -24, -36
      ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
      for (const mark of SCALE_MARKS) {
        const my = Math.round(h - dbToNorm(mark) * h);
        ctx.fillRect(0, my, w, 1);
      }
    };

    if (!isPlaying) {
      drawMeter(-60);
      if (dbLabelRef.current && !clippedRef.current) {
        dbLabelRef.current.textContent = "-inf";
      }
      return;
    }

    let rafId = 0;
    const tick = () => {
      const selectedTrackId = useEditorStore.getState().selectedAudioTrackId;
      const { peakDb } = webAudioEngine.getTelemetry(selectedTrackId);
      if (peakDb > peakHoldRef.current) {
        peakHoldRef.current = peakDb;
      } else {
        peakHoldRef.current = Math.max(peakDb, peakHoldRef.current - 0.35);
      }
      if (peakDb >= -0.3) {
        clippedRef.current = true;
      }

      drawMeter(peakDb);

      if (overRef.current) {
        if (clippedRef.current) {
          overRef.current.style.backgroundColor = "#ef4444";
          overRef.current.style.color = "#FFFFFF";
          overRef.current.style.borderColor = "#ef4444";
        } else {
          overRef.current.style.backgroundColor = "transparent";
          overRef.current.style.color = "var(--text-muted)";
          overRef.current.style.borderColor = "var(--border)";
        }
      }
      if (dbLabelRef.current) {
        dbLabelRef.current.textContent =
          peakDb <= -59 ? "-inf" : peakDb.toFixed(1);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  return (
    <div
      data-testid="master-peak-meter"
      aria-label="Master audio peak meter"
      className="flex w-10 shrink-0 flex-col items-center gap-1 border-l py-1.5 px-1 select-none"
      style={{
        backgroundColor: "var(--bg-panel)",
        borderColor: "var(--border)",
      }}
    >
      <button
        ref={overRef}
        type="button"
        onClick={resetClip}
        title="Indikator clip (klik untuk reset)"
        className="w-full rounded border py-0.5 text-center font-mono text-[8px] font-bold leading-none transition-colors"
        style={{
          borderColor: "var(--border)",
          color: "var(--text-muted)",
        }}
      >
        OVER
      </button>

      <div className="relative flex flex-1 w-full items-stretch justify-center gap-1 min-h-0">
        <canvas
          ref={canvasRef}
          width={10}
          height={180}
          className="h-full w-2.5 rounded-sm"
        />
        <div
          className="flex flex-col justify-between py-0.5 font-mono text-[7px] leading-none tabular-nums"
          style={{ color: "var(--text-muted)" }}
        >
          {SCALE_MARKS.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
      </div>

      <span
        ref={dbLabelRef}
        className="font-mono text-[8px] font-semibold leading-none tabular-nums"
        style={{ color: "var(--text-secondary)" }}
      >
        -inf
      </span>
    </div>
  );
}
