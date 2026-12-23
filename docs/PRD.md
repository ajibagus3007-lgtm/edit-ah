# Product Requirements Document (PRD) — Edit Ah!

**Document Version:** 1.0  
**Product Name:** **Edit Ah!**  
**Tagline:** *Semudah CapCut. Se-proper Premiere Pro. Sekencang Native di Laptop Kentang.*  
**Platform Strategy:** Desktop-First (V1: Windows 10/11 & macOS) → Mobile Companion & Native App (V2: Android & iOS via Shared Core Engine)  
**Target Reference Hardware (Baseline):** Intel Core i5-7300U (2C/4T, 2.6 GHz), Intel HD Graphics 620 (Quick Sync / D3D11VA), 8–16 GB RAM, 128 GB SSD (tight free disk space `< 10 GB`)  
**Date:** 2026-12-23  

---

## 1. Executive Summary & Product Vision

**Edit Ah!** adalah aplikasi video editor native yang menggabungkan **kecepatan dan kemudahan kreatif ala CapCut** dengan **kedalaman kontrol editing & audio mixing kelas Adobe Premiere Pro**, dibangun dari awal agar **berjalan super ringan, responsif, dan hemat ruang penyimpanan di laptop spesifikasi rendah ("laptop kentang")**.

Berbeda dari CapCut yang semakin berat akibat bloatware sosial, iklan, dan paywall fitur dasar—serta berbeda dari Premiere Pro yang menuntut spesifikasi tinggi dan kurva belajar curam—**Edit Ah!** dirancang khusus untuk kreator talking-head, storyteller, edukator, podcaster, dan freelance editor yang ingin:
1. Memangkas 70–85% waktu *rough cut* lewat **Auto Rough Cut** cerdas (otomatis memotong jeda hening, filler, salah ucap/pengulangan take, dan merapatkan alur storytelling).
2. Menghasilkan kualitas suara layak tayang (*broadcast-ready*) lewat **Pro Audio Suite ala Premiere Pro** (Multi-Track Mixer, 5-Band Parametric EQ, Compressor, De-Esser, Noise Reduction, Auto-Ducking, LUFS Normalization, J/L-Cut, Audio Keyframing).
3. Menyelesaikan sentuhan visual kreatif secepat CapCut (Per-word Auto Captions, Transitions, CapCut-class Effects, Speed Ramp, Keyframes, Masking, Chroma Key, Cutout, Animated B-Roll, LUTs).
4. Memulai di **Desktop (V1)** lalu memperluas mulus ke **HP Android & iOS (V2)** dengan satu format project dan core engine yang sama.

### Product Principles
1. **Zero Bloat, Performance First:** Setiap fitur baru wajib lulus budget RAM, CPU 2-core, dan disk ketat. Aset kreatif (stiker, SFX, template, LUT) diunduh *on-demand*, bukan dipaksakan di installer.
2. **Express di Permukaan, Pro di Dalam:** Pemula cukup klik 1 tombol (*Express Mode*), editor berpengalaman bisa membuka seluruh panel presisi (*Pro Mode*) tanpa berpindah aplikasi atau engine.
3. **AI Mempercepat, Manusia Pegang Kendali:** Semua potongan Auto Rough Cut dan preset audio bersifat **100% non-destruktif**, bisa di-audit, di-toggle, dan di-undo.
4. **Local-First & Privacy-Safe:** File video dan audio pengguna tidak pernah diunggah otomatis ke server. Pemrosesan media selalu berjalan lokal menggunakan akselerasi hardware perangkat.
5. **Satu Core untuk Desktop & HP:** Arsitektur timeline, DSP audio, shader visual, dan format project `.editah` didesain sejak Hari Pertama agar portabel ke Android/iOS di V2.

---

## 2. Problem Statement & Competitive Positioning

### Masalah Nyata Kreator & Editor Saat Ini
1. **CapCut makin berat & membatasi:** Ukuran instalasi + cache membengkak hingga bergiga-giga (sering menyumbat SSD 128 GB), fitur dasar makin banyak dikunci paywall, audio editing dangkal (tidak ada Parametric EQ sejati, Compressor penuh, De-Esser, submix bus, atau J/L-cut presisi), dan *rough cut* talking head panjang masih memakan waktu manual.
2. **Premiere Pro / DaVinci Resolve terlalu berat & lambat untuk konten cepat:** Membutuhkan RAM 16–32 GB + GPU diskrit agar lancar, setup proxy ribet, tidak punya workflow *per-word dynamic captions* dan efek sosial seinstan CapCut, serta *rough cut* talking head masih butuh plugin eksternal berbayar.
3. **Descript / Editor Cloud lambat untuk file besar & boros kuota:** Wajib upload video mentah ratusan MB–GB ke cloud sebelum bisa mulai mengedit.

### Matriks Posisi Produk

| Aspek | **Edit Ah!** | CapCut Desktop | Adobe Premiere Pro | Descript |
|---|---|---|---|---|
| **Ringan di Laptop 2-Core & SSD Sempit** | **Sangat Ringan** (`< 45 MB` installer, cache ketat, QSV HW accel) | Sedang–Berat (cache & bloat 2–8 GB) | Berat (butuh 4–8 core + dGPU ideal) | Sedang (berat di upload & Electron) |
| **Kemudahan UX & Efek Kreatif** | **Tinggi (Express Mode ala CapCut)** | Sangat Tinggi | Rendah–Sedang (kurva curam) | Sedang |
| **Auto Rough Cut Talking Head & Story** | **Native (Offline Tight Cut + Hybrid Story Cut)** | Dasar (silence cut terbatas) | Terbatas (Text-based manual) | Sangat Baik (butuh upload cloud) |
| **Audio Editing Profesional** | **Lengkap (EQ, Comp, De-Esser, LUFS, Bus, J/L-Cut)** | Sangat Dasar | Sangat Lengkap | Dasar–Sedang |
| **Privasi & Offline-First** | **100% Video Lokal (Hybrid AI kirim teks saja)** | Banyak fitur tergantung cloud | Lokal | Cloud-dependent |
| **Path ke Mobile (HP)** | **V2 Native (Shared Rust Core)** | Ada | Terbatas (Premiere Rush lemah) | Tidak ada NLE penuh |

