import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  addAssetToTimeline,
  addGraphicOverlay,
  applyEssentialSoundPreset,
  createDefaultProject,
  secondsToTicks,
} from "../packages/core/dist/index.js";
import {
  exportProjectToMp4,
  probeHardwareCapabilities,
  probeMediaFile,
  transcribeMediaWithLocalWhisper,
} from "../packages/engine/dist/index.js";

const execFileAsync = promisify(execFile);
const ROOT = "C:\\Projects\\edit-ah";
const CORPUS_DIR = path.join(ROOT, ".editah-cache", "benchmark-corpus");
const AI_DIR = path.join(ROOT, ".editah-cache", "ai");

async function runFfmpeg(args) {
  await execFileAsync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    timeout: 120_000,
  });
}

async function probeStreamDurations(filePath) {
  const { stdout } = await execFileAsync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,duration",
      "-of",
      "json",
      filePath,
    ],
    { timeout: 10_000 }
  );
  const parsed = JSON.parse(stdout);
  const video = parsed.streams.find((s) => s.codec_type === "video");
  const audio = parsed.streams.find((s) => s.codec_type === "audio");
  return {
    videoDurSec: video ? Number(video.duration) : null,
    audioDurSec: audio ? Number(audio.duration) : null,
  };
}

function normalizeWords(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function computeWer(reference, hypothesis) {
  const ref = normalizeWords(reference);
  const hyp = normalizeWords(hypothesis);
  const m = ref.length;
  const n = hyp.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  const distance = dp[m][n];
  return {
    referenceWordCount: m,
    hypothesisWordCount: n,
    editDistance: distance,
    werPercent: Number(((distance / Math.max(1, m)) * 100).toFixed(2)),
  };
}

async function main() {
  await fs.mkdir(CORPUS_DIR, { recursive: true });
  const hw = await probeHardwareCapabilities();
  console.log("=== EDITAH! FASE 2 AUTOMATED BENCHMARK ===");
  console.log("OS:", os.platform(), os.release(), "| CPU:", hw.cpuModel, `(${hw.cpuCores}T)`);
  console.log("RAM:", hw.totalRamGb, "GB | Encoder:", hw.bestEncoderLabel, "| FFmpeg:", hw.ffmpegVersion);

  // 1. Generate deterministic test corpus
  const files = {
    h720p30: path.join(CORPUS_DIR, "h264_720p30.mp4"),
    h1080p30: path.join(CORPUS_DIR, "h264_1080p30.mp4"),
    h1080p60: path.join(CORPUS_DIR, "h264_1080p60.mp4"),
    vfrMobile: path.join(CORPUS_DIR, "vfr_mobile.mp4"),
    corrupt: path.join(CORPUS_DIR, "corrupt_truncated.mp4"),
    gate60s: path.join(CORPUS_DIR, "gate0_60s.mp4"),
    gate60sOut: path.join(CORPUS_DIR, "gate0_60s_export.mp4"),
    ttsWav: path.join(CORPUS_DIR, "wer_tts_baseline.wav"),
  };

  console.log("\n[1/4] Generating test corpus...");
  await runFfmpeg([
    "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=5",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=5",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-ac", "2", "-ar", "48000", files.h720p30,
  ]);
  await runFfmpeg([
    "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=30:duration=5",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=5",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-ac", "2", "-ar", "48000", files.h1080p30,
  ]);
  await runFfmpeg([
    "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=60:duration=5",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=5",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-ac", "2", "-ar", "48000", files.h1080p60,
  ]);
  await runFfmpeg([
    "-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=30:duration=5",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100:duration=5",
    "-vf", "setpts=PTS*(1+0.05*sin(T))", "-fps_mode", "vfr",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-ac", "2", "-ar", "44100", files.vfrMobile,
  ]);
  await fs.writeFile(files.corrupt, Buffer.alloc(256, 0xab));
  await runFfmpeg([
    "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=60",
    "-f", "lavfi", "-i", "sine=frequency=330:sample_rate=48000:duration=60",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-ac", "2", "-ar", "48000", files.gate60s,
  ]);

  // 2. Probe corpus + verify corrupt fails gracefully
  console.log("[2/4] Probing corpus & corrupt-media handling...");
  const probeResults = {};
  for (const [key, fp] of [
    ["h720p30", files.h720p30],
    ["h1080p30", files.h1080p30],
    ["h1080p60", files.h1080p60],
    ["vfrMobile", files.vfrMobile],
    ["gate60s", files.gate60s],
  ]) {
    const a = await probeMediaFile(fp, key, path.basename(fp));
    probeResults[key] = {
      width: a.width,
      height: a.height,
      fps: a.fps,
      isVfr: a.isVfr,
      codec: a.codec,
      sampleRate: a.sampleRate,
      durationSec: Number((a.durationTicks / 240_000).toFixed(2)),
    };
  }
  let corruptHandledCleanly = false;
  let corruptMessage = "";
  try {
    await probeMediaFile(files.corrupt, "corrupt", "corrupt_truncated.mp4");
  } catch (err) {
    corruptHandledCleanly = true;
    corruptMessage = err instanceof Error ? err.message : String(err);
  }
  console.log("  Corrupt media handled cleanly:", corruptHandledCleanly);

  // 3. Gate 0 60-second export & A/V sync drift benchmark
  console.log("[3/4] Running Gate 0 60-second export + A/V sync drift benchmark...");
  const gateAsset = await probeMediaFile(files.gate60s, "gate60s", "gate0_60s.mp4");
  let project = createDefaultProject("Gate 0 60s Benchmark");
  project.settings.aspectRatio = "16:9";
  project.settings.width = 1280;
  project.settings.height = 720;
  project = addAssetToTimeline(project, gateAsset).project;
  project = applyEssentialSoundPreset(project, "a1-dialogue", "clear-talking-head");
  project = addGraphicOverlay(project, {
    kind: "text",
    label: "Judul Uji",
    text: "EditAh Gate 0 Benchmark",
    startTicks: secondsToTicks(1),
    durationTicks: secondsToTicks(58),
    x: 0,
    y: -0.4,
    widthPct: 60,
    fontSizePx: 40,
    color: "#FFFDF9",
    bgColor: "#111318",
    opacity: 0.9,
  }).project;

  const memBeforeMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));
  const exportRes = await exportProjectToMp4({
    project,
    request: { resolution: "720p", fps: 30, preferredEncoder: hw.bestEncoder },
    assetPaths: { [gateAsset.id]: files.gate60s },
    outputPath: files.gate60sOut,
    encoder: hw.bestEncoder,
  });
  const memAfterMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));
  const streamDurs = await probeStreamDurations(files.gate60sOut);
  const driftMs =
    streamDurs.videoDurSec !== null && streamDurs.audioDurSec !== null
      ? Number((Math.abs(streamDurs.videoDurSec - streamDurs.audioDurSec) * 1000).toFixed(2))
      : null;
  const driftFrames = driftMs !== null ? Number(((driftMs / 1000) * 30).toFixed(2)) : null;

  console.log(
    `  EXPORT_60S: encoder=${exportRes.encoderUsed} elapsed=${exportRes.exportDurationMs}ms rt=${exportRes.realtimeFactor}x size=${(exportRes.sizeBytes / (1024 * 1024)).toFixed(2)}MB`
  );
  console.log(
    `  AV_SYNC: video=${streamDurs.videoDurSec}s audio=${streamDurs.audioDurSec}s drift=${driftMs}ms (${driftFrames} frames @ 30fps)`
  );
  console.log(
    `  LOUDNESS: ${exportRes.integratedLufs} LUFS | truePeak=${exportRes.truePeakDbtp} dBTP | RSS=${memBeforeMb}->${memAfterMb} MB`
  );

  // 4. Local Whisper synthetic TTS baseline WER benchmark
  console.log("[4/4] Running local Whisper synthetic TTS baseline WER benchmark...");
  const referenceText = "Video editing becomes fast and simple. Export clean captions right on your laptop.";
  const psSpeech = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${files.ttsWav}'); $s.Speak('${referenceText}'); $s.Dispose()`;
  await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", psSpeech], {
    timeout: 20_000,
  });

  let whisperBench = null;
  try {
    const wr = await transcribeMediaWithLocalWhisper({
      aiRoot: AI_DIR,
      mediaPath: files.ttsWav,
      assetId: "wer-tts",
      modelId: "tiny-q5_1",
      language: "en",
    });
    const hyp = wr.transcript.words.map((w) => w.text).join(" ");
    const wer = computeWer(referenceText, hyp);
    let monotonic = true;
    for (let i = 1; i < wr.transcript.words.length; i++) {
      if (wr.transcript.words[i].startTicks < wr.transcript.words[i - 1].endTicks) {
        monotonic = false;
      }
    }
    whisperBench = {
      modelId: wr.modelId,
      inferenceMs: wr.inferenceMs,
      referenceText,
      hypothesisText: hyp,
      ...wer,
      monotonicTimestamps: monotonic,
      note: "Synthetic English TTS baseline only; Indonesian held-out human speech corpus still required.",
    };
    console.log(
      `  WHISPER_TTS: inference=${wr.inferenceMs}ms WER=${wer.werPercent}% monotonic=${monotonic} hyp="${hyp}"`
    );
  } catch (err) {
    whisperBench = {
      skipped: true,
      reason: err instanceof Error ? err.message : String(err),
    };
    console.log("  WHISPER_TTS skipped:", whisperBench.reason);
  }

  const summary = {
    measuredAt: new Date().toISOString(),
    environment: {
      os: `${os.platform()} ${os.release()}`,
      cpuModel: hw.cpuModel,
      cpuCores: hw.cpuCores,
      totalRamGb: hw.totalRamGb,
      ffmpegVersion: hw.ffmpegVersion,
      bestEncoder: hw.bestEncoder,
      bestEncoderLabel: hw.bestEncoderLabel,
      nodeVersion: process.version,
    },
    corpusProbes: probeResults,
    corruptMedia: { handledCleanly: corruptHandledCleanly, message: corruptMessage },
    gate0Export60s: {
      encoderUsed: exportRes.encoderUsed,
      exportDurationMs: exportRes.exportDurationMs,
      realtimeFactor: exportRes.realtimeFactor,
      sizeBytes: exportRes.sizeBytes,
      videoDurationSec: streamDurs.videoDurSec,
      audioDurationSec: streamDurs.audioDurSec,
      avDriftMs: driftMs,
      avDriftFrames30fps: driftFrames,
      integratedLufs: exportRes.integratedLufs,
      truePeakDbtp: exportRes.truePeakDbtp,
      overlaysRenderedCount: exportRes.overlaysRenderedCount,
      rssBeforeMb: memBeforeMb,
      rssAfterMb: memAfterMb,
      verified: exportRes.verified,
    },
    whisperTtsBaseline: whisperBench,
  };

  const outJson = path.join(CORPUS_DIR, "fase2-results.json");
  await fs.writeFile(outJson, JSON.stringify(summary, null, 2), "utf8");
  console.log("\nSAVED:", outJson);
}

main().catch((err) => {
  console.error("BENCHMARK_FAILED:", err);
  process.exit(1);
});
