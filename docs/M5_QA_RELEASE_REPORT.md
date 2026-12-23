# Edit Ah! — Milestone M5 QA & Beta Desktop Release Report

**Date:** 2026-12-23  
**Project Root:** `C:\Projects\edit-ah`  
**Reference Hardware:** `Intel(R) Core(TM) i5-7300U CPU @ 2.60GHz` (`2C/4T`), `Intel HD Graphics 620` (`h264_qsv`), `15.9 GB RAM`, `Windows 10 Pro (10.0.19045)`

---

## 1. M5 Hardening Deliverables
1. **Crash-Safe Storage & WAL Rotation** (`packages/engine/src/server.ts`)
   - Atomic write (`project.json.tmp` -> `rename` -> `project.json`).
   - Automatic backup snapshot (`project.bak.json`) preserved before every write.
   - Automatic recovery fallback in `loadProjectFromDisk()` if `project.json` is truncated or corrupted.
   - Bounded Write-Ahead Log (`project.wal.jsonl`) auto-rotated at `2 MB`.
2. **Portable `.editah.json` Project Export / Import**
   - `GET /api/project/export` downloads full schema v1.0 project (ready for backup & Mobile V2 continuity).
   - `POST /api/project/import` normalizes, validates, and atomically imports `.editah.json` bundles.
   - Backup & Import buttons integrated cleanly in the `Set` tab of `LeftToolPanel.tsx`.
3. **Runtime Diagnostics API** (`GET /api/diagnostics`)
   - Reports real Node version, uptime, RSS/Heap MB, hardware encoder probe, disk quota policy, asset/clip/transcript counts.
4. **UI Crash Boundary & Launcher Hardening**
   - Global React `ErrorBoundary` (`apps/desktop/src/components/ErrorBoundary.tsx`) wrapping `<App />`.
   - `EditAh.cmd` hardened with Node/FFmpeg checks and single-instance `/api/health` check to prevent `EADDRINUSE` on double launch.
5. **Unified Release Gate** (`npm run release:check`)
   - Runs `typecheck` + `build` + full Vitest suite (`M0–M5`).

---

## 2. Measured Verification Results

| Check | Result | Target Budget |
|---|---|---|
| `npm run release:check` | **Exit `0`** (0 TS errors, Vite built in `3.98s`) | Exit `0` |
| Automated Tests (`vitest run`) | **9/9 files, 27/27 tests passed** (`40.99s`) | 100% pass |
| Engine Idle Memory (RSS) | **`70.1 MB`** (`9.2 MB` heap) | `<= 200 MB` |
| Disk Free Space (`C:`) | **`28.38 GB`** (`policyMode: "standard"`) | `>= 5 GB` |
| Proxy Cache Used | **`0 MB`** (limit `2048 MB`) | `<= 2048 MB` |
| Desktop Bundle Size | JS **`116.87 kB`** gzip, CSS **`5.49 kB`** gzip | Lightweight |
| Portable `.editah.json` Export | `HTTP 200`, `23,662 bytes` | Valid schema v1.0 |
| Hardware Export (M0–M4 verified) | `h264_qsv`, **`1.27x–1.28x` realtime**, `durationDeltaSec: 0`, `-14.4 LUFS`, `-6.3 dBTP` | `>= 1.0x`, `<= 0.35s` delta |

---

## 3. Known Limitations (Honest Disclosure)
- Desktop shell currently runs via local Node engine sidecar + chromeless Edge `--app` launcher (`EditAh.cmd`), keeping total repo size tiny (`~153 MB`). Full Tauri v2/Rust native installer packaging is deferred until CI or a dedicated Rust build environment is configured.
- Local `whisper.cpp` / `whisper` CLI is not installed on this machine; Auto Rough Cut runs cleanly via FFmpeg `silencedetect` VAD + script alignment / `.SRT` import / sample script.
- M4 screenshot inspection via `chrome_devtools` MCP was not executed because Chrome remote debugging (`DevToolsActivePort`) was disabled during the M4 verification step; M4 API and real QSV export verification passed cleanly.

---

## 4. Next Milestone: M6 (Mobile V2 Readiness & Touch Companion)
- Shared `@editah/core` schema (`.editah.json`), `240,000 ticks/sec` integer timebase, and responsive mobile-first layout (`390x844` verified) are already in place for M6.