---

## 3. Goals, Non-Goals & Anti-Goals

### Goals (V1 — Desktop)
- **G1 — Ultra-Light Desktop Performance:** Berjalan mulus pada laptop referensi (`Intel i5-7300U 2C/4T`, `Intel HD 620`, `8–16 GB RAM`, sisa disk `< 10 GB`) dengan timeline scrubbing responsif (`>= 50 fps` pada proxy) dan hardware-accelerated export.
- **G2 — CapCut-Parity Core Creative Toolkit:** Menyediakan seluruh alat inti CapCut (multi-track timeline, split/trim/ripple, universal keyframes, speed curve, transitions, video FX, color grading/LUT, masking, chroma key/cutout, word-by-word auto captions, compound clips, safe zones).
- **G3 — Flagship Auto Rough Cut:** Mengubah video talking-head mentah 10–20 menit menjadi *tight rough cut* yang padat dan enak ditonton dalam hitungan detik–menit (mode Offline penuh + mode Hybrid Storytelling AI opsional tanpa upload video).
- **G4 — Flagship Premiere-Grade Audio Suite:** Memberikan kualitas pengolahan suara yang setara *Essential Sound + Audio Track Mixer + Parametric EQ/Dynamics* di Premiere Pro, dengan parity 100% antara live preview dan hasil export.
- **G5 — Mobile-Ready Foundation:** Menjaga 100% logika editing, DSP audio, dan schema project terisolasi di shared core engine agar pengembangan V2 Android/iOS tidak perlu menulis ulang bisnis logika.

### Non-Goals (V1)
- ❌ 3D VFX compositing berat (seperti After Effects / Fusion node-based 3D camera tracker).
- ❌ Multi-camera live switching 8+ kamera simultan di V1.
- ❌ Feed media sosial internal, katalog template viral berbasis iklan, atau akun wajib untuk mulai mengedit.
- ❌ Rendering video di server cloud (semua render berjalan lokal di perangkat user).
- ❌ AI video generation (text-to-video) sebagai bagian inti V1.
- ❌ Kolaborasi real-time multi-user serentak di V1 (cukup ekspor/impor bundel project `.editah`).

### Anti-Goals (Definisi Gagal Meski Fitur "Ada")
- 🚫 **Installer > 80 MB atau Idle RAM > 220 MB:** Mengkhianati janji "jauh lebih ringan dari CapCut".
- 🚫 **Mengisi penuh SSD user tanpa izin:** Cache proxy tanpa batas ukuran yang membuat drive C penuh dan sistem crash.
- 🚫 **Potongan Auto Rough Cut terdengar bunyi "klik/pop" atau memotong suku kata terakhir:** Membuat video terasa amatir.
- 🚫 **Audio Preview berbeda dari Audio Export:** Apa yang terdengar saat diedit (EQ, Compressor, Ducking, LUFS) wajib identik saat menjadi MP4.
- 🚫 **Upload file video/audio diam-diam ke cloud:** Melanggar prinsip local-first privacy.
- 🚫 **VFR A/V Drift:** Video talking-head hasil rekaman HP (Variable Frame Rate) kehilangan sinkronisasi bibir dan suara saat diedit atau diekspor.

---

## 4. Target Personas & Primary User Journeys

### Persona Utama

| Persona | Profil & Perangkat | Pain Point Utama | Fitur Kunci yang Dicari |
|---|---|---|---|
| **P1 — Talking-Head & Storytelling Creator** | Kreator edukasi, bisnis, personal brand, podcaster (Reels, TikTok, YouTube). Laptop kerja tipis (i5/Ryzen 5, iGPU, 8–16 GB RAM). | Rekam 15 menit banyak *"eee"*, jeda mikir, dan ulang kalimat 3x. CapCut lemot, Premiere terlalu ribet. | **Auto Rough Cut**, **Per-Word Auto Captions (ID/EN)**, **1-Click Voice Polish**, **Animated B-Roll**. |
| **P2 — Pro / Freelance Social Editor** | Editor konten klien / agensi yang terbiasa di Premiere Pro tapi butuh kecepatan eksekusi ala CapCut. | Harus bolak-balik Premiere (untuk audio & J/L-cut) lalu CapCut (untuk caption & FX), bikin kerja dua kali. | **Pro Workspace (`J/K/L`, `B`, `Ctrl+L`)**, **Parametric EQ + Compressor + De-Esser + LUFS**, **Keyframe Bezier**, **LUT `.cube`**, **CapCut FX**. |
| **P3 — Budget / Low-Spec Laptop User ("Laptop Kentang")** | Mahasiswa, UMKM, kreator pemula dengan laptop i3/i5 lawas (2–4 core), RAM 8 GB, SSD 128–256 GB hampir penuh. | Aplikasi editor lain sering *Not Responding*, fan ngebut, SSD penuh cache, export gagal di tengah jalan. | **Ultra-Light Native App**, **Auto Low-Res Proxy + Strict Disk Cap**, **Intel Quick Sync / HW Export**, **Crash-Safe Auto-Save**. |

