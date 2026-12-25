import {
  AssetTranscript,
  CAPTION_STYLE_PRESETS,
  CaptionConfig,
  EditAhProject,
  makeUniqueId,
  TranscriptSegment,
  TranscriptWord,
} from "./schema.js";
import { secondsToTicks, ticksToSeconds } from "./timebase.js";

export interface CaptionWordTiming {
  id: string;
  text: string;
  startTicks: number;
  endTicks: number;
}

export interface CaptionBeat {
  id: string;
  startTicks: number;
  endTicks: number;
  words: CaptionWordTiming[];
}

/**
 * Strips bracketed `[Chorus]` and parenthesized `(note)` segments from text.
 */
export function stripBracketedNotes(text: string): string {
  return text
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTokenWithBracketState(
  token: string,
  state: { squareDepth: number; parenDepth: number }
): string {
  let out = "";
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === "[") {
      state.squareDepth += 1;
    } else if (ch === "]") {
      if (state.squareDepth > 0) state.squareDepth -= 1;
      else out += ch;
    } else if (ch === "(") {
      state.parenDepth += 1;
    } else if (ch === ")") {
      if (state.parenDepth > 0) state.parenDepth -= 1;
      else out += ch;
    } else if (state.squareDepth === 0 && state.parenDepth === 0) {
      out += ch;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

/**
 * Projects kept transcript words onto the canonical timeline, strictly following
 * every split, trim, speed change, and Auto Rough Cut splice.
 */
export function buildActiveCaptionBeats(project: EditAhProject): CaptionBeat[] {
  const sourceTrack =
    project.tracks.find((t) => t.role === "main" && t.clips.length > 0) ??
    project.tracks.find((t) => t.role === "dialogue" && t.clips.length > 0);
  if (!sourceTrack) return [];

  const sortedClips = [...sourceTrack.clips].sort(
    (a, b) => a.timelineStartTicks - b.timelineStartTicks
  );
  const hideBrackets = Boolean(project.captions.hideBracketedNotes);

  const mappedWords: CaptionWordTiming[] = [];
  for (const clip of sortedClips) {
    const tr = project.transcripts[clip.assetId];
    if (!tr || tr.words.length === 0) continue;

    const bracketState = { squareDepth: 0, parenDepth: 0 };
    for (const w of tr.words) {
      if (w.status !== "keep") continue;
      const mid = (w.startTicks + w.endTicks) / 2;
      if (mid < clip.sourceInTicks || mid > clip.sourceOutTicks) continue;

      let text = w.text;
      if (hideBrackets) {
        text = stripTokenWithBracketState(text, bracketState);
        if (!text) continue;
      }

      const relStart = Math.max(0, w.startTicks - clip.sourceInTicks);
      const relEnd = Math.min(clip.sourceOutTicks - clip.sourceInTicks, w.endTicks - clip.sourceInTicks);
      if (relEnd <= relStart) continue;

      const tlStart = Math.round(clip.timelineStartTicks + relStart / clip.speed);
      const tlEnd = Math.round(clip.timelineStartTicks + relEnd / clip.speed);
      if (tlEnd <= tlStart) continue;

      mappedWords.push({
        id: `${clip.id}-${w.id}`,
        text,
        startTicks: tlStart,
        endTicks: tlEnd,
      });
    }
  }

  if (mappedWords.length === 0) return [];
  mappedWords.sort((a, b) => a.startTicks - b.startTicks);

  const wordsPerBeat = Math.min(4, Math.max(1, Math.round(project.captions.wordsPerBeat || 3)));
  const gapBreakTicks = secondsToTicks(0.35);

  const beats: CaptionBeat[] = [];
  let bucket: CaptionWordTiming[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    beats.push({
      id: `beat-${beats.length}`,
      startTicks: bucket[0].startTicks,
      endTicks: bucket[bucket.length - 1].endTicks,
      words: [...bucket],
    });
    bucket = [];
  };

  for (let i = 0; i < mappedWords.length; i++) {
    const w = mappedWords[i];
    const prev = bucket[bucket.length - 1];
    if (prev && w.startTicks - prev.endTicks > gapBreakTicks) {
      flush();
    }
    bucket.push(w);
    const endsSentence = /[.!?]$/.test(w.text);
    if (bucket.length >= wordsPerBeat || endsSentence) {
      flush();
    }
  }
  flush();
  return beats;
}

export function getActiveCaptionBeatAtTick(
  beats: CaptionBeat[],
  tick: number
): { beat: CaptionBeat; activeWordIndex: number } | null {
  const safeTick = Math.max(0, Math.round(tick));
  for (const beat of beats) {
    if (safeTick >= beat.startTicks && safeTick <= beat.endTicks) {
      let activeIdx = beat.words.findIndex(
        (w) => safeTick >= w.startTicks && safeTick <= w.endTicks
      );
      if (activeIdx === -1) {
        // Hold nearest preceding word during short intra-beat gaps
        activeIdx = 0;
        for (let i = 0; i < beat.words.length; i++) {
          if (safeTick >= beat.words[i].startTicks) activeIdx = i;
        }
      }
      return { beat, activeWordIndex: activeIdx };
    }
  }
  return null;
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, "0");
}

export function formatSrtTimestamp(ticks: number): string {
  const totalMs = Math.max(0, Math.round(ticksToSeconds(ticks) * 1000));
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const s = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${String(ms).padStart(3, "0")}`;
}

function formatAssTimestamp(ticks: number): string {
  const totalCs = Math.max(0, Math.round(ticksToSeconds(ticks) * 100));
  const h = Math.floor(totalCs / 360_000);
  const m = Math.floor((totalCs % 360_000) / 6_000);
  const s = Math.floor((totalCs % 6_000) / 100);
  const cs = totalCs % 100;
  return `${h}:${pad2(m)}:${pad2(s)}.${pad2(cs)}`;
}

/**
 * Converts #RRGGBB or rgba(r,g,b,a) CSS colors to ASS &HAABBGGRR format.
 * Note: ASS alpha is inverted (00 = opaque, FF = transparent).
 */
export function cssHexToAssBgr(hex: string, alphaHex = "00"): string {
  const trimmed = hex.trim();
  const rgbaMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (rgbaMatch) {
    const r = Math.min(255, Math.max(0, Number(rgbaMatch[1]))).toString(16).padStart(2, "0").toUpperCase();
    const g = Math.min(255, Math.max(0, Number(rgbaMatch[2]))).toString(16).padStart(2, "0").toUpperCase();
    const b = Math.min(255, Math.max(0, Number(rgbaMatch[3]))).toString(16).padStart(2, "0").toUpperCase();
    const aFloat = rgbaMatch[4] !== undefined ? Math.min(1, Math.max(0, Number(rgbaMatch[4]))) : 1;
    const assA = Math.round((1 - aFloat) * 255).toString(16).padStart(2, "0").toUpperCase();
    return `&H${assA}${b}${g}${r}`;
  }
  const cleaned = trimmed.replace(/^#/, "");
  if (cleaned.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `&H${alphaHex}FFFFFF`;
  }
  const rr = cleaned.slice(0, 2).toUpperCase();
  const gg = cleaned.slice(2, 4).toUpperCase();
  const bb = cleaned.slice(4, 6).toUpperCase();
  return `&H${alphaHex}${bb}${gg}${rr}`;
}

export function generateSrtFromBeats(beats: CaptionBeat[]): string {
  return beats
    .map((beat, idx) => {
      const text = beat.words.map((w) => w.text).join(" ");
      return `${idx + 1}\n${formatSrtTimestamp(beat.startTicks)} --> ${formatSrtTimestamp(beat.endTicks)}\n${text}`;
    })
    .join("\n\n");
}

function sanitizeAssText(raw: string): string {
  return raw.replace(/[{}]/g, "").replace(/\r?\n/g, " ");
}

/**
 * Generates an ASS v4.00+ subtitle script with per-word dynamic color highlight
 * and subtle pop scale matching live Preview Monitor rendering.
 */
export function generateAssFromBeats(
  beats: CaptionBeat[],
  config: CaptionConfig,
  width: number,
  height: number
): string {
  const preset = CAPTION_STYLE_PRESETS[config.styleId];
  const primary = cssHexToAssBgr(config.primaryColor, "00");
  const active = cssHexToAssBgr(config.activeColor, "00");
  const isBoxStyle =
    preset?.boxMode === "box" ||
    (config.bgColor !== "transparent" && Boolean(config.bgColor));
  const outline = isBoxStyle
    ? cssHexToAssBgr(config.bgColor, "20")
    : cssHexToAssBgr(config.outlineColor, "00");
  const backColour = isBoxStyle
    ? cssHexToAssBgr(config.bgColor, "20")
    : "&H80000000";
  const borderStyle = isBoxStyle ? 3 : 1;
  const outlinePx = preset?.outlinePx ?? (isBoxStyle ? 8 : 4);
  const shadowPx = preset?.shadowPx ?? (isBoxStyle ? 0 : 2);
  const italicFlag = preset?.italic ? -1 : 0;
  const spacing = preset?.letterSpacing ?? 0;
  const anim = preset?.animation ?? "pop";

  const scaleFactor = height >= 1600 ? 1.15 : 0.85;
  const fontSize = Math.round(config.fontSizePx * scaleFactor);
  const alignment = config.position === "top-safe" ? 8 : config.position === "center" ? 5 : 2;
  const marginV =
    config.position === "bottom-safe"
      ? Math.round(height * 0.19)
      : config.position === "top-safe"
        ? Math.round(height * 0.13)
        : 20;
  const fontName = config.fontFamily.replace(/,/g, " ").trim() || "Arial";

  const lines: string[] = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: EditAh,${fontName},${fontSize},${primary},${active},${outline},${backColour},-1,${italicFlag},0,0,100,100,${spacing},0,${borderStyle},${outlinePx},${shadowPx},${alignment},48,48,${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  for (const beat of beats) {
    if (anim === "sweep") {
      // Smooth karaoke fill sweep across the whole beat using \kf centiseconds
      const start = beat.startTicks;
      const end = beat.endTicks;
      if (end <= start) continue;
      const rendered = beat.words
        .map((w) => {
          const durCs = Math.max(4, Math.round(ticksToSeconds(w.endTicks - w.startTicks) * 100));
          const txt = sanitizeAssText(config.uppercase ? w.text.toUpperCase() : w.text);
          return `{\\kf${durCs}}${txt}`;
        })
        .join(" ");
      lines.push(
        `Dialogue: 0,${formatAssTimestamp(start)},${formatAssTimestamp(end)},EditAh,,0,0,0,,{\\1c${active}\\2c${primary}}${rendered}`
      );
      continue;
    }

    for (let i = 0; i < beat.words.length; i++) {
      const start = i === 0 ? beat.startTicks : beat.words[i].startTicks;
      const end =
        i === beat.words.length - 1 ? beat.endTicks : beat.words[i + 1].startTicks;
      if (end <= start) continue;

      const prefix = anim === "fade" && i === 0 ? "{\\fad(85,55)}" : "";
      const rendered = beat.words
        .map((w, idx) => {
          const txt = sanitizeAssText(config.uppercase ? w.text.toUpperCase() : w.text);
          if (idx !== i) return txt;
          if (anim === "slam") {
            return `{\\c${active}\\fscx132\\fscy132\\t(0,110,\\fscx100\\fscy100)}${txt}{\\r}`;
          }
          if (anim === "bounce") {
            return `{\\c${active}\\fscx92\\fscy120\\t(0,70,\\fscx112\\fscy96)\\t(70,130,\\fscx104\\fscy104)}${txt}{\\r}`;
          }
          if (anim === "pop") {
            return `{\\c${active}\\fscx114\\fscy114\\t(0,90,\\fscx106\\fscy106)}${txt}{\\r}`;
          }
          return `{\\c${active}}${txt}{\\r}`;
        })
        .join(" ");

      lines.push(
        `Dialogue: 0,${formatAssTimestamp(start)},${formatAssTimestamp(end)},EditAh,,0,0,0,,${prefix}${rendered}`
      );
    }
  }

  return lines.join("\n");
}

function parseSrtTimeToTicks(ts: string): number {
  const m = ts.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!m) return 0;
  const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
  return secondsToTicks(sec);
}

/**
 * Parses an imported .SRT file into word-level timestamped AssetTranscript.
 */
export function parseSrtToTranscript(srtText: string, assetId: string): AssetTranscript {
  const blocks = srtText.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  const segments: TranscriptSegment[] = [];
  const words: TranscriptWord[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const timeLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeLineIdx === -1) continue;
    const [rawStart, rawEnd] = lines[timeLineIdx].split("-->");
    const startTicks = parseSrtTimeToTicks(rawStart);
    const endTicks = Math.max(startTicks + secondsToTicks(0.15), parseSrtTimeToTicks(rawEnd));
    const text = lines.slice(timeLineIdx + 1).join(" ").trim();
    if (!text) continue;

    const segId = makeUniqueId("seg");
    segments.push({
      id: segId,
      startTicks,
      endTicks,
      energyScore: 0.8,
      kind: "speech",
    });

    const tokens = text.split(/\s+/).filter(Boolean);
    const totalWeight = tokens.reduce((acc, t) => acc + Math.max(1, t.length), 0);
    let cursor = startTicks;
    tokens.forEach((tok, idx) => {
      const weight = Math.max(1, tok.length);
      const dur =
        idx === tokens.length - 1
          ? endTicks - cursor
          : Math.round(((endTicks - startTicks) * weight) / totalWeight);
      const wEnd = Math.min(endTicks, cursor + Math.max(1, dur));
      words.push({
        id: makeUniqueId("w"),
        text: tok,
        startTicks: cursor,
        endTicks: wEnd,
        confidence: 0.96,
        status: "keep",
        segmentId: segId,
      });
      cursor = wEnd;
    });
  }

  return {
    assetId,
    language: "id-en",
    provider: "srt-import",
    updatedAt: new Date().toISOString(),
    segments,
    words,
  };
}

/**
 * Aligns a user-provided script proportionally across real FFmpeg VAD speech segments
 * so every word locks cleanly onto actual spoken audio bursts.
 */
export function alignScriptToSpeechSegments(
  scriptText: string,
  segments: TranscriptSegment[],
  assetId: string,
  provider: AssetTranscript["provider"] = "vad-script"
): AssetTranscript {
  const speechSegs = segments.filter((s) => s.kind === "speech" && s.endTicks > s.startTicks);
  const rawLines = scriptText
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const allTokens = rawLines.flatMap((line) => line.split(/\s+/).filter(Boolean));
  const words: TranscriptWord[] = [];

  if (speechSegs.length === 0 || allTokens.length === 0) {
    return {
      assetId,
      language: "id-en",
      provider,
      updatedAt: new Date().toISOString(),
      segments: segments.map((s) => ({ ...s })),
      words: [],
    };
  }

  // Prefer 1-to-1 line mapping when line count matches speech bursts (ideal for sample/script)
  if (rawLines.length === speechSegs.length) {
    speechSegs.forEach((seg, sIdx) => {
      const tokens = rawLines[sIdx].split(/\s+/).filter(Boolean);
      const totalWeight = tokens.reduce((acc, t) => acc + Math.max(1, t.length), 0);
      let cursor = seg.startTicks;
      tokens.forEach((tok, idx) => {
        const w = Math.max(1, tok.length);
        const dur =
          idx === tokens.length - 1
            ? seg.endTicks - cursor
            : Math.round(((seg.endTicks - seg.startTicks) * w) / totalWeight);
        const wEnd = Math.min(seg.endTicks, cursor + Math.max(1, dur));
        words.push({
          id: makeUniqueId("w"),
          text: tok,
          startTicks: cursor,
          endTicks: wEnd,
          confidence: 0.94,
          status: "keep",
          segmentId: seg.id,
        });
        cursor = wEnd;
      });
    });
  } else {
    // Distribute tokens across speech segments weighted by segment duration
    const totalDur = speechSegs.reduce((acc, s) => acc + (s.endTicks - s.startTicks), 0);
    let tokenCursor = 0;
    speechSegs.forEach((seg, sIdx) => {
      const remainingTokens = allTokens.length - tokenCursor;
      if (remainingTokens <= 0) return;
      const segCount =
        sIdx === speechSegs.length - 1
          ? remainingTokens
          : Math.max(
              1,
              Math.round((allTokens.length * (seg.endTicks - seg.startTicks)) / Math.max(1, totalDur))
            );
      const slice = allTokens.slice(tokenCursor, tokenCursor + Math.min(remainingTokens, segCount));
      tokenCursor += slice.length;
      const totalWeight = slice.reduce((acc, t) => acc + Math.max(1, t.length), 0);
      let cursor = seg.startTicks;
      slice.forEach((tok, idx) => {
        const w = Math.max(1, tok.length);
        const dur =
          idx === slice.length - 1
            ? seg.endTicks - cursor
            : Math.round(((seg.endTicks - seg.startTicks) * w) / totalWeight);
        const wEnd = Math.min(seg.endTicks, cursor + Math.max(1, dur));
        words.push({
          id: makeUniqueId("w"),
          text: tok,
          startTicks: cursor,
          endTicks: wEnd,
          confidence: 0.92,
          status: "keep",
          segmentId: seg.id,
        });
        cursor = wEnd;
      });
    });
  }

  return {
    assetId,
    language: "id-en",
    provider,
    updatedAt: new Date().toISOString(),
    segments: segments.map((s) => ({ ...s })),
    words,
  };
}

/**
 * Parses a synced .LRC lyric/subtitle file (including multi-timestamp lines) into
 * word-level timestamped AssetTranscript while ignoring metadata tags ([ar:], [ti:], etc.).
 */
export function parseLrcToTranscript(lrcText: string, assetId: string): AssetTranscript {
  const lines = lrcText.replace(/\r\n/g, "\n").split("\n");
  const timedLines: Array<{ startTicks: number; text: string }> = [];
  const timeTagRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    timeTagRegex.lastIndex = 0;
    while ((match = timeTagRegex.exec(line)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fracRaw = match[3] ?? "";
      const fracSec = fracRaw
        ? Number(fracRaw) / Math.pow(10, fracRaw.length)
        : 0;
      timestamps.push(secondsToTicks(minutes * 60 + seconds + fracSec));
    }
    if (timestamps.length === 0) continue;

    const lyricText = line.replace(timeTagRegex, "").trim();
    if (!lyricText) continue;

    for (const startTicks of timestamps) {
      timedLines.push({ startTicks, text: lyricText });
    }
  }

  timedLines.sort((a, b) => a.startTicks - b.startTicks);

  const segments: TranscriptSegment[] = [];
  const words: TranscriptWord[] = [];

  for (let i = 0; i < timedLines.length; i++) {
    const cur = timedLines[i];
    const next = timedLines[i + 1];
    const endTicks = next
      ? Math.max(
          cur.startTicks + secondsToTicks(0.25),
          Math.min(next.startTicks, cur.startTicks + secondsToTicks(6))
        )
      : cur.startTicks + secondsToTicks(3);

    const segId = makeUniqueId("seg");
    segments.push({
      id: segId,
      startTicks: cur.startTicks,
      endTicks,
      energyScore: 0.8,
      kind: "speech",
    });

    const tokens = cur.text.split(/\s+/).filter(Boolean);
    const totalWeight = tokens.reduce((acc, t) => acc + Math.max(1, t.length), 0);
    let cursor = cur.startTicks;
    tokens.forEach((tok, idx) => {
      const weight = Math.max(1, tok.length);
      const dur =
        idx === tokens.length - 1
          ? endTicks - cursor
          : Math.round(((endTicks - cur.startTicks) * weight) / totalWeight);
      const wEnd = Math.min(endTicks, cursor + Math.max(1, dur));
      words.push({
        id: makeUniqueId("w"),
        text: tok,
        startTicks: cursor,
        endTicks: wEnd,
        confidence: 0.96,
        status: "keep",
        segmentId: segId,
      });
      cursor = wEnd;
    });
  }

  return {
    assetId,
    language: "id-en",
    provider: "lrc-import",
    updatedAt: new Date().toISOString(),
    segments,
    words,
  };
}

/**
 * Permanently removes `[Chorus]` / `(note)` bracketed spans from transcript words
 * without mutating the input project.
 */
export function cleanBracketedNotesInTranscript(
  project: EditAhProject,
  assetId?: string
): { project: EditAhProject; removedCount: number } {
  const targetIds = assetId ? [assetId] : Object.keys(project.transcripts);
  let removedCount = 0;
  const nextTranscripts: Record<string, AssetTranscript> = { ...project.transcripts };

  for (const id of targetIds) {
    const tr = project.transcripts[id];
    if (!tr || !Array.isArray(tr.words) || tr.words.length === 0) continue;

    const bracketState = { squareDepth: 0, parenDepth: 0 };
    const nextWords: TranscriptWord[] = [];
    let assetChanged = false;

    for (const w of tr.words) {
      const cleaned = stripTokenWithBracketState(w.text, bracketState);
      if (!cleaned) {
        removedCount += 1;
        assetChanged = true;
        continue;
      }
      if (cleaned !== w.text) {
        removedCount += 1;
        assetChanged = true;
        nextWords.push({ ...w, text: cleaned });
      } else {
        nextWords.push({ ...w });
      }
    }

    if (assetChanged) {
      nextTranscripts[id] = {
        ...tr,
        updatedAt: new Date().toISOString(),
        segments: tr.segments.map((s) => ({ ...s })),
        words: nextWords,
      };
    }
  }

  if (removedCount === 0) return { project, removedCount: 0 };
  return {
    project: {
      ...project,
      updatedAt: new Date().toISOString(),
      transcripts: nextTranscripts,
    },
    removedCount,
  };
}
