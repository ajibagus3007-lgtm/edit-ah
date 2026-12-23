import { MediaAsset } from "@editah/core";
import { uploadMediaFile } from "../api/engineClient";

const SUPPORTED_EXT_RE =
  /\.(mp4|mov|mkv|webm|avi|m4v|mp3|wav|m4a|aac|ogg|flac|png|jpe?g|webp|bmp|gif)$/i;

export function isSupportedMediaFile(file: File): boolean {
  if (
    file.type.startsWith("video/") ||
    file.type.startsWith("audio/") ||
    file.type.startsWith("image/")
  ) {
    return true;
  }
  return SUPPORTED_EXT_RE.test(file.name);
}

export function eventHasFiles(e: DragEvent | React.DragEvent): boolean {
  const dt = e.dataTransfer;
  if (!dt) return false;
  return Array.from(dt.types).includes("Files");
}

export async function importDroppedFiles(params: {
  files: FileList | File[];
  onImported: (asset: MediaAsset, peaks: number[]) => void;
  onToast: (toast: { kind: "info" | "success" | "error"; text: string }) => void;
}): Promise<number> {
  const list = Array.from(params.files);
  const supported = list.filter(isSupportedMediaFile);
  const skipped = list.length - supported.length;

  if (supported.length === 0) {
    params.onToast({
      kind: "error",
      text: "Format file tidak didukung. Gunakan video, audio, atau gambar.",
    });
    return 0;
  }

  let okCount = 0;
  for (const file of supported) {
    try {
      const { asset, peaks } = await uploadMediaFile(file);
      params.onImported(asset, peaks);
      okCount += 1;
    } catch (err) {
      params.onToast({
        kind: "error",
        text: err instanceof Error ? err.message : `Gagal mengimpor "${file.name}".`,
      });
    }
  }

  if (okCount > 0) {
    const extra = skipped > 0 ? ` (${skipped} file dilewati)` : "";
    params.onToast({
      kind: "success",
      text:
        okCount === 1
          ? `1 file media berhasil diimpor ke timeline${extra}.`
          : `${okCount} file media berhasil diimpor ke timeline${extra}.`,
    });
  }
  return okCount;
}
