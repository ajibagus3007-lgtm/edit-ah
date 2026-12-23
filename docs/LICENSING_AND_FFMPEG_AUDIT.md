# Audit Lisensi & FFmpeg Build — EditAh! v1.0

**Tanggal Audit:** 23 Desember 2026  
**Acuan:** PRD v2.1 §11 (Security, Privacy, Licensing)

## 1. Inventaris Binary Bundled (`EditAh-Setup-v1.0-Standalone.exe`)
| Komponen | Sumber & Versi | Lisensi | Catatan Distribusi |
| :--- | :--- | :--- | :--- |
| `runtime/node.exe` | Node.js `v26.13.1` (`95.45 MB`) | MIT | Aman dibundel secara komersial. |
| `runtime/ffmpeg.exe` & `ffprobe.exe` | `ffmpeg 9.1-full_build-www.gyan.dev` (`220.37 MB` + `220.17 MB`) | **GPL v3** | **Mengandung `--enable-gpl --enable-version3`, `libx264`, `libx265`.** |
| `whisper-cli.exe` (opsional, unduh terpisah) | `ggml-org/whisper.cpp b5907` | MIT | Aman dibundel/diunduh opt-in. |
| Model Whisper `ggml-*-q5_1.bin` | `ggerganov/whisper.cpp` (HuggingFace) | MIT | Diunduh eksplisit oleh user + cek SHA-256. |

## 2. Temuan Kritis FFmpeg Build Flags (Observasi Langsung)
Perintah `ffmpeg -hide_banner -version` menunjukkan:
- `--enable-gpl`
- `--enable-version3`
- `--enable-libx264`, `--enable-libx265`
- `--enable-libass`, `--enable-mediafoundation`, `--enable-libvpl` (Intel QSV)

### Implikasi Hukum & Aksi Wajib Sebelum Rilis Komersial
1. **Untuk pengujian internal & Usability Pilot 5 orang (Fase 2):** aman digunakan apa adanya.
2. **Sebelum distribusi publik komersial (closed-source):**
   - **Ganti** `runtime/ffmpeg.exe` & `ffprobe.exe` dengan **build LGPL-only** (tanpa `--enable-gpl` dan tanpa `--enable-nonfree`, misalnya BtbN `win64-lgpl`), menggunakan encoder hardware OS (`h264_qsv` / `h264_mf`).
   - Hindari distribusi `libx264`/`libx265` dalam aplikasi closed-source tanpa peninjauan penasihat hukum atau kepatuhan GPL.
   - Lakukan review paten codec H.264/HEVC untuk model distribusi komersial.

## 3. Dependensi Aplikasi (NPM & Aset)
| Paket / Aset | Lisensi |
| :--- | :--- |
| React, React-DOM | MIT |
| Vite, Tailwind CSS | MIT |
| Zustand | MIT |
| lucide-react | ISC |
| TypeScript, Vitest | Apache-2.0 / MIT |
| Font `Nunito` (motion logo) | SIL OFL-1.1 |
| Kode `@editah/core`, `@editah/engine`, `@editah/desktop` | Proprietary (EditAh!) |
| Tidak ada API key LLM pihak ketiga yang dibundel | Sesuai ADR-010 |
