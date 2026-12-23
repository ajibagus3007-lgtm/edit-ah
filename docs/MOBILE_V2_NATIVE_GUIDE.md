# EditAh! Mobile V2 Native & Companion Architecture Guide

This guide documents how **EditAh!** expands from Desktop V1 (`Windows / macOS`) to Mobile V2 (`Android & iOS`) using one shared canonical core (`@editah/core` / `.editah.json`).

---

## 1. Available Today (Milestone M6 — Mobile V2 Touch-First Companion & PWA)
- **Installable PWA:** `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png`, and `viewport-fit=cover`.
- **Distinct Mobile Reflow (`< 768px`):**
  - `100dvh` full-viewport layout (never overflows mobile browser chrome).
  - Video Program Monitor + compact thumb-scrubbable Canvas Timeline (`176px`).
  - Fixed bottom thumb navigation (`MobileBottomNav`, `>= 44x44 px` touch targets + `env(safe-area-inset-bottom)`).
  - Dismissible slide-up bottom tool drawer sharing the exact same Media, Cut, Teks, Efek, Audio, and Set panels.
- **Local Wi-Fi LAN Mode:** Launch `EditAh-Mobile-LAN.cmd` (or `npm run start:lan`) to open EditAh! directly on an Android or iOS phone on the same Wi-Fi without uploading any media to cloud servers.

## 2. Shared-Core Continuity Matrix (Desktop V1 -> Native Mobile V2)
| Layer | Desktop V1 | Mobile V2 Native (Target) | Reuse |
|---|---|---|---|
| Canonical `.editah.json` Schema & `240,000 ticks/sec` | `@editah/core` | Shared Rust crate (`editah-core`) via UniFFI / Flutter Rust Bridge | 100% |
| Auto Rough Cut (VAD, filler, retake, Story Arc) | FFmpeg + `@editah/core` | `editah-roughcut` + CoreML / NNAPI Whisper INT8 | 95% |
| Pro Audio DSP (EQ, De-Esser, Comp, Auto-Duck, LUFS) | Web Audio + FFmpeg | `editah-audio` + Oboe (Android) / AVAudioEngine (iOS) | 95% |
| Creative FX, Transitions, Color, LUT `.cube` | CSS Preview + FFmpeg `xfade` | `wgpu` WGSL -> Vulkan (Android) / Metal (iOS) | 90% |
| Hardware Video Codec | QSV / NVENC / AMF / MF | Android `MediaCodec` / iOS `AVFoundation` | Adapter |
| UI Shell | React + TS (Express/Pro + Mobile PWA) | Native Touch UI (CapCut-style bottom nav) | Form-factor |

## 3. Portable Project Transfer
Use **Backup** and **Import** in the `Set` tab (`.editah.json`) to move edits seamlessly between desktop and phone with all tracks, keyframes, audio racks, rough-cut transcripts, captions, transitions, FX, and color grades intact.
