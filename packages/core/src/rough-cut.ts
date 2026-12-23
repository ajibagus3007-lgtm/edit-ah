import {
  AssetTranscript,
  CAPTION_STYLE_PRESETS,
  CaptionConfig,
  cloneTranscript,
  CustomFontRecord,
  DEFAULT_AUDIO_CLIP_SETTINGS,
  DEFAULT_CLIP_TRANSFORM,
  EditAhProject,
  makeUniqueId,
  ROUGH_CUT_PACING_PRESETS,
  RoughCutConfig,
  RoughCutPacingId,
  TimelineClip,
  TranscriptSegment,
  TranscriptWord,
} from "./schema.js";
import { MIN_CLIP_DURATION_TICKS, secondsToTicks } from "./timebase.js";

const PURE_FILLERS = new Set([
  "eee",
  "ee",
  "emm",
  "em",
  "hmm",
  "hm",
  "umm",
  "um",
  "uh",
  "uhh",
  "er",
  "anu",
  "ehh",
]);

const PROTECTED_WORDS = new Set([
  "yang",
  "itu",
  "jadi",
  "terus",
  "ini",
  "dan",
  "atau",
  "like",
  "so",
  "actually",
]);

function normalizeToken(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function jaccardBigrams(a: string[], b: string[]): number {
  if (a.length < 2 || b.length < 2) return 0;
  const setA = new Set<string>();
  const setB = new Set<string>();
  for (let i = 0; i < a.length - 1; i++) setA.add(`${a[i]}_${a[i + 1]}`);
  for (let i = 0; i < b.length - 1; i++) setB.add(`${b[i]}_${b[i + 1]}`);
  let intersect = 0;
  for (const bg of setA) {
    if (setB.has(bg)) intersect += 1;
  }
  const union = setA.size + setB.size - intersect;
  return union === 0 ? 0 : intersect / union;
}

function shareLeadingPrefix(a: string[], b: string[]): boolean {
  if (a.length < 2 || b.length < 2) return false;
  let shared = 0;
  const maxCheck = Math.min(a.length, b.length);
  for (let i = 0; i < maxCheck; i++) {
    if (a[i] === b[i]) shared += 1;
    else break;
  }
  return shared >= 2 && b.length >= a.length;
}

/**
 * Deterministic offline analyzer for filler hesitation words, consecutive duplicates,
 * and false-start retakes. Preserves explicit manual user cuts/restores.
 */
export function analyzeTranscriptForRoughCut(
  transcript: AssetTranscript,
  config: RoughCutConfig
): AssetTranscript {
  const next = cloneTranscript(transcript);
  const ignored = new Set(config.ignoredFillers.map((w) => normalizeToken(w)).filter(Boolean));
  const glossary = new Set(config.customGlossary.map((w) => normalizeToken(w)).filter(Boolean));

  // Reset only automatic flags while preserving user manual edits
  for (const w of next.words) {
    if (w.status !== "cut-manual") {
      w.status = "keep";
      delete w.reason;
    }
  }

  // 1. Filler & immediate duplicate detection
  if (config.removeFillers) {
    for (let i = 0; i < next.words.length; i++) {
      const w = next.words[i];
      if (w.status === "cut-manual") continue;
      const tok = normalizeToken(w.text);
      if (!tok || ignored.has(tok) || glossary.has(tok)) continue;

      if (PURE_FILLERS.has(tok)) {
        w.status = "cut-filler";
        w.reason = "Filler jeda terdeteksi";
        continue;
      }

      // Multi-word filler phrase: "apa ya"
      const nextWord = next.words[i + 1];
      if (tok === "apa" && nextWord && normalizeToken(nextWord.text) === "ya") {
        w.status = "cut-filler";
        w.reason = 'Frasa filler "apa ya"';
        if (nextWord.status !== "cut-manual") {
          nextWord.status = "cut-filler";
          nextWord.reason = 'Frasa filler "apa ya"';
        }
        continue;
      }

      // Consecutive duplicate word (including protected words like "jadi jadi")
      const prev = next.words[i - 1];
      if (prev && prev.segmentId === w.segmentId) {
        const prevTok = normalizeToken(prev.text);
        if (prevTok && prevTok === tok) {
          w.status = "cut-filler";
          w.reason = `Pengulangan kata "${w.text}"`;
          continue;
        }
      }

      if (PROTECTED_WORDS.has(tok)) continue;
    }
  }

  // 2. Retake / false-start detection across consecutive speech segments
  if (config.removeRetakes) {
    const speechSegments = next.segments.filter((s) => s.kind === "speech");
    for (let sIdx = 0; sIdx < speechSegments.length - 1; sIdx++) {
      const curSeg = speechSegments[sIdx];
      const nextSeg = speechSegments[sIdx + 1];
      const curWords = next.words.filter(
        (w) => w.segmentId === curSeg.id && w.status === "keep"
      );
      const nextWords = next.words.filter(
        (w) => w.segmentId === nextSeg.id && w.status === "keep"
      );
      if (curWords.length < 2 || nextWords.length < 2) continue;

      const curTokens = curWords.map((w) => normalizeToken(w.text)).filter(Boolean);
      const nextTokens = nextWords.map((w) => normalizeToken(w.text)).filter(Boolean);
      const isRetake =
        shareLeadingPrefix(curTokens, nextTokens) ||
        (jaccardBigrams(curTokens, nextTokens) >= 0.55 && nextTokens.length >= curTokens.length);

      if (isRetake) {
        for (const w of curWords) {
          w.status = "cut-retake";
          w.reason = "Take awal diulang, ambil take bersih";
        }
      }
    }
  }

  next.updatedAt = new Date().toISOString();
  return next;
}

/**
 * Rule-based local storytelling structure pass: tags Hook / Isi / CTA on speech segments
 * and flags redundant recap lines or throat-clearing intros as cut-story.
 */
export function applySmartStorytellingCut(transcript: AssetTranscript): AssetTranscript {
  const next = cloneTranscript(transcript);
  const speechSegments = next.segments.filter((s) => s.kind === "speech");
  const activeSegments = speechSegments.filter((seg) =>
    next.words.some((w) => w.segmentId === seg.id && w.status === "keep")
  );

  activeSegments.forEach((seg, idx) => {
    if (idx === 0) seg.section = "hook";
    else if (activeSegments.length >= 3 && idx === activeSegments.length - 1) seg.section = "cta";
    else seg.section = "isi";
  });

  const seenTokenLists: string[][] = [];
  for (const seg of activeSegments) {
    const segWords = next.words.filter((w) => w.segmentId === seg.id && w.status === "keep");
    const tokens = segWords.map((w) => normalizeToken(w.text)).filter(Boolean);
    const joined = tokens.join(" ");

    const isVerboseIntro =
      seg.section === "hook" &&
      /(oke halo semuanya|halo guys balik lagi|selamat datang kembali)/.test(joined);

    const isRedundant =
      seg.section === "isi" &&
      seenTokenLists.some((prev) => jaccardBigrams(prev, tokens) >= 0.6);

    if (isVerboseIntro) {
      for (const w of segWords) {
        w.status = "cut-story";
        w.reason = "Basa-basi pembuka dipadatkan untuk hook cepat";
      }
    } else if (isRedundant) {
      for (const w of segWords) {
        w.status = "cut-story";
        w.reason = "Mengulang poin yang sudah dijelaskan";
      }
    } else {
      seenTokenLists.push(tokens);
    }
  }

  next.updatedAt = new Date().toISOString();
  return next;
}

export interface RoughCutInterval {
  startTicks: number;
  endTicks: number;
  segmentId?: string;
}

export function computeKeepIntervalsFromTranscript(
  transcript: AssetTranscript,
  config: RoughCutConfig,
  assetDurationTicks: number
): RoughCutInterval[] {
  const safeDur = Math.max(MIN_CLIP_DURATION_TICKS, Math.round(assetDurationTicks));
  const prePadTicks = secondsToTicks(clamp(config.prePadMs, 0, 400) / 1000);
  const postPadTicks = secondsToTicks(clamp(config.postPadMs, 0, 400) / 1000);
  const minGapTicks = secondsToTicks(clamp(config.minSilenceMs, 150, 2000) / 1000);
  const minKeepTicks = secondsToTicks(0.12);

  const raw: RoughCutInterval[] = [];
  if (transcript.words.length > 0) {
    for (const w of transcript.words) {
      if (w.status !== "keep") continue;
      const start = Math.max(0, Math.round(w.startTicks - prePadTicks));
      const end = Math.min(safeDur, Math.round(w.endTicks + postPadTicks));
      if (end > start) {
        raw.push({ startTicks: start, endTicks: end, segmentId: w.segmentId });
      }
    }
  } else {
    for (const seg of transcript.segments) {
      if (seg.kind !== "speech") continue;
      const start = Math.max(0, Math.round(seg.startTicks - prePadTicks));
      const end = Math.min(safeDur, Math.round(seg.endTicks + postPadTicks));
      if (end > start) {
        raw.push({ startTicks: start, endTicks: end, segmentId: seg.id });
      }
    }
  }

  if (raw.length === 0) return [];
  raw.sort((a, b) => a.startTicks - b.startTicks);

  const merged: RoughCutInterval[] = [{ ...raw[0] }];
  for (let i = 1; i < raw.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = raw[i];
    if (cur.startTicks <= prev.endTicks + minGapTicks) {
      prev.endTicks = Math.max(prev.endTicks, cur.endTicks);
    } else {
      merged.push({ ...cur });
    }
  }

  return merged.filter((iv) => iv.endTicks - iv.startTicks >= minKeepTicks);
}

export interface RoughCutSummary {
  originalDurationTicks: number;
  keptDurationTicks: number;
  savedDurationTicks: number;
  savedPercent: number;
  silenceCutCount: number;
  fillerCutCount: number;
  retakeCutCount: number;
  storyCutCount: number;
  manualCutCount: number;
  keptWordCount: number;
  cutWordCount: number;
}

export function summarizeRoughCut(
  transcript: AssetTranscript,
  config: RoughCutConfig,
  assetDurationTicks: number
): RoughCutSummary {
  const intervals = computeKeepIntervalsFromTranscript(transcript, config, assetDurationTicks);
  const keptDurationTicks = intervals.reduce((acc, iv) => acc + (iv.endTicks - iv.startTicks), 0);
  const savedDurationTicks = Math.max(0, assetDurationTicks - keptDurationTicks);
  const savedPercent =
    assetDurationTicks > 0 ? Math.round((savedDurationTicks / assetDurationTicks) * 100) : 0;

  let fillerCutCount = 0;
  let retakeCutCount = 0;
  let storyCutCount = 0;
  let manualCutCount = 0;
  let keptWordCount = 0;
  let cutWordCount = 0;

  for (const w of transcript.words) {
    if (w.status === "keep") keptWordCount += 1;
    else {
      cutWordCount += 1;
      if (w.status === "cut-filler") fillerCutCount += 1;
      else if (w.status === "cut-retake") retakeCutCount += 1;
      else if (w.status === "cut-story") storyCutCount += 1;
      else if (w.status === "cut-manual") manualCutCount += 1;
    }
  }

  const silenceCutCount = transcript.segments.filter((s) => s.kind === "silence").length;

  return {
    originalDurationTicks: assetDurationTicks,
    keptDurationTicks,
    savedDurationTicks,
    savedPercent,
    silenceCutCount,
    fillerCutCount,
    retakeCutCount,
    storyCutCount,
    manualCutCount,
    keptWordCount,
    cutWordCount,
  };
}

/**
 * Non-destructively applies the computed rough-cut intervals onto V1 Utama and linked A1 Suara,
 * preserving the untouched source asset, adding micro de-click fades, and optional jump-cut punch-in.
 */
export function applyRoughCutToTimeline(
  project: EditAhProject,
  assetId: string
): { project: EditAhProject; sliceCount: number; savedTicks: number } {
  const asset = project.assets[assetId];
  const transcript = project.transcripts[assetId];
  if (!asset || !transcript) {
    return { project, sliceCount: 0, savedTicks: 0 };
  }

  const intervals = computeKeepIntervalsFromTranscript(
    transcript,
    project.roughCut,
    asset.durationTicks
  );
  if (intervals.length === 0) {
    return { project, sliceCount: 0, savedTicks: 0 };
  }

  const next: EditAhProject = {
    ...project,
    updatedAt: new Date().toISOString(),
    settings: {
      ...project.settings,
      autoDucking: { ...project.settings.autoDucking },
    },
    assets: { ...project.assets },
    roughCut: { ...project.roughCut, customGlossary: [...project.roughCut.customGlossary], ignoredFillers: [...project.roughCut.ignoredFillers] },
    captions: { ...project.captions },
    customFonts: project.customFonts.map((f) => ({ ...f })),
    customLuts: (project.customLuts ?? []).map((l) => ({ ...l })),
    transcripts: Object.fromEntries(
      Object.entries(project.transcripts).map(([k, v]) => [k, cloneTranscript(v)])
    ),
    tracks: project.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => ({
        ...c,
        transform: { ...c.transform },
        audio: {
          ...c.audio,
          keyframes: c.audio.keyframes ? c.audio.keyframes.map((k) => ({ ...k })) : [],
        },
      })),
    })),
  };

  const mainTrack = next.tracks.find((t) => t.role === "main");
  const dialogueTrack = next.tracks.find((t) => t.role === "dialogue");
  if (!mainTrack) return { project, sliceCount: 0, savedTicks: 0 };

  // Remove old slices belonging strictly to this asset on V1/A1 before writing tight slices
  mainTrack.clips = mainTrack.clips.filter((c) => c.assetId !== assetId);
  if (dialogueTrack) {
    dialogueTrack.clips = dialogueTrack.clips.filter((c) => c.assetId !== assetId);
  }

  let cursor = 0;
  let totalKept = 0;
  const newVideoClips: TimelineClip[] = [];
  const newAudioClips: TimelineClip[] = [];

  intervals.forEach((iv, idx) => {
    const dur = iv.endTicks - iv.startTicks;
    const linkGroupId = asset.hasAudio ? makeUniqueId("link") : undefined;
    const applyPunch = project.roughCut.autoPunchIn && idx % 2 === 1;
    const scale = applyPunch ? clamp(project.roughCut.punchInScale, 1, 1.25) : 1;

    newVideoClips.push({
      id: makeUniqueId("clip-v"),
      assetId,
      label: asset.name,
      kind: "video",
      linkGroupId,
      timelineStartTicks: cursor,
      durationTicks: dur,
      sourceInTicks: iv.startTicks,
      sourceOutTicks: iv.endTicks,
      speed: 1,
      preservePitch: true,
      transform: { ...DEFAULT_CLIP_TRANSFORM, scale },
      audio: { ...DEFAULT_AUDIO_CLIP_SETTINGS, autoDeClickMs: project.roughCut.deClickMs },
      roughCutMeta: {
        origin: "auto-silence",
        punchInApplied: applyPunch,
        segmentId: iv.segmentId,
      },
    });

    if (asset.hasAudio && dialogueTrack && linkGroupId) {
      newAudioClips.push({
        id: makeUniqueId("clip-a"),
        assetId,
        label: asset.name,
        kind: "audio",
        linkGroupId,
        timelineStartTicks: cursor,
        durationTicks: dur,
        sourceInTicks: iv.startTicks,
        sourceOutTicks: iv.endTicks,
        speed: 1,
        preservePitch: true,
        transform: { ...DEFAULT_CLIP_TRANSFORM },
        audio: {
          ...DEFAULT_AUDIO_CLIP_SETTINGS,
          autoDeClickMs: project.roughCut.deClickMs,
          keyframes: [],
        },
        roughCutMeta: {
          origin: "auto-silence",
          segmentId: iv.segmentId,
        },
      });
    }

    cursor += dur;
    totalKept += dur;
  });

  mainTrack.clips.push(...newVideoClips);
  mainTrack.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
  if (dialogueTrack && newAudioClips.length > 0) {
    dialogueTrack.clips.push(...newAudioClips);
    dialogueTrack.clips.sort((a, b) => a.timelineStartTicks - b.timelineStartTicks);
  }

  return {
    project: next,
    sliceCount: intervals.length,
    savedTicks: Math.max(0, asset.durationTicks - totalKept),
  };
}

