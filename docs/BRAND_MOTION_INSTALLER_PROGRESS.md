# EditAh! Brand, Motion Logo & Installer Progress Checkpoint

**Last Updated:** 2026-12-23  
**Root:** `C:\Projects\edit-ah`

## Phase Status
- [x] **Phase 1:** Complete `1:1` App Icon Pack (29 files across `squircle/`, `full-bleed/`, `android-adaptive/`, `reversed-dark/`, `monochrome/`, multi-frame `editah.ico` `8,084 bytes`, visually inspected `1024.png` & `icon-dark-512.png`).
- [x] **Phase 2:** In-App Brand Usage Kit (`SplashLoader.tsx`, `APP_ICON_AND_BRAND_USAGE.md`, Motion Studio link in `Set` tab, `favicon.ico` + `apple-touch-icon.png` wired in `index.html`).
- [x] **Phase 3:** Interactive Motion Graphics Studio (`/motion-studio/index.html`, 6 non-generic modes) + 3 Finalized 60fps "Blade Slice & Magnetic Snap" MP4 Stingers (`editah-logo-intro-16x9.mp4` `1,507,685 bytes`, `1920x1080`, `60fps`, `4.00s`, `h264` + `aac`; `editah-logo-intro-9x16.mp4` `1,818,359 bytes`, `1080x1920`, `60fps`, `4.00s`, `h264` + `aac`; `editah-icon-reveal-1x1.mp4` `1,603,996 bytes`, `1080x1080`, `60fps`, `3.00s`, `h264` + `aac`; keyframe contact sheets visually verified).
- [x] **Phase 4:** Windows Desktop `EditAh.exe` (`16,896 bytes`, `0x4D5A`) + branded self-extracting `EditAh-Setup-v1.0.exe` (`5,215,744 bytes`, `0x4D5A`, bundled `@editah/core` in `node_modules` + HD motion assets, staged payload smoke-tested on port `4199` returning HTTP 200 for `/` and `/motion-studio/index.html`) + Android `EditAh-Mobile-v1.0.apk` (`3,204,474 bytes`, `0x504B` ZIP/APK header, verified `AndroidManifest.xml`, `classes.dex`..`classes3.dex`, `res/mipmap-anydpi-v26/ic_launcher.xml`, `res/mipmap-*/ic_launcher.png`, built via GitHub Actions run `51328830708` and published at `https://github.com/ajibagus3007-lgtm/edit-ah/releases/tag/mobile-v1.0.4`) + `release:check` (10/10 files, 29/29 tests passed).

## PRD v2.1 Upgrade Progress
- [x] **Fase 0 (Governance & ADR):** `AGENTS.md`, `docs/PRD_v2.1.md`, `docs/architecture/ADR-002-v1-windows-beta-before-rust.md` (menetapkan strategi Windows Beta TypeScript/FFmpeg sebelum evaluasi migrasi Rust).
- [x] **Task 1A (Real Local Whisper `whisper.cpp` + Model Manager `AI-001`/`CAP-002`):**
  - Core: `parseWhisperCppJsonToTranscript`, `mergeManualTranscriptEdits`, `manuallyEdited` pada `TranscriptWord` (`packages/core/tests/whisper-local.test.ts`).
  - Engine: `whisper-manager.ts` + endpoints `/api/ai/models*` + mode `whisper-local` di `/api/transcription/analyze` (`packages/engine/tests/whisper-local.test.ts`). Perbaikan nyata: filter ketat `whisper-cli.exe` (hindari stub `main.exe` yang deprecated pada rilis `b5907`).
  - UI: panel **Model AI Lokal (whisper.cpp)** + unduh/batal/hapus/progres SHA-256 + edit teks kata inline (double-click) di `RoughCutPanel.tsx`.
  - Verifikasi nyata: `release:check` lolos `12/12` file (`33/33` tes), unduh `b5907` + `ggml-tiny-q5_1.bin` (`32,152,673 bytes`, SHA-256 cocok), dan transkripsi offline `whisper-cli.exe` berhasil dalam `2,424 ms` menghasilkan timestamp perkata monotonic (`0.11s` sampai `3.54s`).
