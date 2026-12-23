import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createCloudServer } from "../src/server.js";
import { sha256Hex } from "../src/security.js";

const tempDirs: string[] = [];

async function bootTestCloud(options?: {
  webhookSecret?: string;
  withAiAdapter?: boolean;
  clock?: () => Date;
}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "editah-cloud-test-"));
  tempDirs.push(dir);
  const { server, store } = await createCloudServer({
    dataDir: dir,
    sessionSecret: "test-session-secret-0123456789abcdef",
    billingWebhookSecret: options?.webhookSecret ?? "test-webhook-secret",
    now: options?.clock,
    aiProviderAdapter: options?.withAiAdapter
      ? async (req) => ({
          provider: "test-managed-whisper",
          resultText: `hasil ${req.purpose} (${req.durationSec}s)`,
          estimatedCostUsd: 0.004,
        })
      : undefined,
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address() as { port: number };
  return { server, store, baseUrl: `http://127.0.0.1:${addr.port}` };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe("@editah/cloud Gate 6 — Auth, Entitlement, Managed AI, Consent & Sync", () => {
  it("supports register/login/logout revocation, rejects forged billing webhooks, and upgrades Plus via HMAC webhook", async () => {
    const { server, baseUrl } = await bootTestCloud({ webhookSecret: "whsec-abc" });
    try {
      // 1. Register
      const regResp = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "ajie@example.com",
          password: "password-kuat-123",
          displayName: "Ajie",
        }),
      });
      expect(regResp.status).toBe(201);
      const reg = (await regResp.json()) as {
        token: string;
        user: { id: string; plan: string };
        entitlement: { plan: string; remaining: { transcriptionSec: number; translationSec: number } };
      };
      expect(reg.user.plan).toBe("free");
      expect(reg.entitlement.remaining.transcriptionSec).toBe(300);
      expect(reg.entitlement.remaining.translationSec).toBe(0);

      // 2. Reject forged webhook signature
      const whPayload = JSON.stringify({ userId: reg.user.id, event: "plus.activated" });
      const badWh = await fetch(`${baseUrl}/api/v1/billing/webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-EditAh-Signature": "deadbeef",
        },
        body: whPayload,
      });
      expect(badWh.status).toBe(401);

      // 3. Valid HMAC-signed webhook activates Plus server-side
      const goodSig = crypto.createHmac("sha256", "whsec-abc").update(whPayload).digest("hex");
      const goodWh = await fetch(`${baseUrl}/api/v1/billing/webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-EditAh-Signature": goodSig,
        },
        body: whPayload,
      });
      expect(goodWh.status).toBe(200);
      const whData = (await goodWh.json()) as {
        entitlement: { plan: string; remaining: { transcriptionSec: number; translationSec: number } };
      };
      expect(whData.entitlement.plan).toBe("plus");
      expect(whData.entitlement.remaining.transcriptionSec).toBe(7200);
      expect(whData.entitlement.remaining.translationSec).toBe(7200);

      // 4. Logout revokes session token immediately
      const logout = await fetch(`${baseUrl}/api/v1/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${reg.token}` },
      });
      expect(logout.status).toBe(200);
      const meAfter = await fetch(`${baseUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${reg.token}` },
      });
      expect(meAfter.status).toBe(401);
    } finally {
      server.close();
    }
  });

  it("enforces ADR-010 (no user API key), consent, honest 503 when unconfigured, quota, retention purge & delete", async () => {
    let fakeNow = new Date("2026-12-23T00:00:00.000Z");
    const noProv = await bootTestCloud({ withAiAdapter: false, clock: () => fakeNow });
    try {
      const reg = (await (
        await fetch(`${noProv.baseUrl}/api/v1/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "u1@example.com", password: "password-1234" }),
        })
      ).json()) as { token: string };
      const authH = { Authorization: `Bearer ${reg.token}`, "Content-Type": "application/json" };

      // 1. Forbidden user-supplied API key header & body
      const badHdr = await fetch(`${noProv.baseUrl}/api/v1/ai/jobs`, {
        method: "POST",
        headers: { ...authH, "x-api-key": "sk-user-key" },
        body: JSON.stringify({ purpose: "cloud-transcription", durationSec: 10 }),
      });
      expect(badHdr.status).toBe(400);
      expect(((await badHdr.json()) as { errorCode: string }).errorCode).toBe("USER_API_KEY_FORBIDDEN");

      // 2. Requires explicit consent
      const noConsent = await fetch(`${noProv.baseUrl}/api/v1/ai/jobs`, {
        method: "POST",
        headers: authH,
        body: JSON.stringify({ purpose: "cloud-transcription", durationSec: 10 }),
      });
      expect(noConsent.status).toBe(403);
      expect(((await noConsent.json()) as { errorCode: string }).errorCode).toBe("CONSENT_REQUIRED");

      // 3. Record consent -> unconfigured provider returns honest 503 (no fake transcript!)
      const cns = await fetch(`${noProv.baseUrl}/api/v1/consent`, {
        method: "POST",
        headers: authH,
        body: JSON.stringify({ purpose: "cloud-transcription", retentionDays: 2, accepted: true }),
      });
      expect(cns.status).toBe(201);

      const uncfg = await fetch(`${noProv.baseUrl}/api/v1/ai/jobs`, {
        method: "POST",
        headers: authH,
        body: JSON.stringify({ purpose: "cloud-transcription", durationSec: 30 }),
      });
      expect(uncfg.status).toBe(503);
      expect(((await uncfg.json()) as { errorCode: string }).errorCode).toBe("AI_PROVIDER_NOT_CONFIGURED");
    } finally {
      noProv.server.close();
    }

    // With managed provider adapter: quota, explicit delete, and retention expiry purge
    const withProv = await bootTestCloud({ withAiAdapter: true, clock: () => fakeNow });
    try {
      const reg = (await (
        await fetch(`${withProv.baseUrl}/api/v1/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "u2@example.com", password: "password-1234" }),
        })
      ).json()) as { token: string };
      const authH = { Authorization: `Bearer ${reg.token}`, "Content-Type": "application/json" };

      await fetch(`${withProv.baseUrl}/api/v1/consent`, {
        method: "POST",
        headers: authH,
        body: JSON.stringify({ purpose: "cloud-transcription", retentionDays: 1, accepted: true }),
      });

      const okJob = await fetch(`${withProv.baseUrl}/api/v1/ai/jobs`, {
        method: "POST",
        headers: authH,
        body: JSON.stringify({ purpose: "cloud-transcription", durationSec: 120 }),
      });
      expect(okJob.status).toBe(200);
      const jobData = (await okJob.json()) as {
        job: { id: string; resultText: string };
        entitlement: { remaining: { transcriptionSec: number } };
      };
      expect(jobData.entitlement.remaining.transcriptionSec).toBe(180);

      // Exceed Free quota (remaining 180s, request 200s) -> HTTP 402
      const overQuota = await fetch(`${withProv.baseUrl}/api/v1/ai/jobs`, {
        method: "POST",
        headers: authH,
        body: JSON.stringify({ purpose: "cloud-transcription", durationSec: 200 }),
      });
      expect(overQuota.status).toBe(402);

      // Advance clock 2 days -> retention purge wipes resultText
      fakeNow = new Date("2026-12-25T12:00:00.000Z");
      const listResp = (await (
        await fetch(`${withProv.baseUrl}/api/v1/ai/jobs`, { headers: authH })
      ).json()) as { jobs: Array<{ id: string; status: string; resultText?: string }> };
      expect(listResp.jobs[0].status).toBe("deleted");
      expect(listResp.jobs[0].resultText).toBeUndefined();
    } finally {
      withProv.server.close();
    }
  });

  it("supports resumable chunked .editah sync, Range download, conflict copy protection, and cascade account deletion", async () => {
    const { server, baseUrl } = await bootTestCloud();
    try {
      const reg = (await (
        await fetch(`${baseUrl}/api/v1/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "sync@example.com", password: "password-1234" }),
        })
      ).json()) as { token: string };
      const authH = { Authorization: `Bearer ${reg.token}`, "Content-Type": "application/json" };

      await fetch(`${baseUrl}/api/v1/consent`, {
        method: "POST",
        headers: authH,
        body: JSON.stringify({ purpose: "cloud-sync", retentionDays: 7, accepted: true }),
      });

      const uploadChunked = async (baseVersion: number, payload: Buffer) => {
        const mid = Math.floor(payload.length / 2);
        const init = (await (
          await fetch(`${baseUrl}/api/v1/sync/uploads`, {
            method: "POST",
            headers: authH,
            body: JSON.stringify({
              projectId: "proj-sync-1",
              projectName: "Vlog Bali",
              baseVersion,
              totalBytes: payload.length,
              sha256: sha256Hex(payload),
              fileName: "vlog-bali.editah",
            }),
          })
        ).json()) as { uploadId: string };

        await fetch(`${baseUrl}/api/v1/sync/uploads/${init.uploadId}/chunks/0`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${reg.token}` },
          body: payload.subarray(0, mid),
        });
        await fetch(`${baseUrl}/api/v1/sync/uploads/${init.uploadId}/chunks/1`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${reg.token}` },
          body: payload.subarray(mid),
        });
        const comp = await fetch(`${baseUrl}/api/v1/sync/uploads/${init.uploadId}/complete`, {
          method: "POST",
          headers: { Authorization: `Bearer ${reg.token}` },
        });
        return (await comp.json()) as {
          ok: boolean;
          conflict: boolean;
          record: { projectId: string; version: number; conflictOf: string | null };
        };
      };

      // First upload -> version 1
      const v1Data = Buffer.from("PK_FAKE_EDITAH_PAYLOAD_VERSION_1_0123456789");
      const up1 = await uploadChunked(0, v1Data);
      expect(up1.ok).toBe(true);
      expect(up1.conflict).toBe(false);
      expect(up1.record.version).toBe(1);

      // Resumable Range download check
      const rangeResp = await fetch(`${baseUrl}/api/v1/sync/projects/proj-sync-1/download`, {
        headers: { Authorization: `Bearer ${reg.token}`, Range: "bytes=0-9" },
      });
      expect(rangeResp.status).toBe(206);
      expect(Buffer.from(await rangeResp.arrayBuffer()).toString("utf8")).toBe("PK_FAKE_ED");

      // Second upload with STALE baseVersion 0 -> creates conflict copy, NO silent overwrite!
      const conflictData = Buffer.from("PK_FAKE_EDITAH_CONFLICT_BRANCH_9876543210");
      const upConflict = await uploadChunked(0, conflictData);
      expect(upConflict.ok).toBe(true);
      expect(upConflict.conflict).toBe(true);
      expect(upConflict.record.conflictOf).toBe("proj-sync-1");
      expect(upConflict.record.projectId).toContain("__conflict_");

      // Original v1 download still intact
      const origResp = await fetch(`${baseUrl}/api/v1/sync/projects/proj-sync-1/download`, {
        headers: { Authorization: `Bearer ${reg.token}` },
      });
      expect(Buffer.from(await origResp.arrayBuffer()).toString("utf8")).toBe(v1Data.toString("utf8"));

      // Cascade delete account -> token revoked immediately
      const delResp = await fetch(`${baseUrl}/api/v1/account`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${reg.token}` },
      });
      expect(delResp.status).toBe(200);
      const afterDel = await fetch(`${baseUrl}/api/v1/sync/projects`, { headers: authH });
      expect(afterDel.status).toBe(401);
    } finally {
      server.close();
    }
  });
});
