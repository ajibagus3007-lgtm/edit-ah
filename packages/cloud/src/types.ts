export type PlanTier = "free" | "plus";
export type ConsentPurpose = "cloud-transcription" | "cloud-translation" | "cloud-sync";
export type AiJobPurpose = "cloud-transcription" | "cloud-translation";

export interface PlanQuotaLimits {
  transcriptionSecPerMonth: number;
  translationSecPerMonth: number;
  syncStorageBytes: number;
  maxUploadBytes: number;
}

export const PLAN_LIMITS: Record<PlanTier, PlanQuotaLimits> = {
  free: {
    transcriptionSecPerMonth: 300, // 5 min/month preview quota
    translationSecPerMonth: 0,
    syncStorageBytes: 100 * 1024 * 1024, // 100 MB
    maxUploadBytes: 25 * 1024 * 1024,
  },
  plus: {
    transcriptionSecPerMonth: 7200, // 120 min/month
    translationSecPerMonth: 7200, // 120 min/month
    syncStorageBytes: 5 * 1024 * 1024 * 1024, // 5 GB
    maxUploadBytes: 250 * 1024 * 1024,
  },
};

export interface CloudUserRecord {
  id: string;
  email: string;
  displayName: string;
  passwordSalt: string;
  passwordHash: string;
  plan: PlanTier;
  planExpiresAt: string | null;
  subscriptionStatus: "active" | "cancelled" | "expired" | "none";
  createdAt: string;
  updatedAt: string;
}

export interface PublicUserProfile {
  id: string;
  email: string;
  displayName: string;
  plan: PlanTier;
  planExpiresAt: string | null;
  subscriptionStatus: CloudUserRecord["subscriptionStatus"];
  createdAt: string;
}

export interface UsageBucket {
  monthKey: string; // YYYY-MM
  transcriptionSec: number;
  translationSec: number;
  estimatedCostUsd: number;
  jobCount: number;
}

export interface EntitlementStatus {
  plan: PlanTier;
  subscriptionStatus: CloudUserRecord["subscriptionStatus"];
  planExpiresAt: string | null;
  limits: PlanQuotaLimits;
  monthKey: string;
  used: {
    transcriptionSec: number;
    translationSec: number;
    syncStorageBytes: number;
  };
  remaining: {
    transcriptionSec: number;
    translationSec: number;
    syncStorageBytes: number;
  };
  offlineCoreAlwaysAvailable: true;
}

export interface ConsentRecord {
  id: string;
  userId: string;
  purpose: ConsentPurpose;
  retentionDays: number;
  policyVersion: string;
  acceptedAt: string;
  revokedAt: string | null;
}

export interface CloudAiJob {
  id: string;
  userId: string;
  purpose: AiJobPurpose;
  status: "completed" | "failed" | "deleted";
  language: "id" | "en" | "auto";
  targetLanguage?: "id" | "en";
  durationSec: number;
  provider: string;
  estimatedCostUsd: number;
  retentionDays: number;
  createdAt: string;
  expiresAt: string;
  deletedAt: string | null;
  resultText?: string;
  errorCode?: string;
}

export interface CloudSyncProjectRecord {
  projectId: string;
  userId: string;
  projectName: string;
  version: number;
  sha256: string;
  sizeBytes: number;
  fileName: string;
  storedFileName: string;
  conflictOf: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface SyncUploadSession {
  uploadId: string;
  userId: string;
  projectId: string;
  projectName: string;
  baseVersion: number;
  totalBytes: number;
  expectedSha256: string;
  fileName: string;
  chunksReceived: number[];
  createdAt: string;
}

export interface CloudState {
  schemaVersion: "1.0";
  users: CloudUserRecord[];
  revokedTokenJtis: string[];
  consents: ConsentRecord[];
  usage: Record<string, UsageBucket>; // key: `${userId}:${monthKey}`
  aiJobs: CloudAiJob[];
  syncProjects: CloudSyncProjectRecord[];
  uploadSessions: SyncUploadSession[];
}

export interface AiProviderRequest {
  purpose: AiJobPurpose;
  language: "id" | "en" | "auto";
  targetLanguage?: "id" | "en";
  durationSec: number;
  inputText?: string;
  audioBase64?: string;
}

export interface AiProviderResponse {
  provider: string;
  resultText: string;
  estimatedCostUsd: number;
}

export type AiProviderAdapter = (req: AiProviderRequest) => Promise<AiProviderResponse>;

export interface CloudServerConfig {
  dataDir: string;
  sessionSecret?: string;
  billingWebhookSecret?: string;
  aiProviderUrl?: string;
  aiProviderKey?: string;
  aiProviderAdapter?: AiProviderAdapter;
  tokenTtlSec?: number;
  now?: () => Date;
}