- [x] **Task 1B (`.editah` Package, Unknown-Field Preservation & Relink Media `PRJ-001`/`PRJ-004`):**
  - Core: `EditAhPackageManifest`, `AssetMediaStatus`, `fingerprint` di `MediaAsset`, preservasi unknown fields & unsupported effects di `normalizeProject`/`cloneAudioRack`/`cloneTranscript`, serta `relinkAssetInProject` (`packages/core/tests/project-package.test.ts`).
  - Engine: `editah-package.ts` (PKZIP builder/reader zero-dependency + CRC32 + proteksi path traversal & decompression bomb 25 MB + `computeFileFingerprint`), update `/api/project/export` (`.editah` ZIP default, `?format=json` kompatibel), `/api/project/import` (auto-detect ZIP/JSON + `missingAssetIds`), serta route baru `GET /api/media/status` & `POST /api/media/relink/:assetId` (`packages/engine/tests/project-package.test.ts`).
  - UI: deteksi **Offline** badge + warning banner + tombol **Relink** per asset di tab Media (`LeftToolPanel.tsx`), import langsung arsip `.editah` biner.
  - Verifikasi nyata: `release:check` lolos `14/14` file (`38/38` tes); E2E HTTP port `4197` lulus penuh (`header=0x504B`, `3,358 bytes`, `online=False -> Relink -> affectedClips=2 -> online=True`).
- [x] **Task 1C (Text/Shape Overlays & Basic Transform Keyframes `MOT-001/002/003`):**
  - Core: `KeyframeEasing`, `TransformKeyframe`, `GraphicOverlayItem`, `motion-keyframes.ts` (`evaluateTransformAtOffset`, keyframe & overlay CRUD, `getActiveOverlaysAtTick`), preservasi di `normalizeProject` (`packages/core/tests/motion-overlays.test.ts`).
  - Engine: ekspresi FFmpeg `overlay` teranimasi (`linear`/`ease-out`) + rendering `drawbox`/`drawtext` overlay sebelum `ass` caption + `overlaysRenderedCount`.
  - UI: preview keyframe & overlay live di `ProgramMonitor.tsx`, kontrol Posisi X/Y + **Keyframe Transform** di `InspectorPanel.tsx`, panel **Layer Judul & Bentuk** (`+ Judul`, `+ Badge`) di `CaptionPanel.tsx`.
- [x] **Task 1D (Export Queue State Machine, Cancellation & Atomic Temp Output `EXP-002`/`§9.3`):**
  - Engine: `ExportCancelledError`, atomic temp output (`.tmp.mp4` -> `probeMediaFile`/`loudnorm` -> `rename`), `AbortSignal` cleanup, antrean FIFO sekuensial (`GET /api/export/queue`, `POST /api/export/:jobId/cancel`), status `queued | preparing | encoding | verifying | done | error | cancelled` (`packages/engine/tests/motion-export-queue.test.ts`).
  - UI: tombol **Batalkan Export** & penanganan state `preparing`/`cancelled` di `ExportModal.tsx`.