### User Journey Utama

#### Journey 1: Video Talking Head 15 Menit → Storytelling Padat 90 Detik (< 5 Menit)
1. User membuka **Edit Ah!** (`< 1.8 detik` cold start) → drop file rekaman HP `.mp4/.mov` (termasuk VFR).
2. App mendeteksi VFR & hardware Intel HD 620 → langsung membuat audio waveform (`16kHz`) & proxy ringan (`540p` via hardware QSV di background tanpa memblokir UI).
3. User klik **Auto Rough Cut**:
   - Memilih pacing (*YouTube Crisp* / *Reels Rapid* / *Podcast Natural*).
   - Mode **Offline Tight Cut** dalam hitungan detik memotong jeda hening, filler (*"eee/anu"*), dan kalimat yang diulang (*false start*).
   - (Opsional) User mengaktifkan **Smart Storytelling Cut (Hybrid)** → hanya teks transkrip (`~15 KB`) dikirim ke AI untuk menandai kalimat bertele-tele & memilih *take* terbaik dengan struktur *Hook → Isi → Klimaks → CTA*.
4. User meninjau hasil lewat **Transcript Editor** (kata tercoret bisa diklik untuk dikembalikan seketika; urutan paragraf bisa di-drag untuk mengubah urutan video).
5. Setiap titik sambungan otomatis diberi *audio micro-crossfade `12ms`* sehingga tidak ada bunyi *pop/click*.

#### Journey 2: Mixing Audio Kelas Premiere Pro dalam 60 Detik (atau Fine-Tune Manual)
1. User menandai track: `A1 = Dialogue`, `A2 = Music`, `A3 = SFX`.
2. Di **Express Mode**, user memilih preset **Podcast Warmth** + toggle **Auto-Duck Music (-12 dB)** + target **YouTube/Reels (-14 LUFS)**.
3. User berpindah ke **Pro Audio Rack** untuk fine-tuning:
   - Melihat spektrum FFT real-time di **5-Band Parametric EQ** → aktifkan HPF `80 Hz`, turunkan `250 Hz (-2.5 dB)` untuk menghilangkan suara *boxy*, naikkan `3.5 kHz (+2 dB)` agar vokal tegas.
   - Mengatur **Compressor** (`-18 dB`, `3:1`, attack `10ms`, release `80ms`) + **De-Esser** (`6.5 kHz`) + **RNNoise** untuk mematikan dengung kipas laptop.
   - Menarik ujung audio clip secara terpisah (**L-Cut / J-Cut**) agar suara pembicara masuk `0.4s` sebelum pergantian visual B-Roll.
4. Meter Master Bus menunjukkan **Integrated Loudness `-14.0 LUFS`**, **True Peak `-1.0 dBTP`**, `0` clipping.

#### Journey 3: Sentuhan Kreatif Ala CapCut & Hardware Export
1. User klik **Auto Captions** → transkrip kata-per-kata langsung menjadi caption dinamis (*Pop / Karaoke Box / Bounce*), dengan font lokal laptop dan panduan *Social Safe Zone 9:16*.
2. User menambahkan B-Roll (dengan preset *Animated B-Roll: Ken Burns / Pop Reveal*), transisi antar scene (*Whip Blur / Push*), *Speed Ramp* di transisi, dan *Adjustment Layer* berisi LUT `.cube` + subtle film grain.
3. User klik **Export MP4** (`1080p 30/60fps` atau `720p`) → Engine otomatis menggunakan **Intel Quick Sync / NVENC / AMF / VideoToolbox** → selesai 1.5x–3x lebih cepat dari realtime → verifikasi otomatis container, durasi, A/V sync, dan loudness.

---

## 5. Hardware Baseline & Hard Performance Budgets

Semua keputusan desain UI, media pipeline, dan AI wajib memenuhi anggaran terukur berdasarkan mesin referensi terverifikasi:

- **Reference Low-Spec Machine:** `Intel Core i5-7300U (2C/4T @ 2.60GHz)`, `Intel HD Graphics 620 (QSV + D3D11VA)`, `15.88 GB RAM` (minimum floor `8 GB RAM`), `Windows 10 Pro`, SSD `128 GB` dengan **free space `< 8 GB`**.

| Metrik Performa | Target Minimum (Floor 8 GB / 2C) | Target Ideal (Baseline i5-7300U) | Cara Verifikasi |
|---|---|---|---|
| **Ukuran Installer Desktop** | `<= 60 MB` | `<= 35 MB` | Build artifact NSIS/MSI/DMG |
| **Cold Launch to Interactive** | `<= 2.5 detik` | `<= 1.5 detik` | Stopwatch launch → project screen |
| **Idle Memory (RAM)** | `<= 200 MB` | `<= 140 MB` | Windows Task Manager / Process RSS |
| **Active Editing RAM (1080p, 15 mnt, 4 track)** | `<= 1.5 GB` | `<= 1.0 GB` | Stress test 15-min project |
| **Timeline Scrubbing FPS (Proxy On)** | `>= 30 fps` | `50–60 fps` | GPU frame-time telemetry |
| **Real-Time Audio DSP Latency** | `<= 30 ms` (0 xruns/dropouts) | `<= 15 ms` | Audio callback underrun counter |
| **Disk Cache Cap (Proxy + Waveforms)** | Strict hard limit user-configurable | Default **`1.0 GB` LRU** (auto-turun ke `350 MB` jika free disk `< 5 GB`) | Disk guard unit & E2E test |
| **Offline Auto Rough Cut (10 mnt audio)** | `<= 45 detik` | `<= 25 detik` (VAD + INT8 Whisper) | Benchmark on i5-7300U |
| **Export 1080p 30fps (durasi 3 mnt)** | `<= 3 menit` (`>= 1.0x` realtime) | `<= 90 detik` (`>= 2.0x` realtime via QSV) | Real MP4 export telemetry |
| **A/V Sync Drift (termasuk footage VFR HP)** | `<= 20 ms` | `<= 10 ms` | `ffprobe` & visual clap-sync test |