export function setAssetTranscript(
  project: EditAhProject,
  transcript: AssetTranscript
): EditAhProject {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    transcripts: {
      ...project.transcripts,
      [transcript.assetId]: cloneTranscript(transcript),
    },
  };
}

export function updateRoughCutConfig(
  project: EditAhProject,
  patch: Partial<RoughCutConfig>
): EditAhProject {
  let nextCfg: RoughCutConfig = {
    ...project.roughCut,
    customGlossary: [...project.roughCut.customGlossary],
    ignoredFillers: [...project.roughCut.ignoredFillers],
  };

  if (patch.pacing && patch.pacing !== "custom" && patch.pacing in ROUGH_CUT_PACING_PRESETS) {
    const preset = ROUGH_CUT_PACING_PRESETS[patch.pacing as Exclude<RoughCutPacingId, "custom">];
    nextCfg = {
      ...nextCfg,
      pacing: preset.id,
      ...preset.values,
    };
  }

  nextCfg = {
    ...nextCfg,
    ...patch,
    minSilenceMs: Math.round(clamp(patch.minSilenceMs ?? nextCfg.minSilenceMs, 150, 2000)),
    silenceThresholdDb: Number(
      clamp(patch.silenceThresholdDb ?? nextCfg.silenceThresholdDb, -55, -15).toFixed(1)
    ),
    prePadMs: Math.round(clamp(patch.prePadMs ?? nextCfg.prePadMs, 0, 400)),
    postPadMs: Math.round(clamp(patch.postPadMs ?? nextCfg.postPadMs, 0, 400)),
    punchInScale: Number(clamp(patch.punchInScale ?? nextCfg.punchInScale, 1, 1.25).toFixed(2)),
    deClickMs: Math.round(clamp(patch.deClickMs ?? nextCfg.deClickMs, 0, 30)),
  };

  return {
    ...project,
    updatedAt: new Date().toISOString(),
    roughCut: nextCfg,
  };
}

