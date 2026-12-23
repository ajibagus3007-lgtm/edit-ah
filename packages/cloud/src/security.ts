import crypto from "node:crypto";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_PROJECT_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim().toLowerCase()) && email.trim().length <= 160;
}

export function isValidProjectId(id: string): boolean {
  return SAFE_PROJECT_ID_RE.test(id);
}

export function sanitizeFileName(raw: string): string {
  const base = raw.replace(/[/\\]/g, "").replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(0, 120) || "project.editah";
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
}

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHashHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export interface SessionPayload {
  jti: string;
  uid: string;
  exp: number; // unix seconds
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export function signSessionToken(
  userId: string,
  secret: string,
  ttlSec = 7 * 24 * 3600,
  nowMs = Date.now()
): { token: string; payload: SessionPayload } {
  const payload: SessionPayload = {
    jti: crypto.randomBytes(12).toString("hex"),
    uid: userId,
    exp: Math.floor(nowMs / 1000) + ttlSec,
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return { token: `${body}.${sig}`, payload };
}

export function verifySessionToken(
  token: string,
  secret: string,
  nowMs = Date.now()
): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, providedSig] = parts;
  if (!body || !providedSig) return null;

  const expectedSig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as Partial<SessionPayload>;
    if (
      typeof parsed.jti !== "string" ||
      typeof parsed.uid !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(nowMs / 1000)) return null;
    return { jti: parsed.jti, uid: parsed.uid, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function verifyWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const provided = signatureHeader.replace(/^sha256=/i, "").trim().toLowerCase();
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex").toLowerCase();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

const FORBIDDEN_KEY_FIELDS = new Set([
  "apikey",
  "api_key",
  "providerkey",
  "provider_key",
  "openaikey",
  "openai_key",
  "geminikey",
  "gemini_key",
]);

/**
 * Enforces ADR-010 (LOCKED): client requests must NEVER carry provider API keys.
 */
export function hasForbiddenUserApiKey(
  headers: Record<string, string | string[] | undefined>,
  body?: unknown
): boolean {
  const forbiddenHeaders = ["x-api-key", "x-provider-key", "x-openai-key", "x-gemini-key"];
  for (const h of forbiddenHeaders) {
    if (headers[h] !== undefined && String(headers[h]).trim().length > 0) return true;
  }
  if (body && typeof body === "object" && !Array.isArray(body)) {
    for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
      if (FORBIDDEN_KEY_FIELDS.has(k.toLowerCase()) && v !== undefined && String(v).trim().length > 0) {
        return true;
      }
    }
  }
  return false;
}