---

## 6. Functional Requirements (Detail Fitur & Acceptance Criteria)

### 6.1 Core NLE & CapCut-Parity Editing System

#### A. Multi-Track Timeline Engine
- **Track Architecture (Unlimited Virtual Tracks, Soft Cap Recommendation on Low-Spec):**
  - **V1 (Main Storyline):** Mendukung mode *Magnetic Timeline* (ala CapCut — hapus klip otomatis merapat tanpa gap) yang bisa di-toggle ke *Free Track Mode* (ala Premiere Pro).
  - **V2..Vn (Overlay / PIP / B-Roll / Adjustment Layers / Compound Clips):** Layer compositing deterministik berdasarkan urutan track (bawah ke atas).
  - **T1..Tn (Text, Subtitles, Stickers, Motion Graphics).**
  - **A1..An (Audio Tracks):** Terpisah penuh dari video (bisa *Link/Unlink*, *J-Cut*, *L-Cut*, track role tagging: Dialogue, Music, SFX, Ambience).
- **Operasi Klip Lengkap:**
  - Split at playhead (`B` / `Ctrl+B`), Split All Tracks, Trim Start/End, Ripple Delete (`Shift+Del`), Slip Tool (`Y`), Roll Edit (`N`), Duplicate, Freeze Frame, Reverse Clip, Replace Footage (mempertahankan efek, keyframe, dan durasi), Detach Audio, Group & Compound Clip (Nesting).
  - Timeline Snapping (ke playhead, tepi klip, marker, dan beat musik), Zoom In/Out halus (scroll + `Ctrl`, fit-to-screen `Shift+Z`), Timeline Markers (`M`) dengan label & warna.
  - **VFR Auto-Handling:** Mendeteksi footage Variable Frame Rate (rekaman iPhone/Android/OBS) saat import dan menormalisasi timestamp playback/export secara presisi agar tidak pernah terjadi A/V desync.

#### B. Universal Keyframe & Animation Engine
- Setiap parameter visual dan audio utama mendukung keyframe:
  - Transform: `Position X/Y`, `Scale X/Y (Uniform/Non-Uniform)`, `Rotation`, `Anchor Point`, `Opacity`.
  - Audio: `Clip Volume (dB)`, `Pan (L/R)`, parameter efek audio terpilih.
  - Visual FX & Color: `Effect Intensity`, `Blur Radius`, `Mask Position/Scale/Feather`.
- **Interpolation & Graph Editor:** `Linear`, `Ease In`, `Ease Out`, `Ease In-Out`, preset bounce/overshoot, serta **Cubic Bezier Speed/Value Graph** di Pro Mode.

#### C. Speed Control & Speed Ramp
- **Normal Speed:** `0.1x – 100x` dengan toggle **Keep Audio Pitch** (pitch-preserving time-stretch untuk dialog agar suara tidak jadi chipmunk/robot).
- **Curve Speed Ramp (ala CapCut + Premiere Time Remapping):** Preset kurva (*Montage*, *Hero*, *Bullet*, *Jump Cut*, *Flash In/Out*) + custom bezier control points, dengan pilihan frame interpolation (*Nearest*, *Frame Blending*, *Optical Flow Lightweight*).

#### D. CapCut-Class Visual Effects, Transitions, Color, Masks & Cutout
- **Transitions (Applied on Clip Boundaries):** Minimal 30+ transisi berbasis GPU shader: Cross Dissolve, Dip to Black/White, Slide, Push, Whip Pan (Directional Motion Blur), Zoom In/Out Blur, Glitch RGB, Flash Beat, Spin, Light Leak Burn, Luma Wipe. Durasi & easing dapat disesuaikan.
- **Video Effects & Adjustment Layers:** GPU shader real-time (WGSL): Blur (Gaussian, Motion, Radial, Tilt-Shift), Glow/Bloom, Film Grain, Halation, VHS/Retro, RGB Split/Glitch, Camera Shake, Vignette, Chromatic Aberration, Sharpen/Unsharp Mask, Distortion/Fisheye. Mendukung **Adjustment Layer** yang berlaku ke semua track di bawahnya.
- **Color Grading & LUTs:**
  - *Basic:* Exposure, Contrast, Highlights, Shadows, Whites, Blacks, Temperature, Tint, Saturation, Vibrance.
  - *Pro Color:* 8-Channel HSL, 3-Way Color Wheels (Lift / Gamma / Gain), Tone Curves (RGB + Luma), Import & Preview **3D LUT (`.cube`)** dengan slider intensitas.
  - *Scopes (Pro Mode):* Lightweight Waveform / RGB Parade / Histogram berbasis GPU.
- **Masks & Blend Modes:** Linear, Mirror, Circle, Rectangle, Rounded Rect, Star, Invert, Feather, Keyframeable Mask Transform. Blend modes: `Normal`, `Multiply`, `Screen`, `Overlay`, `Darken`, `Lighten`, `Soft Light`, `Hard Light`, `Add`.
- **Chroma Key & Subject Cutout:**
  - Chroma Key (Color Picker, Similarity, Smoothness, Spill Suppression) berbasis GPU shader (`< 1 ms/frame`).
  - Local AI Subject Cutout / Background Removal (berbasis ONNX ringan terkuantisasi, diproses on-demand dengan cache mask & peringatan performa transparan pada CPU 2-core).
