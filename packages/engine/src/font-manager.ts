import fs from "node:fs/promises";
import path from "node:path";
import { CustomFontRecord, makeUniqueId } from "@editah/core";

const SYSTEM_FONT_CANDIDATES: Array<{ family: string; file: string }> = [
  { family: "Arial", file: "arial.ttf" },
  { family: "Segoe UI", file: "segoeui.ttf" },
  { family: "Bahnschrift", file: "bahnschrift.ttf" },
  { family: "Impact", file: "impact.ttf" },
  { family: "Verdana", file: "verdana.ttf" },
  { family: "Trebuchet MS", file: "trebuc.ttf" },
  { family: "Tahoma", file: "tahoma.ttf" },
  { family: "Georgia", file: "georgia.ttf" },
  { family: "Consolas", file: "consola.ttf" },
];

const ALLOWED_FONT_EXTS = new Set([".ttf", ".otf", ".woff2"]);

function deriveFamilyName(fileName: string): string {
  const stem = path.basename(fileName, path.extname(fileName));
  return (
    stem
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "CustomFont"
  );
}

export async function listSystemFonts(): Promise<string[]> {
  if (process.platform !== "win32") {
    return ["Arial", "Helvetica", "Verdana", "Georgia"];
  }
  const fontsDir = "C:\\Windows\\Fonts";
  const available: string[] = [];
  for (const candidate of SYSTEM_FONT_CANDIDATES) {
    try {
      await fs.access(path.join(fontsDir, candidate.file));
      available.push(candidate.family);
    } catch {
      // Skip missing font
    }
  }
  return available.length > 0 ? available : ["Arial"];
}

export async function listCustomFonts(fontsDir: string): Promise<CustomFontRecord[]> {
  try {
    const entries = await fs.readdir(fontsDir);
    const out: CustomFontRecord[] = [];
    for (const fileName of entries) {
      const ext = path.extname(fileName).toLowerCase();
      if (!ALLOWED_FONT_EXTS.has(ext)) continue;
      const stat = await fs.stat(path.join(fontsDir, fileName));
      out.push({
        id: `font-${fileName}`,
        familyName: deriveFamilyName(fileName),
        fileName,
        createdAt: stat.mtime.toISOString(),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function listAvailableFonts(fontsDir: string): Promise<{
  systemFonts: string[];
  customFonts: CustomFontRecord[];
}> {
  const [systemFonts, customFonts] = await Promise.all([
    listSystemFonts(),
    listCustomFonts(fontsDir),
  ]);
  return { systemFonts, customFonts };
}

export async function saveUploadedFont(
  fontsDir: string,
  originalFileName: string,
  buffer: Buffer
): Promise<CustomFontRecord> {
  const ext = path.extname(originalFileName).toLowerCase();
  if (!ALLOWED_FONT_EXTS.has(ext)) {
    throw new Error("Format font tidak didukung. Gunakan file .ttf, .otf, atau .woff2.");
  }
  if (buffer.byteLength === 0) {
    throw new Error("File font kosong.");
  }
  if (buffer.byteLength > 20 * 1024 * 1024) {
    throw new Error("Ukuran file font maksimal 20 MB.");
  }

  await fs.mkdir(fontsDir, { recursive: true });
  const baseSafe = path
    .basename(originalFileName, ext)
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "custom-font";
  const fileName = `${baseSafe}${ext}`;
  await fs.writeFile(path.join(fontsDir, fileName), buffer);

  return {
    id: makeUniqueId("font"),
    familyName: deriveFamilyName(fileName),
    fileName,
    createdAt: new Date().toISOString(),
  };
}
