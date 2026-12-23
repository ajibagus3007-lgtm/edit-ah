# Matriks Kompatibilitas & Benchmark Fase 2 — EditAh!

**Tanggal Pengukuran:** 23 Desember 2026  
**Sumber Data Mentah:** `.editah-cache/benchmark-corpus/fase2-results.json` (dijalankan oleh `scripts/run-fase2-benchmarks.mjs`)

## 1. Perangkat Uji Aktual (Windows Minimum/Harian)
| Parameter | Nilai Terukur |
| :--- | :--- |
| OS | `win32 10.0.19045` (Windows 10 22H2) |
| CPU | `Intel(R) Core(TM) i5-7300U CPU @ 2.60GHz` (4 thread) |
| RAM | `15.9 GB` |
| Hardware Encoder | `h264_qsv` (Intel Quick Sync) |
| FFmpeg | `9.1-full_build-www.gyan.dev` |
| Node.js | `v26.13.1` |

## 2. Hasil Uji Test Corpus & Corrupt Media
| Asset | Resolusi / FPS | Codec / Audio | Durasi | Status Probe |
| :--- | :--- | :--- | :--- | :--- |
| `h264_720p30.mp4` | `1280x720` @ `30 fps` | `h264` / `48 kHz` | `5s` | Lulus |
| `h264_1080p30.mp4` | `1920x1080` @ `30 fps` | `h264` / `48 kHz` | `5s` | Lulus |
| `h264_1080p60.mp4` | `1920x1080` @ `60 fps` | `h264` / `48 kHz` | `5s` | Lulus |
| `vfr_mobile.mp4` | `720x1280` @ `29.58 fps` | `h264` / `44.1 kHz` | `5s` | Lulus *(catatan: `isVfr` terdeteksi `false` pada sintetik ringan)* |
| `gate0_60s.mp4` | `1280x720` @ `30 fps` | `h264` / `48 kHz` | `60s` | Lulus |
| `corrupt_truncated.mp4` | `256 bytes` acak | korup | - | Gagal aman tanpa crash (`ffprobe` error tertangkap) |

## 3. Hasil Gate 0 Export 60 Detik & A/V Sync Drift (PRD §13.2 & AUD-003)
Pengujian: 1 klip 60 detik `720p 30fps` + Pro Audio Rack (`clear-talking-head`) + target `-14 LUFS` + 1 layer Text Overlay.

| Metrik | Target PRD | Hasil Aktual Terukur | Status |
| :--- | :--- | :--- | :--- |
| Kecepatan Export | `<= 1.5x` durasi | **`27.56 detik` (`2.18x` realtime)** | Lulus |
| Ukuran Output | - | `25,902,113 bytes` (`24.70 MB`) | Tercatat |
| Durasi Video / Audio | - | `60.00s` / `60.00s` | Selaras |
| **A/V Sync Drift** | `<= 1 frame` (`<= 33.3 ms`) | **`0 ms` (`0 frames @ 30fps`)** | Lulus |
| Loudness Terintegrasi | `-14 LUFS` | **`-14.0 LUFS`** | Lulus |
| True Peak | `<= -1.0 dBTP` | **`-12.6 dBTP`** | Lulus |
| Overlays Rendered | `1` | `1` | Lulus |
| RAM RSS Engine | Ringan | `69.9 MB -> 67.6 MB` | Lulus |

## 4. Hasil Local Whisper Baseline (`whisper.cpp b5907` / `ggml-tiny-q5_1.bin`)
- **Dataset:** Synthetic English TTS bersih (`13` kata: *"Video editing becomes fast and simple. Export clean captions right on your laptop."*).
- **Waktu Inferensi CPU:** **`2,267 ms` (`2.27 detik`)**.
- **WER (baseline TTS):** **`0%`** (edit distance `0/13`).
- **Timestamp Monotonic:** **`true`**.
- **Keterbatasan Jujur:** angka `0%` ini **bukan** klaim WER Bahasa Indonesia nyata. Held-out corpus suara manusia Bahasa Indonesia (beragam aksen, bising, code-switching ID-EN) tetap wajib direkam & diuji sebelum rilis publik (lihat PRD §6.6 & §13.8).

## 5. Status Kompatibilitas Lintas Platform
| Platform | Status Saat Ini | Catatan |
| :--- | :--- | :--- |
| **Windows Desktop (Intel i5-7300U, 16 GB)** | **Teruji penuh** | `release:check` `16/16` file (`42/42` tes), Gate 0 60s lulus, Standalone `.exe` smoke-test lolos tanpa Node/FFmpeg di `PATH`. |
| **Windows PC Lain (Gen 6 / Gen 10+ / AMD)** | **Belum diuji fisik** | Butuh pengujian manual di perangkat berbeda saat Fase 2/3. |
| **Android Native Offline (Kotlin + Jetpack Media3 `1.4.1`)** | **CI Test & Build Lolos** | `EditAh-Mobile-v2.0-Offline.apk` (`6.55 MB`, `0x504B`, `testDebugUnitTest assembleDebug` lulus di run `51345678365`). Uji fisik thermal/MediaCodec di HP Android 11–13 masih perlu dilakukan manual. |
| **Web Companion PWA (`@editah/web`, macOS / iOS / Browser)** | **Build & Unit Test Lolos** | Built `1.24s` (`81.45 kB` gzip JS), `.editah` PKZIP browser round-trip + placeholder guard lulus (`2/2` tes). Uji fisik Safari macOS/iOS masih perlu dilakukan manual. |
| **Cloud Service (`@editah/cloud`, Gate 6)** | **Integration Test Lolos** | Zero-dependency HTTP service lulus `3/3` integration test (auth, HMAC webhook, ADR-010 block, consent, quota, honest `503`, retention purge, chunked sync + conflict copy). Produksi publik butuh TLS + DB/object storage + DPA provider. |