- **On-Demand Creative Store (0-Bloat Policy):** Paket stiker, animasi teks, transisi ekstra, SFX, dan LUT tambahan diunduh per-item saat dipakai dan dikelola cache LRU.

#### E. Auto Captions & Dynamic Typography (CapCut-Class)
- **Word-by-Word Timestamp Engine:** Dihasilkan langsung dari pipeline transkripsi lokal (terintegrasi dengan Auto Rough Cut sehingga tidak memproses Whisper 2 kali!).
- **Bahasa:** Bahasa Indonesia, English, dan **Mixed ID-EN (Code-Switching)** dengan *Custom Glossary / Kamus Nama & Istilah* yang dapat diedit user.
- **Mode & Animasi:** Sentence, Word-Highlight, Word-Pop (`1–3` kata per beat), Karaoke Box, Bounce, Slide-Up, Glow Sweep, Typewriter.
- **Layout & Tipografi:** Auto-wrap anti-overflow, Social Safe-Area Presets (`9:16 Reels/TikTok/Shorts`, `16:9 YouTube`, `1:1`, `4:5`), **Local Laptop Font Picker** + import file font `.ttf/.otf/.woff2`, custom stroke/shadow/background box, dan ekspor/impor `.srt` / `.ass`.

#### F. Content Structure & Animated B-Roll
- Dukungan struktur konten terpadu langsung di canonical timeline (**Hook**, **Tagline**, **Introduction / Perkenalan**, **Main Content / Isi**, **CTA**) tanpa timeline tandingan.
- **Animated B-Roll:** Klip B-Roll (video/gambar) yang terikat pada segmen narasi atau section tertentu, dilengkapi preset animasi gerak GPU 1:1 (*Ken Burns In/Out*, *Pan Left/Right*, *Slide Up*, *Pop Reveal*, *Zoom Pulse*) dan kontrol audio B-Roll independen.

---

### 6.2 Flagship Pillar 1 — Auto Rough Cut Engine (Talking Head & Storytelling)

#### Tujuan Produk
Mengubah rekaman talking-head / storytelling mentah menjadi draf potong yang **padat, natural, mengalir secara cerita, dan bebas dead-air** dalam 1 klik, tanpa memotong kata penting atau merusak emosi pembicara.

#### Dua Lapisan Kecerdasan (Offline Core + Hybrid Optional)

| Fitur Auto Rough Cut | Mode 1: **Instant Tight Cut** (100% Offline, Gratis) | Mode 2: **Smart Storytelling Cut** (Hybrid — Video Lokal, Teks Transkrip Saja ke AI Opsional) |
|---|---|---|
| **Silence Removal + Breath Protection** | ✅ Adaptive Noise Floor + VAD + Pre/Post Padding (`50–250ms`) | ✅ Termasuk |
| **Filler Word & Hesitation Removal** | ✅ Kamus ID/EN kontekstual (*"eee"*, *"umm"*, *"anu"*, *"apa ya"*) dengan proteksi kata bermakna (*"yang"*, *"itu"*, *"jadi"*) | ✅ Analisis konteks semantik kalimat lebih tajam |
| **Retake / False-Start Detection** | ✅ Deteksi lokal kemiripan N-gram kalimat berurutan (auto-pilih *take* terakhir yang utuh) | ✅ **Best-Take Ranking** berbasis kelancaran, kejelasan pesan, dan energi vokal |
| **Storytelling Compression & Arc** | ⚠️ Opsional manual lewat Transcript Editor | ✅ Otomatis memangkas basa-basi/pengulangan ide & menyusun ritme **Hook → Konteks → Poin Inti → Bukti → CTA** |
| **Audio Micro-Crossfade Anti-Pop** | ✅ Otomatis `8–15ms` equal-power fade di tiap cut | ✅ Otomatis `8–15ms` equal-power fade di tiap cut |
| **J-Cut / L-Cut Otomatis di B-Roll** | ✅ Opsional (`0.2s–0.5s` audio lead-in) | ✅ Disarankan kontekstual di transisi antar-topik |

#### Pacing Profiles (1-Click Presets)
1. **Reels / TikTok Rapid:** Ambang jeda `0.25s`, padding ketat `60ms`, hapus semua filler & false start — ritme super padat untuk retensi 3 detik pertama.
2. **YouTube Crisp (Default):** Ambang jeda `0.45s`, padding napas natural `100ms`, hapus filler & retake — tegas tapi tetap manusiawi.
3. **Podcast / Storytelling Warm:** Ambang jeda `0.75s`, padding `160ms`, pertahankan jeda dramatis untuk penekanan emosi — cocok untuk dokumenter & storytelling mendalam.
4. **Custom Expert Sliders:** Kontrol penuh dB threshold, min silence duration, pre-pad, post-pad, sensitivitas retake, dan daftar kata filler yang diabaikan.

#### Text-Based Rough Cut UX (Non-Destructive)
- Panel **Script / Rough Cut** menampilkan seluruh transkrip dengan **warna status per kata/kalimat**:
  - Normal = Dipertahankan (`Keep`).
  - Coretan abu-abu = Potongan Jeda/Filler (`Auto-Cut Silence/Filler`).
  - Coretan kuning = Pengulangan/Take Lama (`Auto-Cut Retake`).
  - Coretan ungu = Pemadatan Cerita AI (`Story Trim` — disertai alasan singkat: *"Mengulang poin yang sudah dijelaskan di 01:12"*).
