import type { MotionBrollTemplate } from "@editah/core";

export interface MotionBrollPayload {
  headline: string;
  subtext: string;
  metric: string;
  items: string[];
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = (text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  lines.push(line);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rr);
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  tpl: MotionBrollTemplate,
  p: number,
  w: number,
  h: number
): void {
  const { palette, layoutVariant } = tpl;
  const grad = ctx.createLinearGradient(0, 0, w * (0.4 + 0.6 * (layoutVariant % 2)), h);
  grad.addColorStop(0, palette.bg);
  grad.addColorStop(1, palette.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle animated ambient glow orb
  const orbX = w * (0.25 + 0.5 * ((layoutVariant * 3) % 5) / 4 + Math.sin(p * Math.PI * 2) * 0.04);
  const orbY = h * (0.3 + 0.4 * ((layoutVariant * 2) % 3) / 2);
  const rad = Math.max(w, h) * 0.55;
  const glow = ctx.createRadialGradient(orbX, orbY, 0, orbX, orbY, rad);
  glow.addColorStop(0, `${palette.primary}33`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural grid for alternating variants
  if (layoutVariant % 3 === 0) {
    ctx.strokeStyle = `${palette.text}10`;
    ctx.lineWidth = 1;
    const step = Math.round(Math.min(w, h) / 10);
    const drift = (p * step * 0.5) % step;
    for (let x = drift; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = drift; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (layoutVariant % 3 === 1) {
    // Diagonal accent stripes
    ctx.strokeStyle = `${palette.accent}12`;
    ctx.lineWidth = 2;
    const gap = Math.round(Math.min(w, h) / 7);
    for (let i = -h; i < w + h; i += gap) {
      ctx.beginPath();
      ctx.moveTo(i + p * 20, 0);
      ctx.lineTo(i - h * 0.45 + p * 20, h);
      ctx.stroke();
    }
  }
}

function applyEntryMotion(
  ctx: CanvasRenderingContext2D,
  tpl: MotionBrollTemplate,
  p: number,
  w: number,
  h: number
): void {
  const enter = clamp01(p * 3.2);
  const exit = p > 0.88 ? clamp01((1 - p) / 0.12) : 1;
  ctx.globalAlpha = easeOutCubic(enter) * easeOutCubic(exit);

  if (tpl.motionStyle === "slide-up") {
    ctx.translate(0, (1 - easeOutCubic(enter)) * h * 0.08);
  } else if (tpl.motionStyle === "pop-spring") {
    const s = 0.84 + 0.16 * easeOutBack(enter);
    ctx.translate(w / 2, h / 2);
    ctx.scale(s, s);
    ctx.translate(-w / 2, -h / 2);
  } else if (tpl.motionStyle === "zoom-drift") {
    const s = 0.94 + 0.08 * p;
    ctx.translate(w / 2, h / 2);
    ctx.scale(s, s);
    ctx.translate(-w / 2, -h / 2);
  } else if (tpl.motionStyle === "glitch-snap") {
    const jitter = p < 0.18 ? Math.sin(p * 140) * w * 0.018 : 0;
    ctx.translate(jitter, 0);
  } else if (tpl.motionStyle === "wipe-reveal") {
    const clipW = w * easeOutCubic(clamp01(p * 2.8));
    ctx.beginPath();
    ctx.rect(0, 0, clipW, h);
    ctx.clip();
  }
}

function extractNumericTarget(metric: string): { prefix: string; num: number; suffix: string } {
  const m = (metric || "").match(/^([^0-9-]*)(-?\d+(?:[.,]\d+)?)(.*)$/);
  if (!m) return { prefix: "", num: 320, suffix: "%" };
  return {
    prefix: m[1] || "",
    num: parseFloat(m[2].replace(",", ".")) || 100,
    suffix: m[3] || "",
  };
}

/**
 * Renders one deterministic frame (progress01 in [0..1]) for any of the 120 Motion B-Roll templates.
 */
export function renderMotionBrollFrame(
  ctx: CanvasRenderingContext2D,
  tpl: MotionBrollTemplate,
  payload: MotionBrollPayload,
  progress01: number,
  w: number,
  h: number
): void {
  const p = clamp01(progress01);
  const { palette } = tpl;
  const minDim = Math.min(w, h);
  const variant = tpl.layoutVariant % 4;

  const headline = payload.headline || tpl.defaultHeadline;
  const subtext = payload.subtext || tpl.defaultSubtext;
  const metric = payload.metric || tpl.defaultMetric;
  const items = payload.items && payload.items.length > 0 ? payload.items : tpl.defaultItems;

  ctx.save();
  drawBackdrop(ctx, tpl, p, w, h);
  applyEntryMotion(ctx, tpl, p, w, h);

  const pad = Math.round(minDim * 0.09);
  const innerW = w - pad * 2;
  const fontBase = `"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif`;
  const fontDisp = `"Fredoka", "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif`;
  const fontMono = `"JetBrains Mono", Consolas, monospace`;

  const drawTextLines = (
    lines: string[],
    x: number,
    startY: number,
    lineH: number,
    align: CanvasTextAlign = "left"
  ) => {
    ctx.textAlign = align;
    lines.forEach((ln, idx) => ctx.fillText(ln, x, startY + idx * lineH));
  };

  switch (tpl.category) {
    case "kinetic-quote": {
      // Giant quotation mark
      ctx.fillStyle = `${palette.primary}44`;
      ctx.font = `800 ${Math.round(minDim * 0.24)}px ${fontDisp}`;
      ctx.textAlign = variant === 2 ? "center" : "left";
      ctx.fillText("“", variant === 2 ? w / 2 : pad, h * 0.3);

      // Animated highlight bar sweep behind headline
      const fontSize = Math.round(minDim * 0.088);
      ctx.font = `800 ${fontSize}px ${fontDisp}`;
      const lines = wrapText(ctx, headline, innerW * 0.92, 3);
      const startY = h * 0.42;
      const lineH = fontSize * 1.24;

      const sweepP = easeOutCubic(clamp01((p - 0.12) * 2.2));
      ctx.fillStyle = `${palette.primary}CC`;
      const hlW = Math.min(innerW * 0.85, ctx.measureText(lines[0] || "").width + 22) * sweepP;
      const hlX = variant === 2 ? w / 2 - hlW / 2 : pad - 6;
      drawRoundedRect(ctx, hlX, startY - fontSize * 0.82, Math.max(2, hlW), fontSize * 1.02, 8);
      ctx.fill();

      // Word reveal for type-reveal style
      const visibleLines =
        tpl.motionStyle === "type-reveal"
          ? (() => {
              const total = headline.length;
              const shown = Math.max(1, Math.round(total * clamp01(p * 2.1)));
              return wrapText(ctx, headline.slice(0, shown), innerW * 0.92, 3);
            })()
          : lines;

      ctx.fillStyle = palette.text;
      drawTextLines(visibleLines, variant === 2 ? w / 2 : pad, startY, lineH, variant === 2 ? "center" : "left");

      // Subtext pill
      ctx.font = `600 ${Math.round(minDim * 0.036)}px ${fontBase}`;
      ctx.fillStyle = palette.muted;
      ctx.textAlign = variant === 2 ? "center" : "left";
      ctx.fillText(subtext.toUpperCase(), variant === 2 ? w / 2 : pad, startY + lines.length * lineH + minDim * 0.05);
      break;
    }

    case "data-chart": {
      const target = extractNumericTarget(metric);
      const countP = easeOutCubic(clamp01(p * 1.8));
      const curVal = target.num * countP;
      const displayVal = `${target.prefix}${Number.isInteger(target.num) ? Math.round(curVal) : curVal.toFixed(1)}${target.suffix}`;

      if (variant === 2) {
        // Donut progress ring
        const cx = w / 2;
        const cy = h * 0.42;
        const r = minDim * 0.25;
        ctx.lineWidth = Math.round(minDim * 0.048);
        ctx.strokeStyle = `${palette.text}22`;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = palette.primary;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.78 * countP);
        ctx.stroke();

        ctx.fillStyle = palette.text;
        ctx.font = `800 ${Math.round(minDim * 0.11)}px ${fontMono}`;
        ctx.textAlign = "center";
        ctx.fillText(displayVal, cx, cy + minDim * 0.035);
      } else {
        // Metric header
        ctx.fillStyle = palette.primary;
        ctx.font = `800 ${Math.round(minDim * 0.15)}px ${fontMono}`;
        ctx.textAlign = "left";
        ctx.fillText(displayVal, pad, h * 0.27);

        // Rising bars card
        const cardY = h * 0.36;
        const cardH = h * 0.34;
        ctx.fillStyle = `${palette.surface}EE`;
        drawRoundedRect(ctx, pad, cardY, innerW, cardH, 16);
        ctx.fill();

        const barCount = Math.max(3, Math.min(5, items.length || 4));
        const values = [0.3, 0.52, 0.76, 1.0, 0.88];
        const barGap = innerW * 0.06;
        const barW = (innerW - barGap * (barCount + 1)) / barCount;
        for (let i = 0; i < barCount; i++) {
          const barP = easeOutBack(clamp01((p - i * 0.08) * 2.2));
          const maxBarH = cardH * 0.7;
          const bh = Math.max(6, maxBarH * values[i % values.length] * barP);
          const bx = pad + barGap + i * (barW + barGap);
          const by = cardY + cardH * 0.82 - bh;
          ctx.fillStyle = i === barCount - 1 ? palette.primary : palette.accent;
          drawRoundedRect(ctx, bx, by, barW, bh, 8);
          ctx.fill();

          ctx.fillStyle = palette.muted;
          ctx.font = `600 ${Math.round(minDim * 0.03)}px ${fontBase}`;
          ctx.textAlign = "center";
          ctx.fillText((items[i] || `P${i + 1}`).slice(0, 8), bx + barW / 2, cardY + cardH * 0.94);
        }
      }

      ctx.fillStyle = palette.text;
      ctx.font = `700 ${Math.round(minDim * 0.06)}px ${fontDisp}`;
      ctx.textAlign = variant === 2 ? "center" : "left";
      ctx.fillText(wrapText(ctx, headline, innerW, 1)[0] || headline, variant === 2 ? w / 2 : pad, h * 0.79);
      ctx.fillStyle = palette.muted;
      ctx.font = `500 ${Math.round(minDim * 0.034)}px ${fontBase}`;
      ctx.fillText(subtext, variant === 2 ? w / 2 : pad, h * 0.85);
      break;
    }

    case "ui-mockup": {
      if (variant === 2) {
        // Animated search bar typing
        const barH = Math.round(minDim * 0.12);
        const barY = h * 0.42;
        ctx.fillStyle = palette.surface;
        ctx.strokeStyle = palette.primary;
        ctx.lineWidth = 3;
        drawRoundedRect(ctx, pad, barY, innerW, barH, barH / 2);
        ctx.fill();
        ctx.stroke();

        const chars = Math.max(1, Math.round(headline.length * clamp01(p * 1.9)));
        const cursor = Math.floor(p * 10) % 2 === 0 ? "|" : "";
        ctx.fillStyle = palette.text;
        ctx.font = `600 ${Math.round(minDim * 0.045)}px ${fontBase}`;
        ctx.textAlign = "left";
        ctx.fillText(`${headline.slice(0, chars)}${cursor}`, pad + 24, barY + barH * 0.6);

        ctx.fillStyle = palette.primary;
        ctx.font = `700 ${Math.round(minDim * 0.036)}px ${fontBase}`;
        ctx.fillText(`🔍  ${subtext}`, pad + 10, barY - minDim * 0.04);
      } else {
        // Stacked chat / notification bubbles
        const bubbles = [headline, ...items.slice(0, 2)];
        const startY = h * 0.28;
        bubbles.forEach((msg, idx) => {
          const bp = easeOutBack(clamp01((p - idx * 0.16) * 2.6));
          if (bp <= 0.01) return;
          const isRight = idx % 2 === 1;
          const bw = innerW * 0.84;
          const bh = Math.round(minDim * 0.15);
          const bx = isRight ? w - pad - bw : pad;
          const by = startY + idx * (bh + minDim * 0.035) + (1 - bp) * 24;

          ctx.save();
          ctx.globalAlpha *= bp;
          ctx.fillStyle = isRight ? palette.primary : palette.surface;
          drawRoundedRect(ctx, bx, by, bw, bh, 16);
          ctx.fill();

          ctx.fillStyle = isRight ? palette.bg : palette.text;
          ctx.font = `700 ${Math.round(minDim * 0.04)}px ${fontBase}`;
          ctx.textAlign = "left";
          const line = wrapText(ctx, msg, bw - 32, 2);
          drawTextLines(line, bx + 18, by + bh * 0.48, minDim * 0.048, "left");
          ctx.restore();
        });

        ctx.fillStyle = palette.muted;
        ctx.font = `600 ${Math.round(minDim * 0.032)}px ${fontMono}`;
        ctx.textAlign = "center";
        ctx.fillText(`${metric}  •  ${subtext}`, w / 2, h * 0.84);
      }
      break;
    }

    case "checklist-framework": {
      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${Math.round(minDim * 0.036)}px ${fontMono}`;
      ctx.textAlign = "left";
      ctx.fillText(metric, pad, h * 0.22);

      ctx.fillStyle = palette.text;
      ctx.font = `800 ${Math.round(minDim * 0.072)}px ${fontDisp}`;
      const hLines = wrapText(ctx, headline, innerW, 2);
      drawTextLines(hLines, pad, h * 0.3, minDim * 0.085, "left");

      const rowStartY = h * 0.45;
      const rowH = Math.round(minDim * 0.125);
      items.slice(0, 3).forEach((item, idx) => {
        const rp = easeOutCubic(clamp01((p - idx * 0.14) * 2.6));
        const ry = rowStartY + idx * (rowH + minDim * 0.032);
        const rx = pad + (1 - rp) * 32;

        ctx.save();
        ctx.globalAlpha *= rp;
        ctx.fillStyle = palette.surface;
        drawRoundedRect(ctx, rx, ry, innerW, rowH, 14);
        ctx.fill();

        // Check badge
        const badgeR = rowH * 0.26;
        ctx.fillStyle = palette.primary;
        ctx.beginPath();
        ctx.arc(rx + rowH * 0.5, ry + rowH / 2, badgeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.bg;
        ctx.font = `800 ${Math.round(rowH * 0.34)}px ${fontBase}`;
        ctx.textAlign = "center";
        ctx.fillText("✓", rx + rowH * 0.5, ry + rowH * 0.62);

        ctx.fillStyle = palette.text;
        ctx.font = `700 ${Math.round(minDim * 0.042)}px ${fontBase}`;
        ctx.textAlign = "left";
        ctx.fillText(wrapText(ctx, item, innerW - rowH * 1.15, 1)[0] || item, rx + rowH * 0.95, ry + rowH * 0.6);
        ctx.restore();
      });
      break;
    }

    case "callout-annotation": {
      ctx.save();
      const angle = variant === 0 ? -0.05 : variant === 1 ? 0.04 : 0;
      ctx.translate(w / 2, h / 2);
      ctx.rotate(angle);
      ctx.translate(-w / 2, -h / 2);

      // Bold focus card
      const cardH = h * 0.34;
      const cardY = h * 0.33;
      ctx.fillStyle = palette.surface;
      ctx.strokeStyle = palette.primary;
      ctx.lineWidth = Math.max(4, Math.round(minDim * 0.012));
      drawRoundedRect(ctx, pad, cardY, innerW, cardH, 18);
      ctx.fill();
      ctx.stroke();

      // Header pill badge
      const pillW = innerW * 0.44;
      const pillH = Math.round(minDim * 0.085);
      ctx.fillStyle = palette.primary;
      drawRoundedRect(ctx, pad + 20, cardY - pillH / 2, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.fillStyle = palette.bg;
      ctx.font = `800 ${Math.round(minDim * 0.036)}px ${fontMono}`;
      ctx.textAlign = "center";
      ctx.fillText(metric, pad + 20 + pillW / 2, cardY + pillH * 0.14);

      ctx.fillStyle = palette.text;
      ctx.font = `800 ${Math.round(minDim * 0.075)}px ${fontDisp}`;
      ctx.textAlign = "left";
      drawTextLines(wrapText(ctx, headline, innerW - 44, 2), pad + 24, cardY + cardH * 0.46, minDim * 0.088);

      ctx.fillStyle = palette.muted;
      ctx.font = `600 ${Math.round(minDim * 0.035)}px ${fontBase}`;
      ctx.fillText(subtext, pad + 24, cardY + cardH * 0.82);
      ctx.restore();
      break;
    }

    case "chapter-title": {
      if (variant === 0) {
        // Cinematic letterbox bars
        const barH = h * 0.14 * easeOutCubic(clamp01(p * 3));
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, w, barH);
        ctx.fillRect(0, h - barH, w, barH);
      }

      // Giant ghost numeral behind title
      ctx.fillStyle = `${palette.primary}26`;
      ctx.font = `800 ${Math.round(minDim * 0.42)}px ${fontDisp}`;
      ctx.textAlign = "center";
      ctx.fillText(metric.replace(/\D/g, "") || "01", w / 2, h * 0.56);

      ctx.fillStyle = palette.primary;
      ctx.font = `700 ${Math.round(minDim * 0.038)}px ${fontMono}`;
      ctx.fillText(metric, w / 2, h * 0.37);

      ctx.fillStyle = palette.text;
      ctx.font = `800 ${Math.round(minDim * 0.095)}px ${fontDisp}`;
      drawTextLines(wrapText(ctx, headline, innerW, 2), w / 2, h * 0.5, minDim * 0.11, "center");

      const ruleW = innerW * 0.5 * easeOutCubic(clamp01(p * 2.5));
      ctx.fillStyle = palette.accent;
      ctx.fillRect(w / 2 - ruleW / 2, h * 0.64, ruleW, 4);

      ctx.fillStyle = palette.muted;
      ctx.font = `600 ${Math.round(minDim * 0.036)}px ${fontBase}`;
      ctx.fillText(subtext, w / 2, h * 0.71);
      break;
    }

    case "abstract-bg": {
      // Equalizer / concentric pulsing geometry
      const cx = w / 2;
      const cy = h * 0.45;
      if (variant % 2 === 0) {
        for (let rIdx = 1; rIdx <= 4; rIdx++) {
          const rad = minDim * (0.1 + rIdx * 0.08 + Math.sin(p * Math.PI * 2 + rIdx) * 0.025);
          ctx.strokeStyle = rIdx % 2 === 0 ? `${palette.primary}66` : `${palette.accent}55`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        const bars = 12;
        const bw = (innerW / bars) * 0.65;
        const gap = (innerW / bars) * 0.35;
        for (let i = 0; i < bars; i++) {
          const amp = 0.25 + 0.75 * Math.abs(Math.sin(p * Math.PI * 3 + i * 0.7));
          const bh = minDim * 0.35 * amp;
          const bx = pad + i * (bw + gap);
          ctx.fillStyle = i % 2 === 0 ? palette.primary : palette.accent;
          drawRoundedRect(ctx, bx, cy - bh / 2, bw, bh, 6);
          ctx.fill();
        }
      }

      ctx.fillStyle = palette.text;
      ctx.font = `800 ${Math.round(minDim * 0.088)}px ${fontDisp}`;
      ctx.textAlign = "center";
      ctx.fillText(wrapText(ctx, headline, innerW, 2)[0] || headline, cx, h * 0.78);
      ctx.fillStyle = palette.muted;
      ctx.font = `600 ${Math.round(minDim * 0.036)}px ${fontMono}`;
      ctx.fillText(subtext, cx, h * 0.85);
      break;
    }

    case "podcast-aid": {
      // Lower-third speaker card + animated waveform
      const cardY = h * 0.32;
      const cardH = h * 0.36;
      ctx.fillStyle = `${palette.surface}F2`;
      drawRoundedRect(ctx, pad, cardY, innerW, cardH, 18);
      ctx.fill();

      // Waveform strip inside card
      const bars = 18;
      const areaW = innerW - 48;
      const bw = Math.max(4, areaW / bars - 4);
      for (let i = 0; i < bars; i++) {
        const amp = 0.2 + 0.8 * Math.abs(Math.sin(p * Math.PI * 4 + i * 0.55));
        const bh = minDim * 0.11 * amp;
        ctx.fillStyle = i % 3 === 0 ? palette.accent : palette.primary;
        drawRoundedRect(ctx, pad + 24 + i * (bw + 4), cardY + cardH * 0.26 - bh / 2, bw, bh, 4);
        ctx.fill();
      }

      ctx.fillStyle = palette.text;
      ctx.font = `800 ${Math.round(minDim * 0.068)}px ${fontDisp}`;
      ctx.textAlign = "left";
      drawTextLines(wrapText(ctx, headline, innerW - 48, 2), pad + 24, cardY + cardH * 0.62, minDim * 0.08);

      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${Math.round(minDim * 0.034)}px ${fontMono}`;
      ctx.fillText(`${metric}  •  ${subtext}`, pad + 24, cardY + cardH * 0.88);
      break;
    }

    case "product-promo": {
      // Promo ribbon badge
      ctx.fillStyle = palette.primary;
      const ribH = Math.round(minDim * 0.09);
      drawRoundedRect(ctx, pad, h * 0.24, innerW * 0.55, ribH, 12);
      ctx.fill();
      ctx.fillStyle = palette.bg;
      ctx.font = `800 ${Math.round(minDim * 0.044)}px ${fontMono}`;
      ctx.textAlign = "center";
      ctx.fillText(metric, pad + (innerW * 0.55) / 2, h * 0.24 + ribH * 0.64);

      // Headline + 5 stars
      ctx.fillStyle = palette.text;
      ctx.font = `800 ${Math.round(minDim * 0.085)}px ${fontDisp}`;
      ctx.textAlign = "left";
      drawTextLines(wrapText(ctx, headline, innerW, 2), pad, h * 0.44, minDim * 0.098);

      // Animated star row
      const starCount = 5;
      const starGap = minDim * 0.08;
      for (let i = 0; i < starCount; i++) {
        const sp = easeOutBack(clamp01((p - i * 0.08) * 3));
        ctx.fillStyle = sp > 0.2 ? palette.accent : `${palette.text}33`;
        ctx.font = `800 ${Math.round(minDim * 0.068 * Math.max(0.5, sp))}px ${fontBase}`;
        ctx.fillText("★", pad + i * starGap, h * 0.62);
      }

      // Feature chips
      items.slice(0, 3).forEach((it, idx) => {
        const fy = h * 0.69 + idx * (minDim * 0.065);
        ctx.fillStyle = palette.muted;
        ctx.font = `600 ${Math.round(minDim * 0.038)}px ${fontBase}`;
        ctx.fillText(`•  ${it}`, pad, fy);
      });
      break;
    }

    case "viral-hook": {
      if (variant === 1) {
        // Myth vs Fact split
        const halfH = h * 0.28;
        ctx.fillStyle = `${palette.surface}`;
        drawRoundedRect(ctx, pad, h * 0.2, innerW, halfH, 16);
        ctx.fill();
        ctx.fillStyle = palette.primary;
        drawRoundedRect(ctx, pad, h * 0.52, innerW, halfH, 16);
        ctx.fill();

        ctx.textAlign = "left";
        ctx.fillStyle = "#EF4444";
        ctx.font = `800 ${Math.round(minDim * 0.04)}px ${fontMono}`;
        ctx.fillText("✗ MITOS", pad + 20, h * 0.28);
        ctx.fillStyle = palette.text;
        ctx.font = `700 ${Math.round(minDim * 0.046)}px ${fontBase}`;
        ctx.fillText(wrapText(ctx, items[0] || headline, innerW - 40, 2)[0] || headline, pad + 20, h * 0.38);

        ctx.fillStyle = palette.bg;
        ctx.font = `800 ${Math.round(minDim * 0.04)}px ${fontMono}`;
        ctx.fillText("✓ FAKTA", pad + 20, h * 0.6);
        ctx.font = `800 ${Math.round(minDim * 0.048)}px ${fontBase}`;
        ctx.fillText(wrapText(ctx, items[1] || subtext, innerW - 40, 2)[0] || subtext, pad + 20, h * 0.7);
      } else {
        // High-energy slamming hook band
        const bandH = h * 0.42;
        const bandY = h * 0.29;
        ctx.fillStyle = palette.primary;
        ctx.fillRect(0, bandY, w, bandH);

        ctx.fillStyle = palette.bg;
        ctx.font = `800 ${Math.round(minDim * 0.095)}px ${fontDisp}`;
        ctx.textAlign = "center";
        drawTextLines(wrapText(ctx, headline.toUpperCase(), innerW, 3), w / 2, bandY + bandH * 0.42, minDim * 0.11, "center");

        ctx.fillStyle = palette.text;
        ctx.font = `700 ${Math.round(minDim * 0.04)}px ${fontMono}`;
        ctx.fillText(subtext, w / 2, bandY + bandH + minDim * 0.07);
      }
      break;
    }
  }

  ctx.restore();
}

export function getBrollBakeDimensions(aspectRatio: "9:16" | "16:9" | "1:1" | "4:5"): {
  width: number;
  height: number;
} {
  if (aspectRatio === "16:9") return { width: 960, height: 540 };
  if (aspectRatio === "1:1") return { width: 720, height: 720 };
  if (aspectRatio === "4:5") return { width: 720, height: 900 };
  return { width: 540, height: 960 };
}

/**
 * Renders an exact sequence of JPEG frames onto an offscreen canvas and concatenates them
 * into a single MJPEG Blob for ultra-fast atomic server FFmpeg H.264 baking.
 */
export async function bakeMotionBrollToBlob(
  tpl: MotionBrollTemplate,
  payload: MotionBrollPayload,
  opts: { width: number; height: number; fps: number; durationSec: number }
): Promise<Blob> {
  const safeFps = opts.fps === 24 || opts.fps === 60 ? opts.fps : 30;
  const totalFrames = Math.max(12, Math.round(safeFps * Math.max(1, Math.min(8, opts.durationSec))));
  const canvas = document.createElement("canvas");
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas2D tidak tersedia untuk render B-Roll.");

  const chunks: Uint8Array[] = [];
  for (let i = 0; i < totalFrames; i++) {
    const p = totalFrames <= 1 ? 1 : i / (totalFrames - 1);
    renderMotionBrollFrame(ctx, tpl, payload, p, opts.width, opts.height);
    const frameBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.9)
    );
    if (!frameBlob) throw new Error("Gagal mengonversi frame B-Roll ke JPEG.");
    chunks.push(new Uint8Array(await frameBlob.arrayBuffer()));
  }

  let totalLen = 0;
  for (const c of chunks) totalLen += c.byteLength;
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new Blob([merged], { type: "application/octet-stream" });
}