export function toggleTranscriptWord(
  project: EditAhProject,
  assetId: string,
  wordId: string
): EditAhProject {
  const tr = project.transcripts[assetId];
  if (!tr) return project;
  const nextTr = cloneTranscript(tr);
  const word = nextTr.words.find((w) => w.id === wordId);
  if (!word) return project;

  if (word.status === "keep") {
    word.status = "cut-manual";
    word.reason = "Dipotong manual";
  } else {
    word.status = "keep";
    delete word.reason;
  }
  nextTr.updatedAt = new Date().toISOString();
  return setAssetTranscript(project, nextTr);
}

export function editTranscriptWordText(
  project: EditAhProject,
  assetId: string,
  wordId: string,
  newText: string
): EditAhProject {
  const tr = project.transcripts[assetId];
  if (!tr) return project;
  const cleaned = newText.trim();
  if (!cleaned) return project;
  const nextTr = cloneTranscript(tr);
  const word = nextTr.words.find((w) => w.id === wordId);
  if (!word) return project;
  word.text = cleaned;
  word.manuallyEdited = true;
  nextTr.updatedAt = new Date().toISOString();
  return setAssetTranscript(project, nextTr);
}

/**
 * Preserves explicit manual word text corrections and manual cut markers
 * when re-running transcription on the same asset.
 */
