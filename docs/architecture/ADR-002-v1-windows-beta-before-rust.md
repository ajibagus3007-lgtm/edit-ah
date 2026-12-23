# ADR-002-v1: Pertahankan TypeScript Core & Node/FFmpeg Engine untuk Windows Beta Sebelum Evaluasi Migrasi Rust

**Status:** ACCEPTED (jembatan pragmatis v1.x menuju PRD v2.1 ADR-002)  
**Tanggal:** 23 Desember 2026  
**Pemilik keputusan:** Ajie

## Konteks
PRD v2.1 mengusulkan Shared Editing Core berbasis Rust (`crates/editah-core`) dengan Tauri Desktop, Android Native (Kotlin + MediaCodec), dan renderer `wgpu`. Sementara itu, codebase nyata `C:\Projects\edit-ah` saat ini sudah memiliki TypeScript Core (`packages/core`), Node/FFmpeg Engine (`packages/engine`), React/Vite UI (`apps/desktop`), Pro Audio Rack, Auto Rough Cut, Per-Word Captions, CapCut Creative FX, serta Windows `.exe` dan lulus 29/29 test.

Melakukan rewrite penuh ke Rust sekarang akan menghabiskan waktu berbulan-bulan sebelum ada validasi 5 pengguna nyata.

## Keputusan
1. **Untuk seri v1.x (hingga Windows Beta & Usability Pilot 5 kreator selesai):** pertahankan `packages/core` (TypeScript), `packages/engine` (Node.js + FFmpeg CLI), dan `apps/desktop` (React + Vite).
2. **Adopsi segera kontrak kritis PRD v2.1 di atas stack sekarang:**
   - Local ASR nyata (`whisper.cpp`) + Local Model Manager dengan verifikasi SHA-256 (`AI-001`, `CAP-002`).
   - Format project `.editah` berversi dengan `manifest.json`, unknown-field preservation, dan Relink Media (`PRJ-001`, `PRJ-004`).
   - Layer Text/Shape & basic transform keyframes konsisten preview/export (`MOT-001/002/003`).
   - Export Queue state machine dengan atomic temp output & cancellation token (`EXP-002`).
   - Standalone zero-prerequisite Windows installer + benchmark sync drift 10 menit (`AUD-003`).
3. **Evaluasi migrasi Rust (`crates/editah-core`) + `wgpu`:** hanya dilakukan setelah pilot 5 pengguna selesai dan bukti bottleneck nyata terkumpul (misal divergensi logika timeline antara Windows TypeScript dan Android Kotlin).

## Konsekuensi
- **Positif:** waktu menuju beta nyata terpangkas drastis; seluruh 29/29 test dan fitur M0–M6 tetap terpakai.
- **Negatif:** Android Native (Gate 5) nantinya memakai Kotlin + Media3/MediaCodec dengan duplikasi sementara sebagian kecil model timeline hingga evaluasi Rust dilakukan.
