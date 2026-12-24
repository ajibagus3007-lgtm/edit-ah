import {
  AudioRackConfig,
  createDefaultAudioRack,
  dbToLinear,
  EditAhProject,
  evaluateClipAudioGainDbAtOffset,
  getActiveClipsAtTick,
  isTrackAudible,
  ticksToSeconds,
} from "@editah/core";
import { getMediaStreamUrl } from "../api/engineClient";

interface TrackAudioGraph {
  trackId: string;
  role: "dialogue" | "music" | "sfx" | "overlay" | "main";
  audioEl: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  eqNodes: BiquadFilterNode[];
  deEsserNode: BiquadFilterNode;
  compNode: DynamicsCompressorNode;
  makeupGain: GainNode;
  trackGain: GainNode;
  duckGain: GainNode;
  panner: StereoPannerNode;
  analyser: AnalyserNode;
  currentSrc: string | null;
  pendingSeekSec: number | null;
}

export interface AudioTelemetry {
  peakDb: number;
  shortTermLufs: number;
  compReductionDb: number;
  duckingActive: boolean;
  fftBins: Uint8Array;
}

const EMPTY_BINS = new Uint8Array(64);

function linearToDb(lin: number): number {
  if (!Number.isFinite(lin) || lin <= 0.0001) return -60;
  return Math.max(-60, 20 * Math.log10(lin));
}

/**
 * Multi-track 48 kHz Web Audio DSP engine for real-time preview parity with FFmpeg export.
 * Routes A1 Dialogue + A2 Music simultaneously through 5-Band EQ, De-Esser, Compressor,
 * Pan, live Sidechain Auto-Ducking, Master Limiter, and FFT/Peak/LUFS metering.
 */
