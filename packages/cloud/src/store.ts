import fs from "node:fs/promises";
import path from "node:path";
import { makeId, sha256Hex } from "./security.js";
import {
  CloudState,
  CloudSyncProjectRecord,
  CloudUserRecord,
  ConsentPurpose,
  ConsentRecord,
  EntitlementStatus,
  PLAN_LIMITS,
  PublicUserProfile,
  UsageBucket,
} from "./types.js";

function createEmptyState(): CloudState {
  return {
    schemaVersion: "1.0",
    users: [],
    revokedTokenJtis: [],
    consents: [],
    usage: {},
    aiJobs: [],
    syncProjects: [],
    uploadSessions: [],
  };
}

export function getMonthKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function toPublicProfile(user: CloudUserRecord, now: Date): PublicUserProfile {
  const expired = user.plan === "plus" && user.planExpiresAt !== null && new Date(user.planExpiresAt).getTime() <= now.getTime();
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    plan: expired ? "free" : user.plan,
    planExpiresAt: user.planExpiresAt,
    subscriptionStatus: expired ? "expired" : user.subscriptionStatus,
    createdAt: user.createdAt,
  };
}

export class CloudDataStore {
  public readonly stateFile: string;
  public readonly syncDir: string;
  public readonly stagingDir: string;
  private state: CloudState = createEmptyState();
  private loaded = false;

  constructor(private readonly dataDir: string) {
    this.stateFile = path.join(dataDir, "cloud-state.json");
    this.syncDir = path.join(dataDir, "sync-objects");
    this.stagingDir = path.join(dataDir, "sync-staging");
  }

  async init(): Promise<void> {
    await Promise.all([
      fs.mkdir(this.dataDir, { recursive: true }),
      fs.mkdir(this.syncDir, { recursive: true }),
      fs.mkdir(this.stagingDir, { recursive: true }),
    ]);
    try {
      const raw = await fs.readFile(this.stateFile, "utf8");
      const parsed = JSON.parse(raw) as Partial<CloudState>;
      if (parsed.schemaVersion === "1.0" && Array.isArray(parsed.users)) {
        this.state = {
          ...createEmptyState(),
          ...parsed,
          users: parsed.users,
          revokedTokenJtis: Array.isArray(parsed.revokedTokenJtis) ? parsed.revokedTokenJtis : [],
          consents: Array.isArray(parsed.consents) ? parsed.consents : [],
          usage: parsed.usage && typeof parsed.usage === "object" ? parsed.usage : {},
          aiJobs: Array.isArray(parsed.aiJobs) ? parsed.aiJobs : [],
          syncProjects: Array.isArray(parsed.syncProjects) ? parsed.syncProjects : [],
          uploadSessions: Array.isArray(parsed.uploadSessions) ? parsed.uploadSessions : [],
        };
      }
    } catch {
      this.state = createEmptyState();
      await this.persist();
    }
    this.loaded = true;
  }

