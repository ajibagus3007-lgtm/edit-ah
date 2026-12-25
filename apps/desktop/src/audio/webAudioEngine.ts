import {
  AudioRackConfig,
  createDefaultAudioRack,
  dbToLinear,
  EditAhProject,
  evaluateClipAudioGainDbAtOffset,
  getActiveClipsAtTick,
  isTrackAudible,
  MASTER_EQ_FREQS,
  MasterGraphicEqConfig,
  ticksToSeconds,
} from "@editah/core";
import { getMediaAudioStreamUrl } from "../api/engineClient";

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
  assetId: string | null;
  currentSrc: string | null;
  pendingSeekSec: number | null;
  lastPlayAttemptMs: number;
  lastSeekMs: number;
  lastError: string | null;
  isBuffering: boolean;
  lastRackRef: AudioRackConfig | null;
  lastPan: number | null;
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
  private masterPreAmp: GainNode | null = null;
  private masterEqNodes: BiquadFilterNode[] = [];
  private masterAnalyser: AnalyserNode | null = null;
  private lastMasterEqRef: MasterGraphicEqConfig | null = null;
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
      this.masterPreAmp = this.ctx.createGain();
      this.masterPreAmp.gain.value = 1;

      this.masterEqNodes = MASTER_EQ_FREQS.map((freqHz) => {
        const bq = this.ctx!.createBiquadFilter();
        bq.type = "peaking";
        bq.frequency.value = freqHz;
        bq.Q.value = 1.4;
        bq.gain.value = 0;
        return bq;
      });

      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -1;
      this.masterLimiter.knee.value = 0;
      this.masterLimiter.ratio.value = 20;
      this.masterLimiter.attack.value = 0.002;
      this.masterLimiter.release.value = 0.06;

      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 512;
      this.masterAnalyser.smoothingTimeConstant = 0.72;

      let mCursor: AudioNode = this.masterPreAmp;
      for (const node of this.masterEqNodes) {
        mCursor.connect(node);
        mCursor = node;
      }
      mCursor.connect(this.masterLimiter);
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
    analyser.connect(this.masterPreAmp ?? this.masterLimiter);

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
      assetId: null,
      currentSrc: null,
      pendingSeekSec: null,
      lastPlayAttemptMs: 0,
      lastSeekMs: 0,
      lastError: null,
      isBuffering: false,
      lastRackRef: null,
      lastPan: null,
    };

    const flushPendingSeek = () => {
      graph.isBuffering = false;
      graph.lastError = null;
      if (graph.pendingSeekSec !== null && audioEl.readyState >= 1) {
        const target = Math.max(
          0,
          Number.isFinite(audioEl.duration) && audioEl.duration > 0
            ? Math.min(audioEl.duration - 0.01, graph.pendingSeekSec)
            : graph.pendingSeekSec
        );
        graph.pendingSeekSec = null;
        if (Math.abs(audioEl.currentTime - target) > 0.03) {
          try {
            audioEl.currentTime = target;
            graph.lastSeekMs = performance.now();
          } catch {
            graph.pendingSeekSec = target;
          }
        }
      }
    };

    audioEl.addEventListener("loadedmetadata", flushPendingSeek);
    audioEl.addEventListener("canplay", flushPendingSeek);
    audioEl.addEventListener("playing", () => {
      graph.isBuffering = false;
      graph.lastError = null;
    });
    audioEl.addEventListener("waiting", () => {
      graph.isBuffering = true;
    });
    audioEl.addEventListener("error", () => {
      const code = audioEl.error?.code ?? 0;
      graph.isBuffering = false;
      graph.lastError =
        code === 3 || code === 4
          ? "Codec audio sumber sedang disiapkan ke .m4a..."
          : "Stream audio gagal dimuat.";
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
    playbackRate: number,
    audioProxyRevs?: Record<string, number>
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
    const nowMs = performance.now();
    let dialogueRms = 0;

    // Sync 12-band Master Graphic EQ only on config reference change
    const masterEq = project.settings.masterEq;
    if (this.lastMasterEqRef !== (masterEq ?? null) && this.masterPreAmp) {
      this.lastMasterEqRef = masterEq ?? null;
      const enabled = Boolean(masterEq?.enabled);
      const preLin = enabled ? dbToLinear(Math.min(12, Math.max(-12, masterEq?.preAmpDb ?? 0))) : 1;
      this.masterPreAmp.gain.setTargetAtTime(preLin, now, 0.02);
      for (let i = 0; i < this.masterEqNodes.length; i++) {
        const gain = enabled ? Math.min(12, Math.max(-12, masterEq?.bandsDb?.[i] ?? 0)) : 0;
        this.masterEqNodes[i].gain.setTargetAtTime(gain, now, 0.02);
      }
    }

    for (const track of audioTracks) {
      const graph = this.ensureTrackGraph(track.id, track.role);
      if (!graph) continue;

      const rack = track.audioRack ?? createDefaultAudioRack();
      if (graph.lastRackRef !== rack) {
        graph.lastRackRef = rack;
        this.applyRackToGraph(graph, rack, ctx);
      }
      const clampedPan = Math.min(1, Math.max(-1, track.pan));
      if (graph.lastPan !== clampedPan) {
        graph.lastPan = clampedPan;
        graph.panner.pan.setTargetAtTime(clampedPan, now, 0.02);
      }

      const audible = isTrackAudible(project, track);
      const active = audible ? activeByTrack.get(track.id) : undefined;
      if (!active) {
        graph.trackGain.gain.setTargetAtTime(0, now, 0.015);
        graph.isBuffering = false;
        if (!graph.audioEl.paused) graph.audioEl.pause();
        continue;
      }

      const audioRev = audioProxyRevs?.[active.clip.assetId];
      const srcUrl = getMediaAudioStreamUrl(active.clip.assetId, audioRev);
      const targetTime = Math.max(0, active.sourceTimeSec);

      if (graph.currentSrc !== srcUrl) {
        graph.currentSrc = srcUrl;
        graph.assetId = active.clip.assetId;
        graph.lastError = null;
        graph.isBuffering = true;
        graph.pendingSeekSec = targetTime;
        graph.lastSeekMs = nowMs;
        graph.lastPlayAttemptMs = 0;
        graph.audioEl.src = srcUrl;
      } else if (graph.audioEl.readyState < 1) {
        graph.pendingSeekSec = targetTime;
      } else if (!graph.audioEl.seeking) {
        const safeTarget =
          Number.isFinite(graph.audioEl.duration) && graph.audioEl.duration > 0
            ? Math.min(graph.audioEl.duration - 0.01, targetTime)
            : targetTime;
        const drift = Math.abs(graph.audioEl.currentTime - safeTarget);
        // Prevent 60 Hz re-seek storms on long-duration streams during playback
        const shouldSeek = isPlaying
          ? graph.audioEl.readyState >= 2 && drift > 0.45 && nowMs - graph.lastSeekMs > 900
          : drift > 0.06;
        if (shouldSeek) {
          try {
            graph.audioEl.currentTime = safeTarget;
            graph.lastSeekMs = nowMs;
          } catch {
            graph.pendingSeekSec = safeTarget;
          }
        }
      }

      const nextRate = Math.min(4, Math.max(0.25, active.clip.speed));
      if (Math.abs(graph.audioEl.playbackRate - nextRate) > 0.01) {
        graph.audioEl.playbackRate = nextRate;
      }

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
        if (
          graph.audioEl.paused &&
          graph.audioEl.readyState >= 2 &&
          nowMs - graph.lastPlayAttemptMs > 400
        ) {
          graph.lastPlayAttemptMs = nowMs;
          void graph.audioEl.play().catch((err: unknown) => {
            const name = err instanceof Error ? err.name : "";
            if (name === "AbortError") return;
            graph.lastError =
              name === "NotAllowedError"
                ? "Klik Play untuk mengaktifkan audio browser."
                : "Audio belum bisa diputar; menunggu konversi .m4a.";
          });
        }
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

  public getMasterClockTimelineTicks(
    project: EditAhProject,
    currentTicks: number,
    playbackRate: number
  ): number | null {
    if (Math.abs(playbackRate - 1) >= 0.01) return null;
    const activeFrames = getActiveClipsAtTick(project, currentTicks).filter(
      (f) => f.track.kind === "audio" && !f.clip.audio.muted && isTrackAudible(project, f.track)
    );
    if (activeFrames.length === 0) return null;

    // Prefer dialogue track as master audio clock, then music
    activeFrames.sort((a, b) => {
      const rank = (role: TrackAudioGraph["role"]) =>
        role === "dialogue" ? 0 : role === "music" ? 1 : 2;
      return rank(a.track.role) - rank(b.track.role);
    });

    for (const frame of activeFrames) {
      const graph = this.tracks.get(frame.track.id);
      if (!graph) continue;
      const el = graph.audioEl;
      if (
        el.paused ||
        el.seeking ||
        el.readyState < 2 ||
        graph.assetId !== frame.clip.assetId ||
        !Number.isFinite(el.currentTime)
      ) {
        continue;
      }
      const srcSec = el.currentTime;
      const clipOffsetSec =
        (srcSec - ticksToSeconds(frame.clip.sourceInTicks)) / Math.max(0.25, frame.clip.speed);
      const clockTicks = Math.round(frame.clip.timelineStartTicks + clipOffsetSec * 240_000);
      const clipEnd = frame.clip.timelineStartTicks + frame.clip.durationTicks;
      if (
        clockTicks >= frame.clip.timelineStartTicks &&
        clockTicks <= clipEnd &&
        Math.abs(clockTicks - currentTicks) <= 144_000 &&
        clockTicks >= currentTicks - 4000
      ) {
        return clockTicks;
      }
    }
    return null;
  }

  public getPlaybackStatus(): { error: string | null; buffering: boolean } {
    let error: string | null = null;
    let buffering = false;
    for (const graph of this.tracks.values()) {
      if (!graph.currentSrc) continue;
      if (graph.lastError && !error) error = graph.lastError;
      if (graph.isBuffering) buffering = true;
    }
    return { error, buffering };
  }

  public disposeAsset(assetId: string): void {
    for (const graph of this.tracks.values()) {
      if (graph.assetId === assetId) {
        graph.assetId = null;
        graph.currentSrc = null;
        graph.pendingSeekSec = null;
        graph.lastError = null;
        graph.isBuffering = false;
        try {
          graph.audioEl.pause();
          graph.audioEl.removeAttribute("src");
          graph.audioEl.load();
        } catch {
          // ignore teardown errors
        }
      }
    }
  }

  public disposeAll(): void {
    for (const graph of this.tracks.values()) {
      graph.assetId = null;
      graph.currentSrc = null;
      graph.pendingSeekSec = null;
      graph.lastError = null;
      graph.isBuffering = false;
      try {
        graph.audioEl.pause();
        graph.audioEl.removeAttribute("src");
        graph.audioEl.load();
      } catch {
        // ignore teardown errors
      }
    }
  }

  public getMasterFftBins(): Uint8Array {
    if (!this.ctx || !this.masterAnalyser || this.ctx.state !== "running") {
      return EMPTY_BINS;
    }
    this.masterAnalyser.getByteFrequencyData(this.masterFreqBuf);
    return this.masterFreqBuf;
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