class EditAhWebAudioEngine {
  private ctx: AudioContext | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private tracks = new Map<string, TrackAudioGraph>();
  private timeDomainBuf = new Float32Array(256);
  private masterTimeBuf = new Float32Array(512);
  private masterFreqBuf = new Uint8Array(256);
  private duckingActive = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx({ sampleRate: 48000 });
      } catch {
        this.ctx = new AudioCtx();
      }
      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -1;
      this.masterLimiter.knee.value = 0;
      this.masterLimiter.ratio.value = 20;
      this.masterLimiter.attack.value = 0.002;
      this.masterLimiter.release.value = 0.06;

      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 512;
      this.masterAnalyser.smoothingTimeConstant = 0.72;

      this.masterLimiter.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private ensureTrackGraph(trackId: string, role: TrackAudioGraph["role"]): TrackAudioGraph | null {
    const existing = this.tracks.get(trackId);
    if (existing) {
      existing.role = role;
      return existing;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterLimiter) return null;

    const audioEl = document.createElement("audio");
    audioEl.preload = "auto";
    audioEl.crossOrigin = "anonymous";

    const source = ctx.createMediaElementSource(audioEl);
    const eqNodes = Array.from({ length: 5 }, () => {
      const node = ctx.createBiquadFilter();
      node.type = "allpass";
      return node;
    });

    const deEsserNode = ctx.createBiquadFilter();
    deEsserNode.type = "peaking";
    deEsserNode.frequency.value = 6500;
    deEsserNode.Q.value = 2.0;
    deEsserNode.gain.value = 0;

    const compNode = ctx.createDynamicsCompressor();
    compNode.threshold.value = 0;
    compNode.ratio.value = 1;
    compNode.attack.value = 0.01;
    compNode.release.value = 0.08;
    compNode.knee.value = 3;

    const makeupGain = ctx.createGain();
    makeupGain.gain.value = 1;

    const trackGain = ctx.createGain();
    trackGain.gain.value = 1;

    const duckGain = ctx.createGain();
    duckGain.gain.value = 1;

    const panner = ctx.createStereoPanner();
    panner.pan.value = 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;

    // Chain: source -> EQ[0..4] -> deEsser -> comp -> makeup -> trackGain -> duckGain -> panner -> analyser -> masterLimiter
    let cursor: AudioNode = source;
    for (const eq of eqNodes) {
      cursor.connect(eq);
      cursor = eq;
    }
    cursor.connect(deEsserNode);
    deEsserNode.connect(compNode);
    compNode.connect(makeupGain);
    makeupGain.connect(trackGain);
    trackGain.connect(duckGain);
    duckGain.connect(panner);
    panner.connect(analyser);
    analyser.connect(this.masterLimiter);

    const graph: TrackAudioGraph = {
      trackId,
      role,
      audioEl,
      source,
      eqNodes,
      deEsserNode,
      compNode,
      makeupGain,
      trackGain,
      duckGain,
      panner,
      analyser,
      currentSrc: null,
      pendingSeekSec: null,
    };
    audioEl.addEventListener("loadedmetadata", () => {
      if (graph.pendingSeekSec !== null) {
        const t = graph.pendingSeekSec;
        graph.pendingSeekSec = null;
        try {
          audioEl.currentTime = t;
        } catch {
          // ignore
        }
      }
    });
    this.tracks.set(trackId, graph);
    return graph;
  }

  private applyRackToGraph(graph: TrackAudioGraph, rack: AudioRackConfig, ctx: AudioContext): void {
    const now = ctx.currentTime;
    rack.eq.bands.slice(0, 5).forEach((band, idx) => {
      const node = graph.eqNodes[idx];
      if (!node) return;
      if (!rack.eq.enabled || !band.enabled) {
        node.type = "allpass";
        node.gain.setTargetAtTime(0, now, 0.015);
        return;
      }
      node.type = band.type;
      node.frequency.setTargetAtTime(Math.min(20000, Math.max(20, band.freqHz)), now, 0.015);
      node.Q.setTargetAtTime(Math.min(10, Math.max(0.2, band.q)), now, 0.015);
      node.gain.setTargetAtTime(Math.min(18, Math.max(-18, band.gainDb)), now, 0.015);
    });

    const dsFreq = 4000 + Math.min(1, Math.max(0, rack.deEsser.frequencyNorm)) * 6000;
    graph.deEsserNode.frequency.setTargetAtTime(dsFreq, now, 0.015);
    if (rack.deEsser.enabled && rack.deEsser.listenSibilance) {
      graph.deEsserNode.type = "bandpass";
      graph.deEsserNode.Q.setTargetAtTime(2.5, now, 0.015);
      graph.deEsserNode.gain.setTargetAtTime(0, now, 0.015);
    } else if (rack.deEsser.enabled && rack.deEsser.intensity > 0.01) {
      graph.deEsserNode.type = "peaking";
      graph.deEsserNode.Q.setTargetAtTime(2.0, now, 0.015);
      const cutDb = -rack.deEsser.intensity * rack.deEsser.maxReduction * 12;
      graph.deEsserNode.gain.setTargetAtTime(cutDb, now, 0.015);
    } else {
      graph.deEsserNode.type = "peaking";
      graph.deEsserNode.gain.setTargetAtTime(0, now, 0.015);
    }

    if (rack.compressor.enabled) {
      graph.compNode.threshold.setTargetAtTime(rack.compressor.thresholdDb, now, 0.015);
      graph.compNode.ratio.setTargetAtTime(rack.compressor.ratio, now, 0.015);
      graph.compNode.attack.setTargetAtTime(rack.compressor.attackMs / 1000, now, 0.015);
      graph.compNode.release.setTargetAtTime(rack.compressor.releaseMs / 1000, now, 0.015);
      graph.compNode.knee.setTargetAtTime(rack.compressor.kneeDb, now, 0.015);
      graph.makeupGain.gain.setTargetAtTime(dbToLinear(rack.compressor.makeupDb), now, 0.015);
    } else {
      graph.compNode.threshold.setTargetAtTime(0, now, 0.015);
      graph.compNode.ratio.setTargetAtTime(1, now, 0.015);
      graph.makeupGain.gain.setTargetAtTime(1, now, 0.015);
    }
  }

  public sync(
    project: EditAhProject,
    playheadTicks: number,
    isPlaying: boolean,
    playbackRate: number
  ): void {
    const audioTracks = project.tracks.filter((t) => t.kind === "audio");
    if (audioTracks.length === 0) return;

    // Only instantiate AudioContext on user playback or if already created
    if (!this.ctx && !isPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (isPlaying && ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }

    const activeFrames = getActiveClipsAtTick(project, playheadTicks);
    const activeByTrack = new Map<string, (typeof activeFrames)[number]>();
    for (const frame of activeFrames) {
      if (frame.track.kind === "audio" && !frame.clip.audio.muted) {
        activeByTrack.set(frame.track.id, frame);
      }
    }

    const now = ctx.currentTime;
    let dialogueRms = 0;

    for (const track of audioTracks) {
      const graph = this.ensureTrackGraph(track.id, track.role);
      if (!graph) continue;

      const rack = track.audioRack ?? createDefaultAudioRack();
      this.applyRackToGraph(graph, rack, ctx);
      graph.panner.pan.setTargetAtTime(Math.min(1, Math.max(-1, track.pan)), now, 0.02);

      const audible = isTrackAudible(project, track);
      const active = audible ? activeByTrack.get(track.id) : undefined;
      if (!active) {
        graph.trackGain.gain.setTargetAtTime(0, now, 0.015);
        if (!graph.audioEl.paused) graph.audioEl.pause();
        continue;
      }

      const srcUrl = getMediaStreamUrl(active.clip.assetId);
      if (graph.currentSrc !== srcUrl) {
        graph.currentSrc = srcUrl;
        graph.audioEl.src = srcUrl;
      }

      const targetTime = active.sourceTimeSec;
      if (graph.audioEl.readyState < 1) {
        graph.pendingSeekSec = targetTime;
      } else if (Math.abs(graph.audioEl.currentTime - targetTime) > (isPlaying ? 0.22 : 0.05)) {
        try {
          graph.audioEl.currentTime = targetTime;
        } catch {
          graph.pendingSeekSec = targetTime;
        }
      }

      graph.audioEl.playbackRate = Math.min(4, Math.max(0.25, active.clip.speed));

      const offsetTicks = Math.max(0, playheadTicks - active.clip.timelineStartTicks);
      const envGainDb = evaluateClipAudioGainDbAtOffset(active.clip, offsetTicks);

      // Compute smooth fade in/out envelope
      const offsetSec = ticksToSeconds(offsetTicks);
      const durSec = ticksToSeconds(active.clip.durationTicks);
      const fadeInSec = Math.max(active.clip.audio.fadeInMs, active.clip.audio.autoDeClickMs) / 1000;
      const fadeOutSec = Math.max(active.clip.audio.fadeOutMs, active.clip.audio.autoDeClickMs) / 1000;
      let fadeMul = 1;
      if (fadeInSec > 0.001 && offsetSec < fadeInSec) {
        fadeMul = Math.min(fadeMul, Math.max(0, offsetSec / fadeInSec));
      }
      if (fadeOutSec > 0.001 && durSec - offsetSec < fadeOutSec) {
        fadeMul = Math.min(fadeMul, Math.max(0, (durSec - offsetSec) / fadeOutSec));
      }

      const combinedLin = dbToLinear(track.volumeDb) * dbToLinear(envGainDb) * fadeMul;
      graph.trackGain.gain.setTargetAtTime(combinedLin, now, 0.015);

      if (isPlaying && playbackRate > 0 && combinedLin > 0.001) {
        if (graph.audioEl.paused) void graph.audioEl.play().catch(() => undefined);
      } else if (!graph.audioEl.paused) {
        graph.audioEl.pause();
      }

      if (track.role === "dialogue" && isPlaying) {
        graph.analyser.getFloatTimeDomainData(this.timeDomainBuf);
        let sum = 0;
        for (let i = 0; i < this.timeDomainBuf.length; i++) {
          sum += this.timeDomainBuf[i] * this.timeDomainBuf[i];
        }
        const rms = Math.sqrt(sum / this.timeDomainBuf.length);
        if (rms > dialogueRms) dialogueRms = rms;
      }
    }

    // Sidechain Auto-Ducking envelope follower on Music tracks
    const duckCfg = project.settings.autoDucking;
    const duckThreshLin = dbToLinear(duckCfg?.thresholdDb ?? -24);
    const shouldDuck = Boolean(duckCfg?.enabled && isPlaying && dialogueRms > duckThreshLin);
    this.duckingActive = shouldDuck;

    for (const graph of this.tracks.values()) {
      if (graph.role === "music") {
        const target = shouldDuck ? dbToLinear(duckCfg.duckAmountDb) : 1;
        const tauSec = shouldDuck
          ? Math.max(0.02, (duckCfg.attackMs || 80) / 1000)
          : Math.max(0.05, (duckCfg.releaseMs || 320) / 1000);
        graph.duckGain.gain.setTargetAtTime(target, now, tauSec * 0.45);
      } else {
        graph.duckGain.gain.setTargetAtTime(1, now, 0.02);
      }
    }
  }

  public getTelemetry(selectedTrackId: string): AudioTelemetry {
    if (!this.ctx || !this.masterAnalyser || this.ctx.state !== "running") {
      return {
        peakDb: -60,
        shortTermLufs: -60,
        compReductionDb: 0,
        duckingActive: false,
        fftBins: EMPTY_BINS,
      };
    }

    this.masterAnalyser.getFloatTimeDomainData(this.masterTimeBuf);
    let peak = 0;
    let sumSq = 0;
    for (let i = 0; i < this.masterTimeBuf.length; i++) {
      const v = Math.abs(this.masterTimeBuf[i]);
      if (v > peak) peak = v;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.masterTimeBuf.length);
    const peakDb = linearToDb(peak);
    const shortTermLufs = Math.max(-60, linearToDb(rms) - 0.691);

    const trackGraph = this.tracks.get(selectedTrackId);
    if (trackGraph) {
      trackGraph.analyser.getByteFrequencyData(this.masterFreqBuf);
    } else {
      this.masterAnalyser.getByteFrequencyData(this.masterFreqBuf);
    }

    return {
      peakDb,
      shortTermLufs,
      compReductionDb: trackGraph ? Math.min(0, trackGraph.compNode.reduction) : 0,
      duckingActive: this.duckingActive,
      fftBins: this.masterFreqBuf,
    };
  }
}

export const webAudioEngine = new EditAhWebAudioEngine();