export function mergeManualTranscriptEdits(
  previous: AssetTranscript | undefined,
  fresh: AssetTranscript
): AssetTranscript {
  if (!previous || previous.words.length === 0 || fresh.words.length === 0) {
    return fresh;
  }
  const next = cloneTranscript(fresh);
  const toleranceTicks = secondsToTicks(0.5);
  const protectedPrev = previous.words.filter(
    (w) => w.manuallyEdited === true || w.status === "cut-manual"
  );
  if (protectedPrev.length === 0) return next;

  const usedPrevIds = new Set<string>();

  for (const w of next.words) {
    const winStart = w.startTicks - toleranceTicks;
    const winEnd = w.endTicks + toleranceTicks;
    const freshMid = (w.startTicks + w.endTicks) / 2;

    let best: TranscriptWord | null = null;
    let bestDist = Number.POSITIVE_INFINITY;

    for (const prev of protectedPrev) {
      if (usedPrevIds.has(prev.id)) continue;
      const prevMid = (prev.startTicks + prev.endTicks) / 2;
      if (prevMid < winStart || prevMid > winEnd) continue;
      const dist = Math.abs(prevMid - freshMid);
      if (dist < bestDist) {
        bestDist = dist;
        best = prev;
      }
    }

    if (!best) continue;
    usedPrevIds.add(best.id);

    if (best.manuallyEdited) {
      w.text = best.text;
      w.manuallyEdited = true;
    }
    if (best.status === "cut-manual") {
      w.status = "cut-manual";
      w.reason = best.reason ?? "Dipotong manual";
    }
  }

  return next;
}

