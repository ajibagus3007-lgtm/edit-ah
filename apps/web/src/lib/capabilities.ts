export interface BrowserCapabilities {
  browserLabel: string;
  osLabel: string;
  webgl2: boolean;
  webgpu: boolean;
  webCodecs: boolean;
  opfs: boolean;
  indexedDb: boolean;
  storageQuotaMb: number | null;
  storageUsedMb: number | null;
  mode: "Companion-Optimal" | "Companion-Basic";
}

function detectBrowserName(ua: string): string {
  if (/Edg\//.test(ua)) return "Edge";
  if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return "Safari";
  if (/Firefox\//.test(ua)) return "Firefox";
  return "Browser";
}

function detectOsName(ua: string): string {
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
  if (/Macintosh|Mac OS X/.test(ua)) return "macOS";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows";
  return "Web";
}

/**
 * Runtime capability detector for Web Companion (ADR-012).
 * Never assumes WebGPU, WebCodecs, or OPFS availability from OS name alone.
 */
export async function detectBrowserCapabilities(): Promise<BrowserCapabilities> {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const browserLabel = detectBrowserName(ua);
  const osLabel = detectOsName(ua);

  let webgl2 = false;
  try {
    const canvas = document.createElement("canvas");
    webgl2 = Boolean(canvas.getContext("webgl2"));
  } catch {
    webgl2 = false;
  }

  const webgpu = typeof navigator !== "undefined" && "gpu" in navigator;
  const webCodecs =
    typeof window !== "undefined" &&
    "VideoDecoder" in window &&
    "VideoEncoder" in window;
  const opfs =
    typeof navigator !== "undefined" &&
    Boolean(navigator.storage && typeof navigator.storage.getDirectory === "function");
  const indexedDb = typeof window !== "undefined" && "indexedDB" in window;

  let storageQuotaMb: number | null = null;
  let storageUsedMb: number | null = null;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === "number") storageQuotaMb = Math.round(est.quota / (1024 * 1024));
      if (typeof est.usage === "number") storageUsedMb = Math.round(est.usage / (1024 * 1024));
    }
  } catch {
    // Private browsing or blocked estimate
  }

  const mode = webgl2 && (opfs || indexedDb) ? "Companion-Optimal" : "Companion-Basic";
  return {
    browserLabel,
    osLabel,
    webgl2,
    webgpu,
    webCodecs,
    opfs,
    indexedDb,
    storageQuotaMb,
    storageUsedMb,
    mode,
  };
}
