import {
  AudioRackConfig,
  AutoDuckingConfig,
  dbToLinear,
  MASTER_EQ_FREQS,
  MasterGraphicEqConfig,
  ticksToSeconds,
  TimelineClip,
} from "@editah/core";

/**
 * Builds an FFmpeg volume filter supporting premiere-style rubber-band keyframes.
 * Note: evaluated per frame on clip-local PTS starting at 0s (right after asetpts=PTS-STARTPTS).
 */
export function buildClipKeyframeVolumeFilter(clip: TimelineClip): string {
  const kfs = clip.audio.keyframes;
  if (!kfs || kfs.length === 0) {
    return `volume=${dbToLinear(clip.audio.gainDb).toFixed(4)}`;
  }
  if (kfs.length === 1) {
    return `volume=${dbToLinear(kfs[0].gainDb).toFixed(4)}`;
  }

  const sorted = [...kfs].sort((a, b) => a.offsetTicks - b.offsetTicks);
  const pts = sorted.map((kf) => ({
    t: Math.max(0, ticksToSeconds(kf.offsetTicks)),
    g: dbToLinear(kf.gainDb),
  }));

  // Build piecewise-linear nested if(lt(t, t_next), ..., ...) expression from right to left
  let expr = pts[pts.length - 1].g.toFixed(4);
  for (let i = pts.length - 2; i >= 0; i--) {
    const a = pts[i];
    const b = pts[i + 1];
    const dt = Math.max(0.001, b.t - a.t);
    const slope = (b.g - a.g) / dt;
    const segExpr = `${a.g.toFixed(4)}+(${slope.toFixed(5)})*(t-${a.t.toFixed(3)})`;
    expr = `if(lt(t,${b.t.toFixed(3)}),${segExpr},${expr})`;
  }
  // Hold first point before pts[0].t
  const firstExpr = `if(lt(t,${pts[0].t.toFixed(3)}),${pts[0].g.toFixed(4)},${expr})`;
  return `volume='${firstExpr}':eval=frame`;
}

/**
 * Translates an editable Track AudioRackConfig into a verified FFmpeg 9.1 filter chain.
 */
export function buildTrackAudioRackFilters(rack: AudioRackConfig | undefined): string[] {
  if (!rack) return [];
  const filters: string[] = [];

  if (rack.eq.enabled) {
    for (const band of rack.eq.bands) {
      if (!band.enabled) continue;
      if (band.type === "highpass") {
        filters.push(`highpass=f=${band.freqHz.toFixed(1)}:p=2`);
      } else if (band.type === "lowpass") {
        filters.push(`lowpass=f=${band.freqHz.toFixed(1)}:p=2`);
      } else if (band.type === "peaking" && Math.abs(band.gainDb) >= 0.05) {
        filters.push(
          `equalizer=f=${band.freqHz.toFixed(1)}:t=q:w=${band.q.toFixed(2)}:g=${band.gainDb.toFixed(2)}`
        );
      } else if (band.type === "highshelf" && Math.abs(band.gainDb) >= 0.05) {
        filters.push(
          `highshelf=f=${band.freqHz.toFixed(1)}:t=q:w=${band.q.toFixed(2)}:g=${band.gainDb.toFixed(2)}`
        );
      }
    }
  }

  if (rack.denoise.enabled) {
    if (rack.denoise.reductionDb > 0.2) {
      filters.push(
        `afftdn=nr=${rack.denoise.reductionDb.toFixed(1)}:nf=${rack.denoise.noiseFloorDb.toFixed(1)}`
      );
    }
    if (rack.denoise.gateEnabled) {
      const gateLin = Math.min(1, Math.max(0.001, dbToLinear(rack.denoise.gateThresholdDb)));
      filters.push(`agate=threshold=${gateLin.toFixed(5)}:ratio=3:attack=8:release=120`);
    }
  }

  if (rack.deEsser.enabled && rack.deEsser.intensity > 0.01) {
    filters.push(
      `deesser=i=${rack.deEsser.intensity.toFixed(2)}:m=${rack.deEsser.maxReduction.toFixed(2)}:f=${rack.deEsser.frequencyNorm.toFixed(2)}:s=${rack.deEsser.listenSibilance ? "i" : "o"}`
    );
  }

  if (rack.compressor.enabled) {
    filters.push(
      `acompressor=threshold=${rack.compressor.thresholdDb.toFixed(1)}dB:ratio=${rack.compressor.ratio.toFixed(2)}:attack=${rack.compressor.attackMs.toFixed(1)}:release=${rack.compressor.releaseMs.toFixed(1)}:knee=${rack.compressor.kneeDb.toFixed(1)}:makeup=${rack.compressor.makeupDb.toFixed(1)}dB`
    );
  }

  return filters;
}

export function buildTrackPanFilter(pan: number): string | null {
  if (!Number.isFinite(pan) || Math.abs(pan) < 0.01) return null;
  const clamped = Math.min(1, Math.max(-1, pan));
  const left = clamped > 0 ? Math.max(0, 1 - clamped) : 1;
  const right = clamped < 0 ? Math.max(0, 1 + clamped) : 1;
  return `pan=stereo|c0=${left.toFixed(4)}*c0|c1=${right.toFixed(4)}*c1`;
}

export function buildSidechainDuckFilter(cfg: AutoDuckingConfig): string {
  const thresholdLin = Math.min(1, Math.max(0.001, dbToLinear(cfg.thresholdDb)));
  const ratio = Math.min(20, Math.max(2, Number((Math.abs(cfg.duckAmountDb) * 0.75).toFixed(2))));
  return `sidechaincompress=threshold=${thresholdLin.toFixed(5)}:ratio=${ratio}:attack=${cfg.attackMs.toFixed(1)}:release=${cfg.releaseMs.toFixed(1)}:makeup=1:knee=2.828`;
}

/**
 * Translates the 12-band Master Graphic EQ (32Hz..20kHz + Pre-Amp) into FFmpeg equalizer filters.
 */
export function buildMasterGraphicEqFilters(cfg: MasterGraphicEqConfig | undefined): string[] {
  if (!cfg || !cfg.enabled) return [];
  const filters: string[] = [];
  if (Number.isFinite(cfg.preAmpDb) && Math.abs(cfg.preAmpDb) >= 0.05) {
    filters.push(`volume=${dbToLinear(Math.min(12, Math.max(-12, cfg.preAmpDb))).toFixed(4)}`);
  }
  for (let i = 0; i < MASTER_EQ_FREQS.length; i++) {
    const raw = cfg.bandsDb?.[i] ?? 0;
    if (!Number.isFinite(raw) || Math.abs(raw) < 0.05) continue;
    const gain = Math.min(12, Math.max(-12, raw));
    filters.push(`equalizer=f=${MASTER_EQ_FREQS[i]}:t=q:w=1.40:g=${gain.toFixed(2)}`);
  }
  return filters;
}