interface WhisperJsonToken {
  text?: string;
  offsets?: { from?: number; to?: number };
  p?: number;
}

interface WhisperJsonSegment {
  text?: string;
  offsets?: { from?: number; to?: number };
  tokens?: WhisperJsonToken[];
}

function isWhisperSpecialToken(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^\[_[^\]]*\]$/.test(trimmed)) return true;
  if (/^\[[A-Z0-9_\s]+\]$/.test(trimmed)) return true;
  if (/^<\|[^>]*\|>$/.test(trimmed)) return true;
  return false;
}

function toSafeTicks(ms: number | undefined): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, secondsToTicks((ms as number) / 1000));
}

/**
 * Parses `whisper-cli -ojf` JSON output into an EditAh! AssetTranscript
 * with clean whole-word timestamps in timeline ticks (240,000 ticks/sec).
 */
export function parseWhisperCppJsonToTranscript(
  raw: unknown,
  assetId: string,
  language: "id" | "en" | "id-en" = "id"
): AssetTranscript {
  const root = raw as { transcription?: WhisperJsonSegment[] } | null;
  const rawSegs = Array.isArray(root?.transcription) ? root.transcription : [];

  const segments: TranscriptSegment[] = [];
  const words: TranscriptWord[] = [];
  let cursorTicks = 0;
  const minWordTicks = Math.max(1200, Math.round(secondsToTicks(0.04)));

  for (const seg of rawSegs) {
    const segStartMs = seg.offsets?.from ?? 0;
    const segEndMs = seg.offsets?.to ?? segStartMs;
    const segStartTicks = toSafeTicks(segStartMs);
    const segEndTicks = Math.max(segStartTicks + minWordTicks, toSafeTicks(segEndMs));
    const segId = makeUniqueId("seg");
    const segWords: TranscriptWord[] = [];

    if (Array.isArray(seg.tokens) && seg.tokens.length > 0) {
      let current: {
        text: string;
        startTicks: number;
        endTicks: number;
        probSum: number;
        probCount: number;
      } | null = null;

      const flushCurrent = () => {
        if (!current) return;
        const cleaned = current.text.trim();
        if (cleaned.length > 0 && !isWhisperSpecialToken(cleaned)) {
          const prevEnd = segWords.length > 0
            ? segWords[segWords.length - 1].endTicks
            : segStartTicks;
          const start = Math.max(prevEnd, current.startTicks);
          const end = Math.max(start + minWordTicks, current.endTicks);
          segWords.push({
            id: makeUniqueId("w"),
            text: cleaned,
            startTicks: start,
            endTicks: end,
            confidence:
              current.probCount > 0
                ? Number(clamp(current.probSum / current.probCount, 0.05, 1).toFixed(3))
                : 0.85,
            status: "keep",
            segmentId: segId,
          });
        }
        current = null;
      };

      for (const tok of seg.tokens) {
        const rawText = typeof tok.text === "string" ? tok.text : "";
        if (isWhisperSpecialToken(rawText)) continue;

        const tokStart = toSafeTicks(tok.offsets?.from ?? segStartMs);
        const tokEnd = Math.max(tokStart + minWordTicks, toSafeTicks(tok.offsets?.to ?? segEndMs));
        const prob = typeof tok.p === "number" && Number.isFinite(tok.p) ? tok.p : 0.85;
        const startsNewWord = /^\s/.test(rawText);
        const piece = rawText.replace(/^\s+/, "");
        if (!piece) continue;

        if (!current || startsNewWord) {
          flushCurrent();
          current = {
            text: piece,
            startTicks: tokStart,
            endTicks: tokEnd,
            probSum: prob,
            probCount: 1,
          };
        } else {
          // Attach subword token or trailing punctuation to previous word
          current.text += piece;
          current.endTicks = Math.max(current.endTicks, tokEnd);
          current.probSum += prob;
          current.probCount += 1;
        }
      }
      flushCurrent();
    }

    // Fallback: proportional distribution across segment offsets when tokens absent
    if (segWords.length === 0) {
      const cleanedSeg = String(seg.text ?? "")
        .replace(/\[[^\]]*\]/g, " ")
        .replace(/<\|[^>]*\|>/g, " ")
        .trim();
      const parts = cleanedSeg.split(/\s+/).filter(Boolean);
      if (parts.length > 0) {
        const totalChars = Math.max(1, parts.reduce((acc, p) => acc + p.length, 0));
        const span = Math.max(minWordTicks * parts.length, segEndTicks - segStartTicks);
        let pos = segStartTicks;
        for (const p of parts) {
          const share = Math.max(minWordTicks, Math.round((p.length / totalChars) * span));
          segWords.push({
            id: makeUniqueId("w"),
            text: p,
            startTicks: pos,
            endTicks: pos + share,
            confidence: 0.78,
            status: "keep",
            segmentId: segId,
          });
          pos += share;
        }
      }
    }

    if (segWords.length === 0) continue;

    const realStart = segWords[0].startTicks;
    const realEnd = segWords[segWords.length - 1].endTicks;

    if (realStart > cursorTicks + secondsToTicks(0.08)) {
      segments.push({
        id: makeUniqueId("seg"),
        startTicks: cursorTicks,
        endTicks: realStart,
        energyScore: 0.05,
        kind: "silence",
      });
    }

    segments.push({
      id: segId,
      startTicks: realStart,
      endTicks: realEnd,
      energyScore: 0.88,
      kind: "speech",
    });

    words.push(...segWords);
    cursorTicks = Math.max(cursorTicks, realEnd);
  }

  return {
    assetId,
    language,
    provider: "whisper-local",
    updatedAt: new Date().toISOString(),
    segments,
    words,
  };
}