  async persist(): Promise<void> {
    const tmp = `${this.stateFile}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.state, null, 2), "utf8");
    await fs.rename(tmp, this.stateFile);
  }

  getState(): CloudState {
    if (!this.loaded) {
      throw new Error("CloudDataStore belum diinisialisasi.");
    }
    return this.state;
  }

  computeUserStorageBytes(userId: string): number {
    return this.state.syncProjects
      .filter((p) => p.userId === userId)
      .reduce((sum, p) => sum + p.sizeBytes, 0);
  }

  getOrCreateUsageBucket(userId: string, now: Date): UsageBucket {
    const monthKey = getMonthKey(now);
    const key = `${userId}:${monthKey}`;
    if (!this.state.usage[key]) {
      this.state.usage[key] = {
        monthKey,
        transcriptionSec: 0,
        translationSec: 0,
        estimatedCostUsd: 0,
        jobCount: 0,
      };
    }
    return this.state.usage[key];
  }

  getEntitlement(user: CloudUserRecord, now: Date): EntitlementStatus {
    const profile = toPublicProfile(user, now);
    const limits = PLAN_LIMITS[profile.plan];
    const bucket = this.getOrCreateUsageBucket(user.id, now);
    const usedStorage = this.computeUserStorageBytes(user.id);

    return {
      plan: profile.plan,
      subscriptionStatus: profile.subscriptionStatus,
      planExpiresAt: profile.planExpiresAt,
      limits,
      monthKey: bucket.monthKey,
      used: {
        transcriptionSec: bucket.transcriptionSec,
        translationSec: bucket.translationSec,
        syncStorageBytes: usedStorage,
      },
      remaining: {
        transcriptionSec: Math.max(0, limits.transcriptionSecPerMonth - bucket.transcriptionSec),
        translationSec: Math.max(0, limits.translationSecPerMonth - bucket.translationSec),
        syncStorageBytes: Math.max(0, limits.syncStorageBytes - usedStorage),
      },
      offlineCoreAlwaysAvailable: true,
    };
  }

  hasActiveConsent(userId: string, purpose: ConsentPurpose): ConsentRecord | null {
    const matches = this.state.consents
      .filter((c) => c.userId === userId && c.purpose === purpose && c.revokedAt === null)
      .sort((a, b) => b.acceptedAt.localeCompare(a.acceptedAt));
    return matches[0] ?? null;
  }

  async recordConsent(
    userId: string,
    purpose: ConsentPurpose,
    retentionDays: number,
    policyVersion: string,
    now: Date
  ): Promise<ConsentRecord> {
    // Revoke previous active record for same purpose to keep history linear
    for (const c of this.state.consents) {
      if (c.userId === userId && c.purpose === purpose && c.revokedAt === null) {
        c.revokedAt = now.toISOString();
      }
    }
    const record: ConsentRecord = {
      id: makeId("cns"),
      userId,
      purpose,
      retentionDays: Math.max(1, Math.min(30, Math.round(retentionDays))),
      policyVersion,
      acceptedAt: now.toISOString(),
      revokedAt: null,
    };
    this.state.consents.push(record);
    await this.persist();
    return record;
  }

  async revokeConsent(userId: string, purpose: ConsentPurpose, now: Date): Promise<number> {
    let count = 0;
    for (const c of this.state.consents) {
      if (c.userId === userId && c.purpose === purpose && c.revokedAt === null) {
        c.revokedAt = now.toISOString();
        count += 1;
      }
    }
    if (count > 0) await this.persist();
    return count;
  }

  async purgeExpiredJobs(now: Date): Promise<number> {
    let purged = 0;
    const nowMs = now.getTime();
    for (const job of this.state.aiJobs) {
      if (job.status === "deleted") continue;
      if (new Date(job.expiresAt).getTime() <= nowMs) {
        job.status = "deleted";
        job.deletedAt = now.toISOString();
        delete job.resultText;
        purged += 1;
      }
    }
    if (purged > 0) await this.persist();
    return purged;
  }

  async deleteUserAccountCascade(userId: string): Promise<void> {
    // Delete all stored synced project binaries & staging chunks for this user
    const userProjects = this.state.syncProjects.filter((p) => p.userId === userId);
    for (const proj of userProjects) {
      await fs.unlink(path.join(this.syncDir, proj.storedFileName)).catch(() => {});
    }
    const userUploads = this.state.uploadSessions.filter((u) => u.userId === userId);
    for (const up of userUploads) {
      await fs.rm(path.join(this.stagingDir, up.uploadId), { recursive: true, force: true }).catch(() => {});
    }

    this.state.users = this.state.users.filter((u) => u.id !== userId);
    this.state.consents = this.state.consents.filter((c) => c.userId !== userId);
    this.state.aiJobs = this.state.aiJobs.filter((j) => j.userId !== userId);
    this.state.syncProjects = this.state.syncProjects.filter((p) => p.userId !== userId);
    this.state.uploadSessions = this.state.uploadSessions.filter((u) => u.userId !== userId);
    for (const key of Object.keys(this.state.usage)) {
      if (key.startsWith(`${userId}:`)) {
        delete this.state.usage[key];
      }
    }
    await this.persist();
  }

  getLatestProjectVersion(userId: string, projectId: string): CloudSyncProjectRecord | null {
    const matches = this.state.syncProjects
      .filter((p) => p.userId === userId && p.projectId === projectId)
      .sort((a, b) => b.version - a.version);
    return matches[0] ?? null;
  }

  async writeChunk(uploadId: string, index: number, data: Buffer): Promise<void> {
    const dir = path.join(this.stagingDir, uploadId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `chunk-${String(index).padStart(6, "0")}.part`), data);
  }

  async finalizeUploadSession(
    uploadId: string,
    userId: string,
    now: Date
  ): Promise<{
    ok: boolean;
    errorCode?: string;
    error?: string;
    conflict?: boolean;
    originalLatestVersion?: number;
    record?: CloudSyncProjectRecord;
  }> {
    const sIdx = this.state.uploadSessions.findIndex(
      (s) => s.uploadId === uploadId && s.userId === userId
    );
    if (sIdx < 0) {
      return { ok: false, errorCode: "SYNC_NOT_FOUND", error: "Sesi upload tidak ditemukan." };
    }
    const session = this.state.uploadSessions[sIdx];
    const dir = path.join(this.stagingDir, uploadId);

    const sortedIndices = [...new Set(session.chunksReceived)].sort((a, b) => a - b);
    if (sortedIndices.length === 0) {
      return { ok: false, errorCode: "SYNC_EMPTY", error: "Belum ada chunk yang diterima." };
    }

    const parts: Buffer[] = [];
    for (const idx of sortedIndices) {
      const partPath = path.join(dir, `chunk-${String(idx).padStart(6, "0")}.part`);
      try {
        parts.push(await fs.readFile(partPath));
      } catch {
        return {
          ok: false,
          errorCode: "SYNC_CHUNK_MISSING",
          error: `Chunk ${idx} hilang saat merakit file.`,
        };
      }
    }

    const assembled = Buffer.concat(parts);
    if (assembled.length !== session.totalBytes) {
      return {
        ok: false,
        errorCode: "SYNC_SIZE_MISMATCH",
        error: `Ukuran file tidak cocok (diharapkan ${session.totalBytes}, diterima ${assembled.length}).`,
      };
    }

    const actualSha = sha256Hex(assembled);
    if (session.expectedSha256 && actualSha.toLowerCase() !== session.expectedSha256.toLowerCase()) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      this.state.uploadSessions.splice(sIdx, 1);
      await this.persist();
      return {
        ok: false,
        errorCode: "SYNC_CHECKSUM_MISMATCH",
        error: "Checksum SHA-256 tidak cocok. Upload dibatalkan demi keamanan data.",
      };
    }

    // Check optimistic concurrency -> NEVER silently overwrite!
    const latest = this.getLatestProjectVersion(userId, session.projectId);
    const hasConflict = latest !== null && session.baseVersion !== latest.version;

    const targetProjectId = hasConflict
      ? `${session.projectId}__conflict_${now.getTime().toString(36)}`
      : session.projectId;
    const nextVersion = hasConflict ? 1 : (latest?.version ?? 0) + 1;
    const storedFileName = `${userId}_${targetProjectId}_v${nextVersion}.editah`;
    const finalPath = path.join(this.syncDir, storedFileName);
    const tmpPath = `${finalPath}.tmp`;

    await fs.writeFile(tmpPath, assembled);
    await fs.rename(tmpPath, finalPath);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});

    const record: CloudSyncProjectRecord = {
      projectId: targetProjectId,
      userId,
      projectName: hasConflict
        ? `${session.projectName} (Conflict Copy)`
        : session.projectName,
      version: nextVersion,
      sha256: actualSha,
      sizeBytes: assembled.length,
      fileName: session.fileName,
      storedFileName,
      conflictOf: hasConflict ? session.projectId : null,
      createdAt: latest && !hasConflict ? latest.createdAt : now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.state.syncProjects.push(record);
    this.state.uploadSessions.splice(sIdx, 1);
    await this.persist();

    return {
      ok: true,
      conflict: hasConflict,
      ...(hasConflict && latest ? { originalLatestVersion: latest.version } : {}),
      record,
    };
  }
}