- Klik 1 kata/kalimat tercoret langsung **Restore** ke timeline; sorot teks lalu tekan `Delete` langsung memotong klip di timeline; drag paragraf langsung mengurutkan ulang segmen video di timeline.
- **Jump-Cut Visual Polish (Auto Punch-In):** Opsi 1-klik untuk memberi selang-seling zoom halus (`100%` ↔ `108%` pada fokus wajah) di setiap titik jump-cut agar potongan talking head tidak terasa melompat kasar!

---

### 6.3 Flagship Pillar 2 — Premiere Pro-Grade Audio Suite ("Pro Audio Rack")

#### Tujuan Produk
Menjadikan **Edit Ah!** satu-satunya editor ringan bergaya CapCut yang tidak perlu lagi "pindah ke Premiere Pro atau Audition" untuk membuat suara terdengar mahal, bersih, seimbang, dan siap tayang di YouTube/Reels/Podcast.

#### A. Arsitektur Mixing & Routing
- **Internal Processing:** `48 kHz / 32-bit Floating Point` di seluruh rantai sinyal (mencegah clipping internal antar efek sebelum limiter akhir).
- **Track & Bus Routing:**
  - Per-clip: Clip Gain (`-∞` s/d `+24 dB`), Polarity/Phase Invert, Channel Mapping (*Fill Left with Right* / *Fill Right with Left* / *Mono Sum* — penyelamat klasik untuk mic clip-on yang cuma terekam di channel kiri!).
  - Per-track: Volume Fader, Pan, Mute, Solo, Track Role (`Dialogue`, `Music`, `SFX`, `Ambience`), Reorderable Insert FX Rack (hingga 6 slot efek per track).
  - **Submix Buses:** `Dialogue Bus`, `Music Bus`, `SFX Bus` → mengalir ke **Master Bus**.
- **Broadcast Metering:** Peak Meter (dBFS), Peak Hold, True Peak (`dBTP`), RMS, dan **Real-Time LUFS Meter** (Momentary, Short-Term, Integrated) di Master Bus.

#### B. Core Real-Time Audio DSP Effects (Built-In, 0 Plugin Eksternal, 0 Biaya)
1. **5-Band Parametric Equalizer (dengan Live FFT Spectrum):**
   - Band 1: High-Pass Filter (HPF, 12/24 dB/oct, `20–300 Hz`) — buang rumble AC/meja.
   - Band 2–4: Bell / Peak Filters (`Freq`, `Gain ±18 dB`, `Q 0.3–10.0`) — bersihkan *mud* (`200–350 Hz`) & tambah kejelasan vokal (`2.5–4.5 kHz`).
   - Band 5: High-Shelf / Low-Pass (`2kHz–18kHz`) — tambahkan *air/crispness*.
   - Kurva interaktif drag-and-drop langsung di grafik spektrum (persis Premiere Pro Parametric Equalizer).
2. **Dynamics (Compressor + Expander/Gate + Limiter):**
   - **Compressor:** Threshold (`-40` to `0 dB`), Ratio (`1:1` to `20:1`), Attack (`0.5–100 ms`), Release (`20–1000 ms`), Soft/Hard Knee, Auto-Makeup Gain, dan **Gain Reduction (GR) Meter** real-time.
   - **Noise Gate / Expander:** Menekan suara latar di antara kalimat secara halus (expander mode agar tidak terasa terputus kasar).
   - **True-Peak Brickwall Limiter:** Ceiling default `-1.0 dBTP` di Master Bus — menjamin **0 sampel clipping** pada hasil MP4.
3. **De-Esser:**
   - Detektor sidechain band-pass (`4 kHz – 10 kHz`), Split-Band / Wideband mode, Threshold, Max Reduction, serta tombol **Listen Sibilance** (solo frekuensi "s/sy" agar mudah disetel persis seperti di Premiere/Audition).
4. **AI Voice Isolation & Noise Reduction (Low-CPU):**
   - **Real-time Lightweight Denoise (RNNoise / Spectral Subtractor)** untuk suara kipas laptop, AC, dan jalanan (`< 4%` CPU pada 1 core i5-7300U!).
   - **De-Reverb Lite:** Mengurangi gema ruangan kosong/kamar tidur.
5. **Smart Sidechain Auto-Ducking:**
   - Otomatis menurunkan `Music Bus` saat ada sinyal di `Dialogue Bus` dengan kontrol **Sensitivity**, **Duck Amount (`-3` s/d `-24 dB`)**, **Fade In/Out Speed (`100–800 ms`)**, dan pratinjau kurva volume langsung pada waveform track musik (bisa diedit manual setelah di-generate!).
6. **One-Click Broadcast Loudness Normalization (ITU-R BS.1770 / EBU R128):**
   - Preset target: **YouTube / TikTok / Reels (`-14 LUFS`, `-1.0 dBTP`)**, **Podcast Stereo (`-16 LUFS`, `-1.0 dBTP`)**, **Broadcast TV (`-23 LUFS`, `-1.0 dBTP`)**.

#### C. Precision Audio Editing di Timeline
- **J-Cut & L-Cut Native:** Tahan `Alt` (atau klik ikon unlink/slip) lalu tarik tepi audio klip melewati batas video tanpa menggeser potongan gambar.
- **Audio Crossfades:** Constant Power (default transisi dialog/musik), Constant Gain, Exponential Fade In/Out — bisa ditarik langsung di sudut atas klip audio.
- **Auto De-Click Splice:** Setiap pemotongan klip (manual atau Auto Rough Cut) otomatis menerapkan `10ms` micro-fade (bisa diatur/dimatikan) untuk menjamin transisi mulus tanpa *digital click*.
- **Audio Keyframing (Rubber-Band):** Klik `Ctrl+Click` di garis volume pada waveform klip untuk menambah keyframe gain & tarik ke atas/bawah dengan tooltip dB presisi.
- **Beat Detection:** Analisis onset/BPM otomatis pada track musik yang menempatkan penanda *beat markers* langsung di timeline untuk memudahkan *cut on the beat*.

