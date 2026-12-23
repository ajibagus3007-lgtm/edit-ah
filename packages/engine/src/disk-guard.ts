import fs from "node:fs/promises";
import path from "node:path";
import type { DiskStatus } from "@editah/core";

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

export async function getDirectorySizeBytes(dirPath: string): Promise<number> {
  let total = 0;
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        total += await getDirectorySizeBytes(fullPath);
      } else if (entry.isFile()) {
        const stat = await fs.stat(fullPath).catch(() => null);
        if (stat) total += stat.size;
      }
    }
  } catch {
    return 0;
  }
  return total;
}

export function resolveDiskPolicy(freeBytes: number): {
  cacheLimitBytes: number;
  policyMode: DiskStatus["policyMode"];
  warning?: string;
} {
  if (freeBytes < 5 * GB) {
    return {
      cacheLimitBytes: 350 * MB,
      policyMode: "ultra-diet",
      warning: "Sisa ruang disk sangat tipis (< 5 GB). Mode Ultra-Diet aktif (batas cache 350 MB).",
    };
  }
  if (freeBytes < 15 * GB) {
    return {
      cacheLimitBytes: 1024 * MB,
      policyMode: "diet",
      warning: "Sisa ruang disk terbatas (< 15 GB). Batas cache proxy otomatis dijaga di 1 GB.",
    };
  }
  return {
    cacheLimitBytes: 2048 * MB,
    policyMode: "standard",
  };
}

export async function getDiskStatus(
  targetDir: string,
  cacheDir: string
): Promise<DiskStatus> {
  await fs.mkdir(cacheDir, { recursive: true });
  const stat = await fs.statfs(targetDir);
  const driveFreeBytes = Number(stat.bavail) * Number(stat.bsize);
  const driveTotalBytes = Number(stat.blocks) * Number(stat.bsize);
  const cacheUsedBytes = await getDirectorySizeBytes(cacheDir);
  const policy = resolveDiskPolicy(driveFreeBytes);

  return {
    driveFreeBytes,
    driveTotalBytes,
    cacheUsedBytes,
    cacheLimitBytes: policy.cacheLimitBytes,
    policyMode: policy.policyMode,
    warning: policy.warning,
  };
}

export async function enforceCacheQuota(
  cacheDir: string,
  maxBytes: number
): Promise<{ evictedFiles: number; remainingBytes: number }> {
  await fs.mkdir(cacheDir, { recursive: true });
  const files: Array<{ fullPath: string; size: number; mtimeMs: number }> = [];

  try {
    const entries = await fs.readdir(cacheDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fullPath = path.join(cacheDir, entry.name);
      const stat = await fs.stat(fullPath).catch(() => null);
      if (stat) {
        files.push({ fullPath, size: stat.size, mtimeMs: stat.mtimeMs });
      }
    }
  } catch {
    return { evictedFiles: 0, remainingBytes: 0 };
  }

  let total = files.reduce((sum, f) => sum + f.size, 0);
  if (total <= maxBytes) {
    return { evictedFiles: 0, remainingBytes: total };
  }

  // Evict oldest modified files first (LRU)
  files.sort((a, b) => a.mtimeMs - b.mtimeMs);
  let evictedFiles = 0;

  for (const file of files) {
    if (total <= maxBytes) break;
    try {
      await fs.unlink(file.fullPath);
      total -= file.size;
      evictedFiles += 1;
    } catch {
      // Ignore locked files currently being streamed
    }
  }

  return { evictedFiles, remainingBytes: Math.max(0, total) };
}

export async function checkExportDiskBudget(
  targetDir: string,
  estimatedBytes: number
): Promise<{ ok: boolean; freeMb: number; requiredMb: number; reason?: string }> {
  await fs.mkdir(targetDir, { recursive: true });
  const stat = await fs.statfs(targetDir);
  const freeBytes = Number(stat.bavail) * Number(stat.bsize);
  const requiredBytes = Math.round(estimatedBytes * 1.5 + 300 * MB);
  const freeMb = Math.round(freeBytes / MB);
  const requiredMb = Math.round(requiredBytes / MB);

  if (freeBytes < requiredBytes) {
    return {
      ok: false,
      freeMb,
      requiredMb,
      reason: `Ruang disk tidak cukup untuk export aman (tersedia ${freeMb} MB, butuh minimal ${requiredMb} MB). Bersihkan cache terlebih dahulu.`,
    };
  }
  return { ok: true, freeMb, requiredMb };
}
