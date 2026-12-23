import crypto from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveServerAiAdapter } from "./ai-gateway.js";
import {
  hasForbiddenUserApiKey,
  hashPassword,
  isValidEmail,
  isValidProjectId,
  makeId,
  sanitizeFileName,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  verifyWebhookSignature,
} from "./security.js";
import { CloudDataStore, toPublicProfile } from "./store.js";
import {
  AiJobPurpose,
  CloudAiJob,
  CloudServerConfig,
  CloudUserRecord,
  ConsentPurpose,
} from "./types.js";

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(body);
}

async function readRawBody(req: http.IncomingMessage, maxBytes = 64 * 1024 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error("Ukuran body melebihi batas aman.");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function parseBearerToken(req: http.IncomingMessage): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.toLowerCase().startsWith("bearer ")) return null;
  const tok = auth.slice(7).trim();
  return tok.length > 0 ? tok : null;
}

export async function createCloudServer(config: CloudServerConfig): Promise<{
  server: http.Server;
  store: CloudDataStore;
}> {
  const store = new CloudDataStore(config.dataDir);
  await store.init();

  const sessionSecret =
    config.sessionSecret ??
    process.env.EDITAH_SESSION_SECRET ??
    crypto.randomBytes(32).toString("hex");
  const webhookSecret = config.billingWebhookSecret ?? process.env.EDITAH_BILLING_WEBHOOK_SECRET ?? "";
  const tokenTtlSec = config.tokenTtlSec ?? 7 * 24 * 3600;
  const nowFn = config.now ?? (() => new Date());
  const aiGateway = resolveServerAiAdapter(config);

  const requireAuth = (req: http.IncomingMessage): { user: CloudUserRecord; jti: string } | null => {
    const token = parseBearerToken(req);
    if (!token) return null;
    const payload = verifySessionToken(token, sessionSecret, nowFn().getTime());
    if (!payload) return null;
    const state = store.getState();
    if (state.revokedTokenJtis.includes(payload.jti)) return null;
    const user = state.users.find((u) => u.id === payload.uid);
    if (!user) return null;
    return { user, jti: payload.jti };
  };

  const server = http.createServer(async (req, res) => {
    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", "http://127.0.0.1");

    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type,Authorization,Range,X-EditAh-Signature",
      });
      res.end();
      return;
    }

    try {
      // Public health (never leaks provider keys or secrets)
      if (method === "GET" && url.pathname === "/api/v1/health") {
        sendJson(res, 200, {
          ok: true,
          service: "editah-cloud",
          version: "0.1.0",
          aiProviderConfigured: aiGateway.configured,
          billingWebhookConfigured: webhookSecret.length > 0,
          userApiKeysForbidden: true,
        });
        return;
      }

      // Reject forbidden user-supplied provider API key headers early (ADR-010 LOCKED)
      if (hasForbiddenUserApiKey(req.headers)) {
        sendJson(res, 400, {
          errorCode: "USER_API_KEY_FORBIDDEN",
          error: "API key provider milik pengguna tidak diizinkan (ADR-010). Gunakan layanan AI terkelola EditAh! atau AI lokal.",
        });
        return;
      }

      // --- AUTH ---
      if (method === "POST" && url.pathname === "/api/v1/auth/register") {
        const raw = await readRawBody(req, 64 * 1024);
        const body = JSON.parse(raw.toString("utf8")) as {
          email?: string;
          password?: string;
          displayName?: string;
        };
        if (hasForbiddenUserApiKey(req.headers, body)) {
          sendJson(res, 400, { errorCode: "USER_API_KEY_FORBIDDEN", error: "API key pengguna ditolak." });
          return;
        }
        const email = String(body.email ?? "").trim().toLowerCase();
        const password = String(body.password ?? "");
        const displayName = String(body.displayName ?? "").trim().slice(0, 64) || email.split("@")[0];
        if (!isValidEmail(email)) {
          sendJson(res, 400, { errorCode: "AUTH_INVALID_EMAIL", error: "Format email tidak valid." });
          return;
        }
        if (password.length < 8) {
          sendJson(res, 400, { errorCode: "AUTH_WEAK_PASSWORD", error: "Password minimal 8 karakter." });
          return;
        }
        const state = store.getState();
        if (state.users.some((u) => u.email === email)) {
          sendJson(res, 409, { errorCode: "AUTH_EMAIL_EXISTS", error: "Email sudah terdaftar." });
          return;
        }
        const now = nowFn();
        const { salt, hash } = hashPassword(password);
        const user: CloudUserRecord = {
          id: makeId("usr"),
          email,
          displayName,
          passwordSalt: salt,
          passwordHash: hash,
          plan: "free",
          planExpiresAt: null,
          subscriptionStatus: "none",
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        };
        state.users.push(user);
        await store.persist();
        const { token } = signSessionToken(user.id, sessionSecret, tokenTtlSec, now.getTime());
        sendJson(res, 201, {
          token,
          user: toPublicProfile(user, now),
          entitlement: store.getEntitlement(user, now),
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/v1/auth/login") {
        const raw = await readRawBody(req, 64 * 1024);
        const body = JSON.parse(raw.toString("utf8")) as { email?: string; password?: string };
        const email = String(body.email ?? "").trim().toLowerCase();
        const password = String(body.password ?? "");
        const user = store.getState().users.find((u) => u.email === email);
        if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
          sendJson(res, 401, { errorCode: "AUTH_INVALID_CREDENTIALS", error: "Email atau password salah." });
          return;
        }
        const now = nowFn();
        const { token } = signSessionToken(user.id, sessionSecret, tokenTtlSec, now.getTime());
        sendJson(res, 200, {
          token,
          user: toPublicProfile(user, now),
          entitlement: store.getEntitlement(user, now),
        });
        return;
      }

      if (method === "POST" && url.pathname === "/api/v1/auth/logout") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Sesi tidak valid atau sudah berakhir." });
          return;
        }
        const state = store.getState();
        if (!state.revokedTokenJtis.includes(auth.jti)) {
          state.revokedTokenJtis.push(auth.jti);
          await store.persist();
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === "GET" && url.pathname === "/api/v1/auth/me") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Sesi tidak valid atau sudah berakhir." });
          return;
        }
        const now = nowFn();
        sendJson(res, 200, {
          user: toPublicProfile(auth.user, now),
          entitlement: store.getEntitlement(auth.user, now),
        });
        return;
      }

      if (method === "DELETE" && url.pathname === "/api/v1/account") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Sesi tidak valid atau sudah berakhir." });
          return;
        }
        store.getState().revokedTokenJtis.push(auth.jti);
        await store.deleteUserAccountCascade(auth.user.id);
        sendJson(res, 200, { ok: true, deleted: true });
        return;
      }

      // --- BILLING WEBHOOK (Server-authoritative, HMAC-verified) ---
      if (method === "POST" && url.pathname === "/api/v1/billing/webhook") {
        if (!webhookSecret) {
          sendJson(res, 503, {
            errorCode: "WEBHOOK_SECRET_NOT_CONFIGURED",
            error: "Billing webhook belum dikonfigurasi di server.",
          });
          return;
        }
        const rawBody = await readRawBody(req, 128 * 1024);
        const sig = String(req.headers["x-editah-signature"] ?? "");
        if (!verifyWebhookSignature(rawBody, sig, webhookSecret)) {
          sendJson(res, 401, { errorCode: "WEBHOOK_BAD_SIGNATURE", error: "Tanda tangan webhook tidak valid." });
          return;
        }
        const event = JSON.parse(rawBody.toString("utf8")) as {
          userId?: string;
          event?: "plus.activated" | "plus.cancelled";
          expiresAt?: string;
        };
        const user = store.getState().users.find((u) => u.id === event.userId);
        if (!user) {
          sendJson(res, 404, { errorCode: "USER_NOT_FOUND", error: "Akun tidak ditemukan." });
          return;
        }
        const now = nowFn();
        if (event.event === "plus.activated") {
          user.plan = "plus";
          user.subscriptionStatus = "active";
          user.planExpiresAt =
            event.expiresAt ?? new Date(now.getTime() + 30 * 86400_000).toISOString();
        } else if (event.event === "plus.cancelled") {
          user.plan = "free";
          user.subscriptionStatus = "cancelled";
          user.planExpiresAt = now.toISOString();
        } else {
          sendJson(res, 400, { errorCode: "WEBHOOK_UNKNOWN_EVENT", error: "Event webhook tidak dikenal." });
          return;
        }
        user.updatedAt = now.toISOString();
        await store.persist();
        sendJson(res, 200, { ok: true, entitlement: store.getEntitlement(user, now) });
        return;
      }

      // --- ENTITLEMENT ---
      if (method === "GET" && url.pathname === "/api/v1/entitlement") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        sendJson(res, 200, { entitlement: store.getEntitlement(auth.user, nowFn()) });
        return;
      }

      // --- CONSENT ---
      if (method === "GET" && url.pathname === "/api/v1/consent") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const consents = store.getState().consents.filter((c) => c.userId === auth.user.id);
        sendJson(res, 200, { consents });
        return;
      }

      if (method === "POST" && url.pathname === "/api/v1/consent") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const raw = await readRawBody(req, 32 * 1024);
        const body = JSON.parse(raw.toString("utf8")) as {
          purpose?: ConsentPurpose;
          retentionDays?: number;
          policyVersion?: string;
          accepted?: boolean;
        };
        if (body.accepted !== true) {
          sendJson(res, 400, {
            errorCode: "CONSENT_NOT_ACCEPTED",
            error: "Persetujuan eksplisit wajib dicentang sebelum menggunakan fitur cloud.",
          });
          return;
        }
        const allowed: ConsentPurpose[] = ["cloud-transcription", "cloud-translation", "cloud-sync"];
        if (!body.purpose || !allowed.includes(body.purpose)) {
          sendJson(res, 400, { errorCode: "CONSENT_INVALID_PURPOSE", error: "Tujuan consent tidak valid." });
          return;
        }
        const record = await store.recordConsent(
          auth.user.id,
          body.purpose,
          body.retentionDays ?? 7,
          body.policyVersion ?? "v2.1",
          nowFn()
        );
        sendJson(res, 201, { consent: record });
        return;
      }

      if (method === "DELETE" && url.pathname.startsWith("/api/v1/consent/")) {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const purpose = decodeURIComponent(url.pathname.replace("/api/v1/consent/", "")) as ConsentPurpose;
        const revokedCount = await store.revokeConsent(auth.user.id, purpose, nowFn());
        sendJson(res, 200, { ok: true, revokedCount });
        return;
      }

      // --- MANAGED AI GATEWAY ---
      if (method === "GET" && url.pathname === "/api/v1/ai/jobs") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const now = nowFn();
        await store.purgeExpiredJobs(now);
        const jobs = store.getState().aiJobs.filter((j) => j.userId === auth.user.id);
        sendJson(res, 200, { jobs });
        return;
      }

      if (method === "POST" && url.pathname === "/api/v1/ai/jobs") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const raw = await readRawBody(req, 10 * 1024 * 1024);
        const body = JSON.parse(raw.toString("utf8")) as {
          purpose?: AiJobPurpose;
          language?: "id" | "en" | "auto";
          targetLanguage?: "id" | "en";
          durationSec?: number;
          inputText?: string;
          audioBase64?: string;
        };

        if (hasForbiddenUserApiKey(req.headers, body)) {
          sendJson(res, 400, {
            errorCode: "USER_API_KEY_FORBIDDEN",
            error: "API key provider milik pengguna tidak diizinkan (ADR-010).",
          });
          return;
        }

        const purpose = body.purpose;
        if (purpose !== "cloud-transcription" && purpose !== "cloud-translation") {
          sendJson(res, 400, { errorCode: "AI_INVALID_PURPOSE", error: "Jenis job AI tidak valid." });
          return;
        }

        const consent = store.hasActiveConsent(auth.user.id, purpose);
        if (!consent) {
          sendJson(res, 403, {
            errorCode: "CONSENT_REQUIRED",
            error: `Diperlukan persetujuan eksplisit (${purpose}) sebelum mengirim data ke cloud.`,
          });
          return;
        }

        const now = nowFn();
        const ent = store.getEntitlement(auth.user, now);
        const durationSec = Math.max(1, Math.min(3600, Math.round(Number(body.durationSec ?? 0))));
        const remaining =
          purpose === "cloud-transcription"
            ? ent.remaining.transcriptionSec
            : ent.remaining.translationSec;

        if (durationSec > remaining) {
          sendJson(res, 402, {
            errorCode: "QUOTA_EXCEEDED",
            error: `Kuota ${purpose} bulan ini tidak cukup (sisa ${remaining} detik, butuh ${durationSec} detik).`,
            entitlement: ent,
          });
          return;
        }

        if (!aiGateway.configured || !aiGateway.adapter) {
          sendJson(res, 503, {
            errorCode: "AI_PROVIDER_NOT_CONFIGURED",
            error: "Managed AI provider belum dikonfigurasi di server. Gunakan transkripsi AI lokal (whisper.cpp).",
          });
          return;
        }

        const jobId = makeId("aij");
        const expiresAt = new Date(now.getTime() + consent.retentionDays * 86400_000).toISOString();
        try {
          const out = await aiGateway.adapter({
            purpose,
            language: body.language ?? "id",
            targetLanguage: body.targetLanguage,
            durationSec,
            inputText: body.inputText,
            audioBase64: body.audioBase64,
          });

          const bucket = store.getOrCreateUsageBucket(auth.user.id, now);
          if (purpose === "cloud-transcription") bucket.transcriptionSec += durationSec;
          else bucket.translationSec += durationSec;
          bucket.estimatedCostUsd = Number((bucket.estimatedCostUsd + out.estimatedCostUsd).toFixed(5));
          bucket.jobCount += 1;

          const job: CloudAiJob = {
            id: jobId,
            userId: auth.user.id,
            purpose,
            status: "completed",
            language: body.language ?? "id",
            ...(body.targetLanguage ? { targetLanguage: body.targetLanguage } : {}),
            durationSec,
            provider: out.provider,
            estimatedCostUsd: out.estimatedCostUsd,
            retentionDays: consent.retentionDays,
            createdAt: now.toISOString(),
            expiresAt,
            deletedAt: null,
            resultText: out.resultText,
          };
          store.getState().aiJobs.push(job);
          await store.persist();
          sendJson(res, 200, { job, entitlement: store.getEntitlement(auth.user, now) });
        } catch {
          const failJob: CloudAiJob = {
            id: jobId,
            userId: auth.user.id,
            purpose,
            status: "failed",
            language: body.language ?? "id",
            durationSec,
            provider: "managed-gateway",
            estimatedCostUsd: 0,
            retentionDays: consent.retentionDays,
            createdAt: now.toISOString(),
            expiresAt,
            deletedAt: null,
            errorCode: "AI_UPSTREAM_FAILED",
          };
          store.getState().aiJobs.push(failJob);
          await store.persist();
          sendJson(res, 502, {
            errorCode: "AI_UPSTREAM_FAILED",
            error: "Gagal memproses job pada provider AI terkelola.",
          });
        }
        return;
      }

      if (method === "DELETE" && url.pathname.startsWith("/api/v1/ai/jobs/")) {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const jobId = decodeURIComponent(url.pathname.replace("/api/v1/ai/jobs/", "")).trim();
        const job = store.getState().aiJobs.find((j) => j.id === jobId && j.userId === auth.user.id);
        if (!job) {
          sendJson(res, 404, { errorCode: "AI_JOB_NOT_FOUND", error: "Job AI tidak ditemukan." });
          return;
        }
        job.status = "deleted";
        job.deletedAt = nowFn().toISOString();
        delete job.resultText;
        await store.persist();
        sendJson(res, 200, { ok: true, deletedJobId: jobId });
        return;
      }

      // --- MANUAL CLOUD SYNC (Resumable Chunked + Conflict Copy) ---
      if (method === "GET" && url.pathname === "/api/v1/sync/projects") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const projects = store.getState().syncProjects.filter((p) => p.userId === auth.user.id);
        sendJson(res, 200, { projects });
        return;
      }

      if (method === "POST" && url.pathname === "/api/v1/sync/uploads") {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        if (!store.hasActiveConsent(auth.user.id, "cloud-sync")) {
          sendJson(res, 403, {
            errorCode: "CONSENT_REQUIRED",
            error: "Diperlukan persetujuan eksplisit (cloud-sync) sebelum mengunggah paket proyek.",
          });
          return;
        }
        const raw = await readRawBody(req, 32 * 1024);
        const body = JSON.parse(raw.toString("utf8")) as {
          projectId?: string;
          projectName?: string;
          baseVersion?: number;
          totalBytes?: number;
          sha256?: string;
          fileName?: string;
        };
        const projectId = String(body.projectId ?? "");
        if (!isValidProjectId(projectId)) {
          sendJson(res, 400, { errorCode: "SYNC_INVALID_PROJECT_ID", error: "ID proyek tidak valid." });
          return;
        }
        const totalBytes = Math.round(Number(body.totalBytes ?? 0));
        if (totalBytes <= 0) {
          sendJson(res, 400, { errorCode: "SYNC_INVALID_SIZE", error: "Ukuran file upload tidak valid." });
          return;
        }
        const now = nowFn();
        const ent = store.getEntitlement(auth.user, now);
        if (totalBytes > ent.limits.maxUploadBytes || totalBytes > ent.remaining.syncStorageBytes) {
          sendJson(res, 402, {
            errorCode: "STORAGE_QUOTA_EXCEEDED",
            error: "Kuota penyimpanan cloud tidak cukup untuk upload ini.",
            entitlement: ent,
          });
          return;
        }
        const uploadId = makeId("upl");
        const session = {
          uploadId,
          userId: auth.user.id,
          projectId,
          projectName: String(body.projectName ?? projectId).slice(0, 120),
          baseVersion: Math.max(0, Math.round(Number(body.baseVersion ?? 0))),
          totalBytes,
          expectedSha256: String(body.sha256 ?? ""),
          fileName: sanitizeFileName(String(body.fileName ?? `${projectId}.editah`)),
          chunksReceived: [],
          createdAt: now.toISOString(),
        };
        store.getState().uploadSessions.push(session);
        await store.persist();
        sendJson(res, 201, { uploadId, session });
        return;
      }

      if (
        method === "PUT" &&
        url.pathname.startsWith("/api/v1/sync/uploads/") &&
        url.pathname.includes("/chunks/")
      ) {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const parts = url.pathname.split("/");
        const uploadId = parts[5] ?? "";
        const index = Number(parts[7]);
        const session = store
          .getState()
          .uploadSessions.find((s) => s.uploadId === uploadId && s.userId === auth.user.id);
        if (!session || !Number.isInteger(index) || index < 0 || index > 2000) {
          sendJson(res, 400, { errorCode: "SYNC_INVALID_CHUNK", error: "Sesi upload atau indeks chunk tidak valid." });
          return;
        }
        const chunkData = await readRawBody(req, 16 * 1024 * 1024);
        await store.writeChunk(uploadId, index, chunkData);
        if (!session.chunksReceived.includes(index)) {
          session.chunksReceived.push(index);
          await store.persist();
        }
        sendJson(res, 200, { ok: true, uploadId, index, bytes: chunkData.length });
        return;
      }

      if (
        method === "POST" &&
        url.pathname.startsWith("/api/v1/sync/uploads/") &&
        url.pathname.endsWith("/complete")
      ) {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const uploadId = url.pathname.split("/")[5] ?? "";
        const result = await store.finalizeUploadSession(uploadId, auth.user.id, nowFn());
        if (!result.ok) {
          sendJson(res, 400, result);
          return;
        }
        sendJson(res, result.conflict ? 200 : 201, result);
        return;
      }

      if (
        method === "GET" &&
        url.pathname.startsWith("/api/v1/sync/projects/") &&
        url.pathname.endsWith("/download")
      ) {
        const auth = requireAuth(req);
        if (!auth) {
          sendJson(res, 401, { errorCode: "AUTH_EXPIRED", error: "Login diperlukan." });
          return;
        }
        const projectId = decodeURIComponent(url.pathname.split("/")[5] ?? "");
        const rec = store.getLatestProjectVersion(auth.user.id, projectId);
        if (!rec) {
          sendJson(res, 404, { errorCode: "SYNC_NOT_FOUND", error: "Proyek cloud tidak ditemukan." });
          return;
        }
        const fullPath = path.join(store.syncDir, rec.storedFileName);
        const stat = await fs.stat(fullPath);
        const range = req.headers.range;
        if (range) {
          const m = range.match(/bytes=(\d+)-(\d*)/);
          if (m) {
            const start = Math.min(stat.size - 1, Number(m[1]));
            const end = m[2] ? Math.min(stat.size - 1, Number(m[2])) : stat.size - 1;
            res.writeHead(206, {
              "Content-Range": `bytes ${start}-${end}/${stat.size}`,
              "Accept-Ranges": "bytes",
              "Content-Length": String(end - start + 1),
              "Content-Type": "application/zip",
              "X-EditAh-Version": String(rec.version),
            });
            createReadStream(fullPath, { start, end }).pipe(res);
            return;
          }
        }
        res.writeHead(200, {
          "Content-Length": String(stat.size),
          "Accept-Ranges": "bytes",
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="${rec.fileName}"`,
          "X-EditAh-Version": String(rec.version),
        });
        createReadStream(fullPath).pipe(res);
        return;
      }

      sendJson(res, 404, { errorCode: "NOT_FOUND", error: `Route tidak ditemukan: ${url.pathname}` });
    } catch (err) {
      sendJson(res, 500, {
        errorCode: "INTERNAL_ERROR",
        error: err instanceof Error ? err.message : "Terjadi kesalahan internal cloud service.",
      });
    }
  });

  return { server, store };
}

export async function startCloudServer(port = Number(process.env.CLOUD_PORT) || 4176): Promise<http.Server> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const dataDir = process.env.EDITAH_CLOUD_DATA_DIR ?? path.resolve(__dirname, "../../../.editah-cache/cloud");
  const { server } = await createCloudServer({ dataDir });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", () => resolve()));
  console.log(`[EditAh! Cloud] Running on http://127.0.0.1:${port} | Data: ${dataDir}`);
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void startCloudServer();
}