#### D. Essential Sound Express Presets (Jembatan Pemula → Pro)
Setiap preset sebenarnya **mengisi parameter nyata pada Pro Audio Rack** (bukan kotak hitam!), sehingga pemula bisa 1-klik lalu belajar atau memodifikasi knob EQ/Compressor-nya di Pro Mode:
- *Clear Talking Head (Indoor)*
- *Podcast Warm & Deep*
- *Outdoor Mic Cleanup*
- *Voiceover Broadcast Crisp*
- *Cinematic Music Bed (Auto-Ducked)*

---

### 6.4 Dual-Workspace Adaptive UX ("Express" ↔ "Pro")

- **Express Workspace (Default Pemula / Cepat ala CapCut):**
  - Tata letak bersih 3 zona: Left Tool Drawer (Media, Auto Rough Cut, Captions, Audio Presets, FX, Transitions, B-Roll) + Center Preview Monitor + Bottom Simplified Magnetic Timeline.
  - Tanpa istilah DSP rumit — menampilkan tombol hasil nyata (*"Rapatkan Video"*, *"Bersihkan Suara"*, *"Ratain Volume -14 LUFS"*).
- **Pro Workspace (ala Premiere Pro):**
  - Panel modular yang dapat diubah ukuran / di-dock: Media Bin, Transcript & Rough Cut Editor, Program Monitor + Scopes, Properties + Keyframe Graph Editor, **Audio Track Mixer & Parametric EQ Dock**, dan Full Multi-Track Timeline dengan kontrol track M/S/Lock/J-L Cut.
  - **Satu Engine & Satu State:** Beralih antara Express ↔ Pro terjadi instan (`< 50 ms`) tanpa memuat ulang project atau kehilangan editan.
- **Shortcut NLE Standar (Customizable):** `Space` Play/Pause, `J/K/L` Shuttle Reverse/Stop/Forward (`2x/4x`), `I/O` Mark In/Out, `B` Blade/Split, `V` Select, `Q/W` Ripple Trim Start/End to Playhead (persis Premiere Pro — sangat disukai editor cepat!), `Ctrl+L` Link/Unlink A/V, `M` Add Marker, `Ctrl+Z / Ctrl+Shift+Z` Undo/Redo.

---

## 7. Desktop-First (V1) → Mobile-Ready (V2) Product Continuity

Agar transisi ke HP (Android & iOS) di V2 berjalan mulus:
1. **Portable Project Format (`.editah`):** Paket terstruktur berisi `project.json` (versioned schema), `transcript.json`, dan manifest media relatif. Project yang dimulai di HP bisa dibuka di Desktop (dan sebaliknya) dengan seluruh potongan, caption, keyframe, dan preset audio tetap utuh.
2. **Feature Parity Matrix Desktop V1 vs Mobile V2:**
   - **100% Sama (Shared Core):** Timeline graph, Auto Rough Cut (Offline VAD + Whisper + Hybrid AI), Audio DSP Rack (EQ, Compressor, De-Esser, Limiter, Auto-Ducking, LUFS), Shader FX/Transitions/LUTs, Per-Word Captions, Export MP4.
   - **Adaptasi UX Mobile V2:** Touch-first bottom toolbar (ala CapCut mobile), pinch-to-zoom timeline, thumb-friendly J/L-cut handles, Essential Sound presets di depan dengan drawer EQ/Compressor ringkas untuk layar vertikal.
3. **Hardware Abstraction:** Pipeline media & GPU didefinisikan lewat interface abstrak sehingga Windows (`D3D11VA/QSV`), macOS (`VideoToolbox/Metal`), Android (`MediaCodec/Vulkan`), dan iOS (`AVFoundation/Metal`) memakai *render graph* yang identik.

---

## 8. Privacy, Storage Hygiene & Business Model Alignment