- [x] **Task 1E (Zero-Prerequisite Standalone Windows Installer + License Audit):**
  - `EditAhLauncher.cs` memprioritaskan `runtime\node.exe` dan menyisipkan `runtime\` ke `PATH` agar `ffmpeg.exe`/`ffprobe.exe` terbundel dipakai otomatis.
  - `scripts/build-windows-exe.ps1` menghasilkan installer Lean (`EditAh-Setup-v1.0.exe`, `5,249,024 bytes` / `5.01 MB`, `0x4D5A`) dan Standalone 0-prereq (`EditAh-Setup-v1.0-Standalone.exe`, `243,932,672 bytes` / `232.63 MB`, `0x4D5A`). Smoke-test stripped-`PATH` lulus (`ok=True`, `ffmpeg=9.1-full_build-www.gyan.dev`, `encoder=h264_qsv`, `/` & `/motion-studio/index.html` HTTP 200).
  - Audit lisensi FFmpeg GPL vs LGPL dicatat di `docs/LICENSING_AND_FFMPEG_AUDIT.md`.
- [x] **Fase 2 (Automated Corpus, Gate 0 60s Benchmark, Matrix & Pilot Kit):**
  - `scripts/run-fase2-benchmarks.mjs` dijalankan nyata pada `Intel i5-7300U (4T)` / `15.9 GB RAM`: 5/5 aset corpus valid lulus probe, `corrupt_truncated.mp4` gagal aman tanpa crash.
  - Gate 0 60s export (`h264_qsv`, Pro Audio Rack `-14 LUFS`, 1 Text Overlay): **`27.56s` (`2.18x` realtime)**, `24.70 MB`, **A/V sync drift `0 ms` (`0 frames @ 30fps`)**, loudness `-14.0 LUFS` / true peak `-12.6 dBTP`, RSS `69.9 -> 67.6 MB`.
  - Whisper TTS baseline (`tiny-q5_1`): `2,267 ms`, WER `0%` (synthetic English TTS saja; corpus suara manusia Indonesia tetap perlu direkam).
  - Dokumentasi: `docs/testing/compatibility-matrix.md` & `docs/testing/USABILITY_PILOT_5_USERS.md`.
- [x] **Gate 5 (Android Native Offline MVP — Kotlin + Jetpack Media3 `ExoPlayer` & `Transformer`):**
  - Upgrade penuh `apps/mobile-android/` ke Kotlin (`TimelineModel.kt` + JVM unit test `TimelineModelTest.kt`, `DeviceCapabilityProbe.kt`, `OfflineExporter.kt` dengan Media3 `Transformer` + atomic temp output + `BitmapOverlay` + `MediaStore` Gallery save, `MainActivity.kt` dengan mode **Editor Offline** + **LAN Companion**).
  - GitHub Actions run `51345678365` (`29464fe`, `testDebugUnitTest assembleDebug`) lulus pada percobaan pertama.
  - APK terunduh & terverifikasi: `dist/installers/EditAh-Mobile-v2.0-Offline.apk` (`6,866,013 bytes` / `6.55 MB`, header `0x504B`, `AndroidManifest.xml`, `classes.dex`–`classes4.dex`, adaptive icon Opsi 1).
  - Release: `https://github.com/ajibagus3007-lgtm/edit-ah/releases/tag/mobile-v2.0.5`.
- [x] **Gate 6 (`@editah/cloud` — Auth, Entitlement Free/Plus, Managed AI Gateway, Consent, Retention & Cloud Sync):**
  - ADR baru: `docs/architecture/ADR-010-012-gate6-gate7.md`.
  - Package zero-dependency `packages/cloud/`: `scrypt` + `timingSafeEqual` auth & token revocation, Free/Plus entitlement server-authoritative + HMAC billing webhook, blokir API key provider dari client (`USER_API_KEY_FORBIDDEN`), consent eksplisit, kuota bulanan, honest `503 AI_PROVIDER_NOT_CONFIGURED`, retention purge + delete account cascade, chunked resumable `.editah` sync + Range download + **conflict copy** anti-overwrite (`packages/cloud/tests/cloud-service.test.ts` `3/3` lulus).
  - UI Desktop opsional: `apps/desktop/src/components/CloudAccountCard.tsx` (tab `Set`, tanpa kolom API key; editing offline 100% independen).
- [x] **Gate 7 (`@editah/web` — Web Companion PWA untuk macOS/iOS):**
  - Workspace standalone `apps/web/` (Vite built `1.24s`, `81.45 kB` gzip JS, PWA manifest + `sw.js`).
  - Deteksi kapabilitas runtime (`WebGL2`, `WebGPU`, `WebCodecs`, `OPFS`, `IndexedDB`, estimasi kuota), parser/builder `.editah` PKZIP murni browser + guard path traversal & 25 MB, penyimpanan draft OPFS/IndexedDB, `WebGl2Canvas` (fallback Canvas2D), edit judul/caption/overlay/trim dasar, dan panel **Placeholder Efek Desktop** menjaga unknown fields utuh (`apps/web/tests/web-companion.test.ts` `2/2` lulus).
