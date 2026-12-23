import {
  AiProviderAdapter,
  AiProviderRequest,
  AiProviderResponse,
  CloudServerConfig,
} from "./types.js";

/**
 * Resolves the server-side AI provider adapter from config or environment variables.
 * NEVER accepts client-supplied API keys (ADR-010 LOCKED).
 * Returns null honestly when no server-side provider credential is configured.
 */
export function resolveServerAiAdapter(config: CloudServerConfig): {
  configured: boolean;
  adapter: AiProviderAdapter | null;
} {
  if (config.aiProviderAdapter) {
    return { configured: true, adapter: config.aiProviderAdapter };
  }

  const endpoint = config.aiProviderUrl ?? process.env.EDITAH_AI_PROVIDER_URL;
  const apiKey = config.aiProviderKey ?? process.env.EDITAH_AI_PROVIDER_KEY;
  if (!endpoint || !apiKey) {
    return { configured: false, adapter: null };
  }

  const adapter: AiProviderAdapter = async (req: AiProviderRequest): Promise<AiProviderResponse> => {
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(req),
    });
    if (!resp.ok) {
      throw new Error(`Managed AI upstream error (${resp.status}).`);
    }
    const data = (await resp.json()) as Partial<AiProviderResponse>;
    return {
      provider: typeof data.provider === "string" ? data.provider : "managed-http-gateway",
      resultText: typeof data.resultText === "string" ? data.resultText : "",
      estimatedCostUsd:
        typeof data.estimatedCostUsd === "number" && Number.isFinite(data.estimatedCostUsd)
          ? data.estimatedCostUsd
          : Number(((req.durationSec / 60) * 0.006).toFixed(5)),
    };
  };

  return { configured: true, adapter };
}
