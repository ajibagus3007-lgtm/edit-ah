import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { MaskPoint, PolygonMaskConfig } from "@editah/core";

function isPointInPolygon(x: number, y: number, pts: MaskPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Rasterizes a normalized PolygonMaskConfig (0..1 vertices) into a grayscale PNG
 * suitable for FFmpeg `alphamerge`. Uses pure Node scanline ray casting + FFmpeg gblur feather.
 */
export async function renderPolygonMaskPng(params: {
  mask: PolygonMaskConfig;
  width: number;
  height: number;
  outPath: string;
}): Promise<boolean> {
  const { mask, width, height, outPath } = params;
  if (!mask.enabled || !mask.points || mask.points.length < 3) return false;

  const shortCap = 480;
  const minSide = Math.max(1, Math.min(width, height));
  const scale = Math.min(1, shortCap / minSide);
  const rw = Math.max(32, Math.round((width * scale) / 2) * 2);
  const rh = Math.max(32, Math.round((height * scale) / 2) * 2);

  const gray = Buffer.allocUnsafe(rw * rh);
  const inv = Boolean(mask.inverted);

  for (let y = 0; y < rh; y++) {
    const ny = (y + 0.5) / rh;
    for (let x = 0; x < rw; x++) {
      const nx = (x + 0.5) / rw;
      const inside = isPointInPolygon(nx, ny, mask.points);
      const val = inside ? 255 : 0;
      gray[y * rw + x] = inv ? 255 - val : val;
    }
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp.png`;
  await fs.rm(tmpPath, { force: true }).catch(() => undefined);

  const sigma = Math.min(20, Math.max(0, (mask.featherPx || 0) * scale * 0.6));
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "gray",
    "-s",
    `${rw}x${rh}`,
    "-i",
    "pipe:0",
    ...(sigma >= 0.4 ? ["-vf", `gblur=sigma=${sigma.toFixed(2)}`] : []),
    "-frames:v",
    "1",
    tmpPath,
  ];

  try {
    await new Promise<void>((resolve, reject) => {
      const proc = spawn("ffmpeg", args);
      let stderr = "";
      proc.stderr.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
      });
      proc.stdin.on("error", () => {
        // Ignore EPIPE; close handler surfaces exact error
      });
      proc.on("error", reject);
      proc.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || `FFmpeg mask rasterize exited ${code}`));
      });
      proc.stdin.end(gray);
    });

    const st = await fs.stat(tmpPath);
    if (!st.isFile() || st.size < 64) {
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
