import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { computeParticlesAtTime, ParticleLayerItem } from "@editah/core";

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length !== 6) return [255, 255, 255];
  return [
    parseInt(clean.slice(0, 2), 16) || 255,
    parseInt(clean.slice(2, 4), 16) || 255,
    parseInt(clean.slice(4, 6), 16) || 255,
  ];
}

function blendPixel(
  buf: Buffer,
  rw: number,
  rh: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a01: number
): void {
  if (x < 0 || y < 0 || x >= rw || y >= rh || a01 <= 0.005) return;
  const idx = (y * rw + x) * 4;
  const dstA = buf[idx + 3] / 255;
  const srcA = Math.min(1, a01);
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0.0001) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function drawDisc(
  buf: Buffer,
  rw: number,
  rh: number,
  cx: number,
  cy: number,
  radius: number,
  r: number,
  g: number,
  b: number,
  alpha: number,
  softGlow: boolean,
  ringOnly: boolean
): void {
  const rad = Math.max(1.2, radius);
  const x0 = Math.max(0, Math.floor(cx - rad - 1));
  const x1 = Math.min(rw - 1, Math.ceil(cx + rad + 1));
  const y0 = Math.max(0, Math.floor(cy - rad - 1));
  const y1 = Math.min(rh - 1, Math.ceil(cy + rad + 1));
  const invRad = 1 / rad;

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > rad + 1) continue;
      let cov = 0;
      if (ringOnly) {
        const ringDelta = Math.abs(dist - rad * 0.85);
        const thickness = Math.max(1.1, rad * 0.16);
        if (ringDelta > thickness) continue;
        cov = Math.max(0, 1 - ringDelta / thickness);
      } else if (softGlow) {
        const norm = Math.min(1, dist * invRad);
        cov = (1 - norm) * (1 - norm);
      } else {
        cov = dist <= rad ? 1 : Math.max(0, 1 - (dist - rad));
      }
      blendPixel(buf, rw, rh, x, y, r, g, b, alpha * cov);
    }
  }
}

function drawStreak(
  buf: Buffer,
  rw: number,
  rh: number,
  cx: number,
  cy: number,
  vx: number,
  vy: number,
  r: number,
  g: number,
  b: number,
  alpha: number
): void {
  const steps = 10;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const px = Math.round(cx - vx * t);
    const py = Math.round(cy - vy * t);
    blendPixel(buf, rw, rh, px, py, r, g, b, alpha * (1 - t * 0.85));
  }
}

/**
 * Rasterizes a compact, seamless-loop RGBA particle overlay video (.mov qtrle argb)
 * using zero external dependencies (pure Node RGBA buffer piped into FFmpeg).
 */
export async function renderParticleLoopMov(params: {
  layer: ParticleLayerItem;
  width: number;
  height: number;
  fps: number;
  outPath: string;
  loopSec?: number;
}): Promise<boolean> {
  const { layer, width, height, fps, outPath, loopSec = 2.5 } = params;
  const safeFps = Math.max(12, Math.min(30, Math.round(fps || 24)));
  const safeLoop = Math.max(1, Math.min(4, loopSec));
  const totalFrames = Math.max(12, Math.round(safeFps * safeLoop));

  const shortTarget = 320;
  const minSide = Math.max(1, Math.min(width, height));
  const scale = Math.min(1, shortTarget / minSide);
  const rw = Math.max(64, Math.round((width * scale) / 2) * 2);
  const rh = Math.max(64, Math.round((height * scale) / 2) * 2);
  const minDim = Math.min(rw, rh);

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp.mov`;
  await fs.rm(tmpPath, { force: true }).catch(() => undefined);

  const frameBuf = Buffer.allocUnsafe(rw * rh * 4);

  try {
    await new Promise<void>((resolve, reject) => {
      const proc = spawn("ffmpeg", [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        `${rw}x${rh}`,
        "-r",
        String(safeFps),
        "-i",
        "pipe:0",
        "-c:v",
        "qtrle",
        "-pix_fmt",
        "argb",
        tmpPath,
      ]);

      let stderr = "";
      proc.stderr.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
      });
      proc.stdin.on("error", () => {
        // Ignore EPIPE; close handler surfaces real FFmpeg error
      });
      proc.on("error", reject);
      proc.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || `FFmpeg particle qtrle exited ${code}`));
      });

      const writeFrame = (idx: number): void => {
        if (idx >= totalFrames) {
          proc.stdin.end();
          return;
        }
        frameBuf.fill(0);
        const pts = computeParticlesAtTime(layer, idx / safeFps, safeLoop);
        for (const pt of pts) {
          const [r, g, b] = parseHexRgb(pt.color);
          const cx = pt.x01 * rw;
          const cy = pt.y01 * rh;
          const rad = Math.max(1.2, pt.radiusNorm * minDim);
          if (pt.shape === "streak") {
            drawStreak(bufSafe(frameBuf), rw, rh, cx, cy, pt.vxNorm * rw, pt.vyNorm * rh, r, g, b, pt.alpha);
          } else {
            drawDisc(
              frameBuf,
              rw,
              rh,
              cx,
              cy,
              rad,
              r,
              g,
              b,
              pt.alpha,
              pt.shape === "glow" || pt.shape === "spark",
              pt.shape === "ring"
            );
          }
        }
        const ok = proc.stdin.write(frameBuf);
        if (ok) {
          setImmediate(() => writeFrame(idx + 1));
        } else {
          proc.stdin.once("drain", () => writeFrame(idx + 1));
        }
      };

      writeFrame(0);
    });

    const st = await fs.stat(tmpPath);
    if (!st.isFile() || st.size < 256) {
      await fs.rm(tmpPath, { force: true }).catch(() => undefined);
      return false;
    }
    await fs.rename(tmpPath, outPath);
    return true;
  } catch {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    return false;
  }
}

function bufSafe(b: Buffer): Buffer {
  return b;
}