- **Privacy Guarantee:** File video, audio, foto, dan font pengguna diproses 100% lokal di disk/RAM pengguna. Fitur **Smart Storytelling Cut (Hybrid)** hanya mengirim teks transkrip ber-timestamp (bukan media) setelah persetujuan eksplisit user.
- **Zero-Surprise Storage Hygiene:**
  - Monitor sisa disk real-time sebelum membuat proxy atau memulai export.
  - Jika sisa disk drive C `< 4 GB`, aplikasi otomatis memberi peringatan halus, menonaktifkan proxy berat, mengaktifkan mode *On-Demand Decode*, dan menawarkan tombol **1-Click Clear Cache** atau pindah folder cache ke drive lain (`D:\` / eksternal).
- **Monetization Direction (Anti-CapCut Paywall Frustration):**
  - **Free Core (Generous & Usable):** Full NLE editing, export `1080p` **tanpa watermark**, Offline Auto Rough Cut (silence/filler/retake), Pro Audio Rack dasar (EQ, Compressor, Limiter, LUFS), Auto Captions lokal, BYOK (Bring Your Own API Key) untuk Smart Storytelling AI.
  - **Edit Ah! Pro (One-Time License atau Langganan Terjangkau):** Managed Cloud AI Credits (tanpa ribet setup API key), Advanced AI Voice Isolator / De-Reverb, Premium Motion/Caption/SFX Packs, Cross-Device Project Sync (Desktop ↔ Mobile V2), 4K/60fps & ProRes/HEVC export.

---

## 9. Quality Assurance & Acceptance Criteria

### Matriks Pengujian Wajib (Rilis V1)

| Kategori | Skenario Kunci | Kriteria Lulus (Acceptance Criteria) |
|---|---|---|
| **Low-Spec Performance (i5-7300U)** | Edit project 15 menit 1080p + 3 track video + 3 track audio + EQ/Comp aktif | Cold launch `<= 1.8s`; Idle RAM `<= 160 MB`; Active RAM `<= 1.2 GB`; Timeline scrub `>= 45 fps` (proxy); 0 freeze/hang |
| **Disk Budget Safety** | Jalankan pada disk dengan sisa `< 7.6 GB` (skenario laptop referensi) | Installer `<= 45 MB`; Proxy cache tidak pernah melewati batas konfigurasi (`1 GB` default); auto-evict berjalan mulus |
| **VFR Phone Footage Sync** | Import rekaman iPhone/Android VFR 10 menit, jalankan Auto Rough Cut, export MP4 | A/V sync drift `<= 10 ms` di awal, tengah, dan akhir video hasil export |
| **Auto Rough Cut Accuracy** | Video talking head 10 menit (Bahasa Indonesia + istilah Inggris + 3x retake + jeda) | `>= 90%` jeda hening & filler terdeteksi; 0 potongan memutus suku kata aktif; 0 bunyi klik/pop pada titik cut; seluruh cut bisa di-restore 1 klik |
| **Pro Audio DSP Integrity** | Mixing Dialogue (EQ + Comp + De-Esser + Denoise) + Music (Auto-Duck) + SFX → target `-14 LUFS` | Hasil export berada di `-14.0 ± 0.5 LUFS`, True Peak `<= -1.0 dBTP`, `0` clipped samples, 0 audio xruns saat live playback |
| **J-Cut / L-Cut & Keyframes** | Tarik audio overlap `0.5s` lintas cut + animasi volume rubber-band + visual keyframe bezier | Preview dan MP4 export sinkron identik frame-accurate (`±1 frame`) |
| **CapCut Visual Parity** | Per-word animated captions + custom font lokal + transitions + LUT `.cube` + speed ramp + animated B-Roll | Seluruh efek tampil identik di Preview dan MP4 export; safe-area 9:16 tidak terpotong |
| **Crash Recovery** | Paksa tutup aplikasi (`kill process`) tepat setelah edit | Buka ulang → 100% state edit terakhir pulih otomatis dari write-ahead journal tanpa korupsi file project |

---

## 10. Phased Delivery Roadmap

| Milestone | Fokus Deliverable | Target Validasi Utama |
|---|---|---|
| **M0 — Engine Spike & Benchmark** | Proof-of-concept Tauri v2 + Rust core: hardware decode (`D3D11VA/QSV`) → `wgpu` viewport → `cpal` 48kHz audio playback di **Intel i5-7300U** | Terbukti `>= 50 fps` scrub, `< 150 MB` idle RAM, `< 20 ms` audio latency di laptop referensi |
| **M1 — Core NLE & Hardware Export** | Canonical `.editah` timeline, multi-track canvas UI, split/trim/ripple/`Q/W`, VFR sync, Smart Proxy + Disk Guard, HW MP4 export (`QSV/NVENC/AMF/MF`) | Bisa mengedit & mengekspor video multi-clip dengan A/V sync `<= 10 ms` dan `>= 1.5x` realtime export |
| **M2 — Pro Audio Suite (Premiere-Grade)** | 32-bit float audio graph, Multi-Track Mixer, Submix Bus, 5-Band Parametric EQ + FFT, Compressor, De-Esser, RNNoise, Auto-Ducking, LUFS `-14/-16`, J/L-Cut, Audio Keyframes | Export lulus uji `-14 ± 0.5 LUFS`, `0` clipped samples, preview === export audio |
| **M3 — Auto Rough Cut & Per-Word Captions** | Local VAD + `whisper.cpp` INT8 (ID/EN/Mixed), Offline Tight Cut (silence/filler/retake), Auto Micro-Crossfade & Jump-Cut Punch-In, Hybrid Storytelling AI (teks saja), Transcript Editor, CapCut-class Per-Word Captions + Local Fonts | Video mentah 10 menit jadi rough cut padat + caption akurat dalam `< 1 menit` |
| **M4 — CapCut Creative Suite & Dual Workspace** | Universal Keyframe Graph, Bezier Speed Ramp, 30+ GPU Transitions & FX, Adjustment Layers, Color Wheels + `.cube` LUT, Masks, Chroma Key, Animated B-Roll, Express ↔ Pro Workspace, On-Demand Asset Packs | Parity kreatif lengkap ala CapCut dengan ukuran installer tetap `< 45 MB` |
| **M5 — Hardening, QA & Beta Desktop Release** | Crash-safe journal, comprehensive automated regression + i5-7300U soak testing, installer Windows (NSIS/MSI) & macOS (DMG), auto-updater | Semua kriteria QA Section 9 lulus `100%` |
| **M6 — Mobile V2 (Android & iOS)** | Kompilasi `editah-core` Rust crate ke Android (`MediaCodec/Vulkan`) & iOS (`AVFoundation/Metal`) via UniFFI + UI Touch Native, sinkronisasi `.editah` | Project Desktop ↔ HP saling kompatibel penuh, berjalan mulus di HP mid-range RAM 4–6 GB |
