import {
  computeParticlesAtTime,
  getSpectrumPresetById,
  ParticleLayerItem,
  SpectrumLayerItem,
  ticksToSeconds,
} from "@editah/core";

function sampleEnergy(
  fftBins: Uint8Array,
  idx: number,
  total: number,
  timeSec: number,
  isPlaying: boolean,
  sensitivity: number
): number {
  let raw = 0;
  if (isPlaying && fftBins.length > 4) {
    const binIdx = Math.min(
      fftBins.length - 1,
      Math.floor((idx / Math.max(1, total)) * fftBins.length * 0.65)
    );
    raw = fftBins[binIdx] / 255;
  }
  if (raw < 0.04) {
    // Graceful rhythmic idle preview when paused or silent so style placement stays clear
    raw =
      0.22 +
      0.42 * Math.abs(Math.sin(timeSec * 3.1 + idx * 0.42)) *
        (0.65 + 0.35 * Math.cos(timeSec * 1.7 + idx * 0.19));
  }
  return Math.min(1, Math.max(0.05, raw * sensitivity));
}

export function drawSpectrumLayersOnCanvas(
  ctx: CanvasRenderingContext2D,
  layers: SpectrumLayerItem[],
  playheadTicks: number,
  isPlaying: boolean,
  fftBins: Uint8Array,
  cw: number,
  ch: number,
  getLogoImg?: (assetId: string) => HTMLImageElement | null
): void {
  for (const layer of layers) {
    const localSec = Math.max(0, ticksToSeconds(playheadTicks - layer.startTicks));
    const preset = getSpectrumPresetById(layer.presetId);
    const style = preset?.style ?? "bars";
    const sw = (layer.widthPct / 100) * cw;
    const sh = (layer.heightPct / 100) * ch;
    const cx = cw * (0.5 + layer.x * 0.5);
    const cy = ch * (0.5 + layer.y * 0.5);
    const left = cx - sw / 2;
    const top = cy - sh / 2;
    const n = Math.max(12, Math.min(64, layer.barCount || 32));
    const sens = layer.sensitivity || 1;
    const c1 = layer.primaryColor || preset?.primaryColor || "#2DD4BF";
    const c2 = layer.secondaryColor || preset?.secondaryColor || "#38BDF8";

    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0.1, layer.opacity ?? 0.95));

    const grad = ctx.createLinearGradient(left, top + sh, left + sw, top);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.strokeStyle = grad;

    const isCircular =
      style === "radial" ||
      style === "halo" ||
      style === "orbit" ||
      style === "starburst" ||
      style === "vinyl" ||
      style === "scope";

    if (isCircular) {
      const baseR = Math.min(sw, sh) * 0.28;
      if (style === "orbit") {
        ctx.lineWidth = Math.max(1.5, baseR * 0.06);
        for (let rIdx = 0; rIdx < 3; rIdx++) {
          const e = sampleEnergy(fftBins, rIdx * 6, n, localSec, isPlaying, sens);
          ctx.beginPath();
          ctx.ellipse(
            cx,
            cy,
            baseR * (0.95 + rIdx * 0.28 + e * 0.25),
            baseR * (0.62 + rIdx * 0.22 + e * 0.18),
            localSec * (rIdx % 2 === 0 ? 0.6 : -0.5) + rIdx,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }
      } else if (style === "vinyl") {
        ctx.fillStyle = "#111318";
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = c1;
        ctx.lineWidth = 1.2;
        for (let g = 0.6; g <= 1.35; g += 0.18) {
          ctx.beginPath();
          ctx.arc(cx, cy, baseR * g, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = c2;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(
          cx,
          cy,
          baseR * 1.5 + sampleEnergy(fftBins, 2, n, localSec, isPlaying, sens) * baseR * 0.28,
          localSec * 2,
          localSec * 2 + Math.PI * 1.4
        );
        ctx.stroke();
      } else if (style === "halo") {
        for (let k = 0; k < 2; k++) {
          const e = sampleEnergy(fftBins, k * 8, n, localSec, isPlaying, sens);
          ctx.lineWidth = Math.max(2, baseR * 0.12 * (1 - k * 0.35));
          ctx.beginPath();
          ctx.arc(cx, cy, baseR * (1 + k * 0.28 + e * 0.35), 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (style === "scope") {
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2;
          const e = sampleEnergy(fftBins, i % n, n, localSec, isPlaying, sens);
          const rr = baseR * (0.65 + e * 0.72);
          const px = cx + Math.cos(a * 2 + localSec) * rr;
          const py = cy + Math.sin(a * 3 - localSec) * rr;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      } else {
        // radial / starburst
        const barW = Math.max(2, (Math.PI * 2 * baseR) / (n * 1.7));
        ctx.lineWidth = barW;
        ctx.lineCap = "round";
        for (let i = 0; i < n; i++) {
          const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
          const e = sampleEnergy(fftBins, i, n, localSec, isPlaying, sens);
          const outerR = baseR * (1.05 + e * (style === "starburst" ? 1.15 : 0.75));
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * baseR, cy + Math.sin(angle) * baseR);
          ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
          ctx.stroke();
        }
      }

      if (layer.centerLogoAssetId && getLogoImg) {
        const img = getLogoImg(layer.centerLogoAssetId);
        if (img && img.complete && img.naturalWidth > 0) {
          const logoR = baseR * 0.85;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, logoR, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(img, cx - logoR, cy - logoR, logoR * 2, logoR * 2);
          ctx.restore();
        }
      }
    } else if (style === "wave" || style === "dual-wave" || style === "ribbon") {
      const passes = style === "dual-wave" ? 2 : 1;
      for (let p = 0; p < passes; p++) {
        ctx.strokeStyle = p === 0 ? c1 : c2;
        ctx.lineWidth = style === "ribbon" ? Math.max(3, sh * 0.14) : 2.4;
        ctx.beginPath();
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const e = sampleEnergy(fftBins, i, n, localSec + p * 0.4, isPlaying, sens);
          const waveY = Math.sin(t * Math.PI * 4 + localSec * (p === 0 ? 5 : -4)) * e * sh * 0.44;
          const px = left + t * sw;
          const py = cy + waveY;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    } else if (style === "area") {
      ctx.beginPath();
      ctx.moveTo(left, top + sh);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const e = sampleEnergy(fftBins, i, n, localSec, isPlaying, sens);
        ctx.lineTo(left + t * sw, top + sh - e * sh * 0.92);
      }
      ctx.lineTo(left + sw, top + sh);
      ctx.closePath();
      ctx.fill();
    } else if (style === "arc") {
      const rArc = Math.min(sw * 0.42, sh * 0.85);
      ctx.lineWidth = Math.max(2, (Math.PI * rArc) / (n * 1.9));
      ctx.lineCap = "round";
      for (let i = 0; i < n; i++) {
        const a = Math.PI + (i / Math.max(1, n - 1)) * Math.PI;
        const e = sampleEnergy(fftBins, i, n, localSec, isPlaying, sens);
        const r2 = rArc + e * sh * 0.45;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rArc * 0.65, cy + sh * 0.25 + Math.sin(a) * rArc * 0.65);
        ctx.lineTo(cx + Math.cos(a) * r2 * 0.82, cy + sh * 0.25 + Math.sin(a) * r2 * 0.82);
        ctx.stroke();
      }
    } else {
      // bars, mirror-bars, led-dots, reflect, center-peak
      const step = sw / n;
      const bw = Math.max(2, step * 0.64);
      for (let i = 0; i < n; i++) {
        const eIdx = style === "center-peak" ? Math.abs(i - n / 2) : i;
        const e = sampleEnergy(fftBins, eIdx, n, localSec, isPlaying, sens);
        const bh = Math.max(3, e * sh * 0.92);
        const bx = left + i * step + (step - bw) / 2;

        if (style === "mirror-bars" || style === "center-peak") {
          ctx.fillRect(bx, cy - bh / 2, bw, bh);
        } else if (style === "reflect") {
          const mainH = bh * 0.65;
          ctx.fillRect(bx, cy - mainH, bw, mainH);
          ctx.save();
          ctx.globalAlpha *= 0.35;
          ctx.fillRect(bx, cy + 2, bw, mainH * 0.55);
          ctx.restore();
        } else if (style === "led-dots") {
          const dots = Math.max(1, Math.round(e * 8));
          const dotH = Math.max(2, sh / 11);
          for (let d = 0; d < dots; d++) {
            ctx.fillRect(bx, top + sh - (d + 1) * (dotH + 2), bw, dotH);
          }
        } else {
          ctx.fillRect(bx, top + sh - bh, bw, bh);
        }
      }
    }

    ctx.restore();
  }
}

export function drawParticleLayersOnCanvas(
  ctx: CanvasRenderingContext2D,
  layers: ParticleLayerItem[],
  playheadTicks: number,
  cw: number,
  ch: number
): void {
  const minDim = Math.min(cw, ch);
  for (const layer of layers) {
    const localSec = Math.max(0, ticksToSeconds(playheadTicks - layer.startTicks));
    const pts = computeParticlesAtTime(layer, localSec, 2.5);
    for (const pt of pts) {
      const px = pt.x01 * cw;
      const py = pt.y01 * ch;
      const r = Math.max(1.2, pt.radiusNorm * minDim);

      ctx.save();
      ctx.globalAlpha = pt.alpha;
      ctx.fillStyle = pt.color;
      ctx.strokeStyle = pt.color;

      if (pt.shape === "streak") {
        ctx.lineWidth = Math.max(1, r * 0.55);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - pt.vxNorm * cw, py - pt.vyNorm * ch);
        ctx.stroke();
      } else if (pt.shape === "ring") {
        ctx.lineWidth = Math.max(1.2, r * 0.16);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.shape === "rect") {
        ctx.translate(px, py);
        ctx.rotate(pt.rotationRad);
        ctx.fillRect(-r, -r * 0.55, r * 2, r * 1.1);
      } else if (pt.shape === "star") {
        ctx.translate(px, py);
        ctx.rotate(pt.rotationRad);
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2;
          ctx.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 1.35);
          ctx.lineTo(Math.cos(a + Math.PI / 4) * r * 0.38, Math.sin(a + Math.PI / 4) * r * 0.38);
        }
        ctx.closePath();
        ctx.fill();
      } else if (pt.shape === "heart") {
        ctx.translate(px, py);
        ctx.beginPath();
        ctx.moveTo(0, r * 0.7);
        ctx.bezierCurveTo(-r * 1.2, -r * 0.1, -r * 0.8, -r * 1.2, 0, -r * 0.45);
        ctx.bezierCurveTo(r * 0.8, -r * 1.2, r * 1.2, -r * 0.1, 0, r * 0.7);
        ctx.fill();
      } else if (pt.shape === "petal") {
        ctx.translate(px, py);
        ctx.rotate(pt.rotationRad);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.25, r * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.shape === "glow" || pt.shape === "spark") {
        const g = ctx.createRadialGradient(px, py, 0, px, py, r * 1.6);
        g.addColorStop(0, pt.color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r * 1.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }
}