- [x] **Official Brand Kit Replacement (`assets/brand-kit/`):**
  - Seluruh aset resmi dari `c:\Users\USER\Documents\EditAh\EditAh-aset-logo\` (12 SVG, 12 PNG, `tokens.css`, `tokens.json`, `BACA-SAYA.md`) diarsipkan ke `assets/brand-kit/` dan disinkronkan ke `assets/logos/` (`icon-only/`, `full-horizontal/`, `stacked/`, `logotype/`, `monochrome/`).
  - 4 video motion resmi menggantikan 3 render sintetis lama di `assets/motion/` dan `/motion-studio/videos/`: `editah-intro-16x9.mp4` (`994,560 bytes`, `1920x1080`, `30fps`, `9.0s`), `editah-splash-9x16.mp4` (`901,395 bytes`, `1080x1920`, `30fps`, `9.0s`), `editah-loading-loop-9x16.mp4` (`99,604 bytes`, `1080x1920`, `30fps`, `2.4s`), `editah-export-selesai-9x16.mp4` (`349,418 bytes`, `1080x1920`, `30fps`, `4.6s`).
  - `scripts/sync-brand-kit-icons.ps1` me-regenerate seluruh ikon `1:1` (`squircle/`, `full-bleed/`, `android-adaptive/` safe-zone `58%`, `reversed-dark/`, `monochrome/`), multi-frame `editah.ico` (`16,770 bytes`), `apps/desktop/public/icons/`, `apps/web/public/icons/`, dan Android `res/mipmap-*` + `res/drawable/ic_launcher_foreground.png`.
  - Komponen & token diperbarui: `apps/desktop/src/styles/theme.css`, `EditAhLogo.tsx` (`lockup-dark.svg` / `lockup-light.svg` / `icon-full-color.svg`), `SplashLoader.tsx` (`lockup-stacked-dark.svg` / `lockup-stacked-light.svg` + token motion resmi), `TopBar.tsx`, `motion-studio/index.html` (header ikon resmi + galeri putar/unduh 4 MP4), `apps/web/` (icon, manifest, header lockup, tokens), `sw.js` cache bump `v2`, `EditAhSetup.cs` (teks header Obsidian `#111318` di atas Tangerine `#FF6B1A`), serta `docs/APP_ICON_AND_BRAND_USAGE.md` & `docs/brand-guidelines.md`.
  - Verifikasi: `npm.cmd run release:check` exit `0` (`5/5` workspace, `18/18` file tes, `47/47` tes lulus). Installer di-rebuild: `EditAh.exe` (`25,600 bytes`, `0x4D5A`), `EditAh-Setup-v1.0.exe` (`5,033,472 bytes` / `4.80 MB`, `0x4D5A`), `EditAh-Setup-v1.0-Standalone.exe` (`243,725,312 bytes` / `232.43 MB`, `0x4D5A`, smoke-test stripped-`PATH` lulus: `ok=True`, `ffmpeg=9.1-full_build-www.gyan.dev`, `encoder=h264_qsv`, `/` & `/motion-studio/index.html` HTTP 200).
- [ ] **Manual Ajie (Uji Fisik, Provider & Legal Sebelum Rilis Publik):**
  - Pilot 5 kreator Windows (`docs/testing/USABILITY_PILOT_5_USERS.md`) + rekam dataset WER Bahasa Indonesia.
  - Uji fisik `EditAh-Mobile-v2.0-Offline.apk` di HP Android & uji `apps/web` di Safari macOS/iOS.
  - Ganti FFmpeg GPL -> LGPL, pasang Code Signing Windows + keystore release Play Store, dan sambungkan HTTPS/TLS + DB/S3 + provider AI + payment gateway ke `@editah/cloud`.

## Resume Instructions
Seluruh cakupan kode **PRD v2.1 (Fase 0, Task 1A–1E, Harness Fase 2, Gate 5 Android Native Offline, Gate 6 Cloud Service, Gate 7 Web Companion)** + **Official Brand Kit Replacement** sudah selesai dan lulus `release:check` (`5/5` workspace, `18/18` file tes, `47/47` tes). Perubahan brand kit belum di-commit (APK Android baru akan ikut terbangun otomatis dengan ikon baru setelah perubahan di-commit & di-push ke GitHub).
