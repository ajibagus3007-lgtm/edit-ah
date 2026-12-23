import fs from "node:fs/promises";
import path from "node:path";
import { CustomLutRecord, makeUniqueId } from "@editah/core";

function deriveLutName(fileName: string): string {
  return (
    path
      .basename(fileName, path.extname(fileName))
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "Custom LUT"
  );
}

export async function listCustomLuts(lutsDir: string): Promise<CustomLutRecord[]> {
  try {
    const files = await fs.readdir(lutsDir);
    const out: CustomLutRecord[] = [];
    for (const fileName of files) {
      if (path.extname(fileName).toLowerCase() !== ".cube") continue;
      const stat = await fs.stat(path.join(lutsDir, fileName));
      out.push({
        id: `lut-${fileName}`,
        name: deriveLutName(fileName),
        fileName,
        createdAt: stat.mtime.toISOString(),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function saveUploadedLut(
  lutsDir: string,
  originalFileName: string,
  buffer: Buffer
): Promise<CustomLutRecord> {
  if (path.extname(originalFileName).toLowerCase() !== ".cube") {
    throw new Error("Format LUT tidak didukung. Gunakan file .cube.");
  }
  if (buffer.byteLength === 0) {
    throw new Error("File LUT kosong.");
  }
  if (buffer.byteLength > 10 * 1024 * 1024) {
    throw new Error("Ukuran file LUT maksimal 10 MB.");
  }

  const text = buffer.toString("utf8");
  if (!/LUT_3D_SIZE\s+\d+/i.test(text) && !/LUT_1D_SIZE\s+\d+/i.test(text)) {
    throw new Error("File .cube tidak valid (header LUT_3D_SIZE tidak ditemukan).");
  }

  await fs.mkdir(lutsDir, { recursive: true });
  const safeBase =
    path
      .basename(originalFileName, ".cube")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "custom-lut";
  const fileName = `${safeBase}.cube`;
  await fs.writeFile(path.join(lutsDir, fileName), buffer);

  return {
    id: makeUniqueId("lut"),
    name: deriveLutName(fileName),
    fileName,
    createdAt: new Date().toISOString(),
  };
}
