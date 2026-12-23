import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { discoverLocalLanUrls } from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

describe("Milestone M6 — Mobile V2 Companion, PWA & Brand Assets", () => {
  it("discovers valid local LAN IPv4 URLs for phone companion pairing", () => {
    const urls = discoverLocalLanUrls(4174);
    expect(Array.isArray(urls)).toBe(true);
    for (const u of urls) {
      expect(u).toMatch(/^http:\/\/\d+\.\d+\.\d+\.\d+:4174$/);
    }
  });

  it("ships valid PWA manifest, service worker, brand SVGs, and mobile launcher", async () => {
    const manifestRaw = await fs.readFile(
      path.join(REPO_ROOT, "apps/desktop/public/manifest.webmanifest"),
      "utf8"
    );
    const manifest = JSON.parse(manifestRaw) as {
      name: string;
      short_name: string;
      display: string;
      icons: Array<{ src: string }>;
    };
    expect(manifest.short_name).toBe("EditAh!");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    const requiredFiles = [
      "apps/desktop/public/sw.js",
      "apps/desktop/public/icons/icon-full-color.svg",
      "assets/logos/icon-only/icon-full-color.svg",
      "assets/logos/icon-only/icon-reversed.svg",
      "assets/logos/full-horizontal/logo-full-color.svg",
      "assets/logos/full-horizontal/logo-reversed.svg",
      "assets/logos/monochrome/logo-black.svg",
      "assets/logos/monochrome/logo-white.svg",
      "docs/brand-guidelines.md",
      "docs/MOBILE_V2_NATIVE_GUIDE.md",
      "EditAh-Mobile-LAN.cmd",
    ];
    for (const rel of requiredFiles) {
      const stat = await fs.stat(path.join(REPO_ROOT, rel));
      expect(stat.size).toBeGreaterThan(50);
    }
  });
});