export function updateCaptionConfig(
  project: EditAhProject,
  patch: Partial<CaptionConfig>
): EditAhProject {
  let nextCap: CaptionConfig = { ...project.captions };

  if (patch.styleId && patch.styleId in CAPTION_STYLE_PRESETS && patch.styleId !== nextCap.styleId) {
    const preset = CAPTION_STYLE_PRESETS[patch.styleId];
    nextCap = {
      ...nextCap,
      styleId: preset.id,
      wordsPerBeat: preset.wordsPerBeat,
      fontSizePx: preset.fontSizePx,
      primaryColor: preset.primaryColor,
      activeColor: preset.activeColor,
      outlineColor: preset.outlineColor,
      bgColor: preset.bgColor,
      uppercase: preset.uppercase,
    };
  }

  nextCap = {
    ...nextCap,
    ...patch,
    wordsPerBeat: Math.round(clamp(patch.wordsPerBeat ?? nextCap.wordsPerBeat, 1, 4)),
    fontSizePx: Math.round(clamp(patch.fontSizePx ?? nextCap.fontSizePx, 24, 84)),
  };

  return {
    ...project,
    updatedAt: new Date().toISOString(),
    captions: nextCap,
  };
}

export function addCustomFontRecord(
  project: EditAhProject,
  font: CustomFontRecord
): EditAhProject {
  const exists = project.customFonts.some((f) => f.fileName === font.fileName);
  const nextFonts = exists
    ? project.customFonts.map((f) => (f.fileName === font.fileName ? font : f))
    : [...project.customFonts, font];
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    customFonts: nextFonts,
  };
}

export function findPrimaryRoughCutAssetId(project: EditAhProject): string | null {
  const mainTrack = project.tracks.find((t) => t.role === "main");
  const firstVideoClip = mainTrack?.clips.find((c) => c.kind === "video");
  if (firstVideoClip) return firstVideoClip.assetId;
  const anyVideo = Object.values(project.assets).find((a) => a.kind === "video");
  return anyVideo?.id ?? null;
}

export function computeWordDurationLabel(words: TranscriptWord[]): number {
  return words.filter((w) => w.status === "keep").length;
}
