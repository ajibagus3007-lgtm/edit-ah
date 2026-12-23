import { spawn } from "node:child_process";

export interface LoudnessMeasurement {
  integratedLufs: number | null;
  loudnessRangeLu: number | null;
  truePeakDbtp: number | null;
}

export function parseEbur128Summary(stderr: string): LoudnessMeasurement {
  const summaryIdx = stderr.lastIndexOf("Summary:");
  const block = summaryIdx >= 0 ? stderr.slice(summaryIdx) : stderr;

  const iMatch = block.match(/Integrated loudness:\s*[\r\n]+\s*I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/i);
  const lraMatch = block.match(/Loudness range:\s*[\r\n]+\s*LRA:\s*(-?\d+(?:\.\d+)?)\s*LU/i);
  const peakMatch = block.match(/True peak:\s*[\r\n]+\s*Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/i);

  const toFinite = (raw: string | undefined): number | null => {
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Number(n.toFixed(1)) : null;
  };

  return {
    integratedLufs: toFinite(iMatch?.[1]),
    loudnessRangeLu: toFinite(lraMatch?.[1]),
    truePeakDbtp: toFinite(peakMatch?.[1]),
  };
}

/**
 * Runs FFmpeg EBU R128 true-peak loudness analysis on a rendered media file.
 * Returns null fields gracefully when a file has no audio stream.
 */
export async function measureAudioLoudness(filePath: string): Promise<LoudnessMeasurement> {
  return new Promise<LoudnessMeasurement>((resolve) => {
    const proc = spawn("ffmpeg", [
      "-hide_banner",
      "-nostats",
      "-i",
      filePath,
      "-vn",
      "-af",
      "ebur128=peak=true",
      "-f",
      "null",
      "-",
    ]);

    let stderrBuf = "";
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      resolve({ integratedLufs: null, loudnessRangeLu: null, truePeakDbtp: null });
    }, 30_000);

    proc.stderr.on("data", (chunk: Buffer) => {
      stderrBuf += chunk.toString("utf8");
    });

    proc.on("error", () => {
      clearTimeout(timer);
      resolve({ integratedLufs: null, loudnessRangeLu: null, truePeakDbtp: null });
    });

    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        resolve({ integratedLufs: null, loudnessRangeLu: null, truePeakDbtp: null });
        return;
      }
      resolve(parseEbur128Summary(stderrBuf));
    });
  });
}
