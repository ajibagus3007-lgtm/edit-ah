# Technical Architecture & Engineering Design — Edit Ah!

**Document Version:** 1.0  
**Product:** **Edit Ah!** (Desktop V1 → Mobile V2 Shared-Core Video Editor)  
**Reference Hardware Target:** Intel Core i5-7300U (2C/4T @ 2.60 GHz), Intel HD Graphics 620 (Quick Sync / D3D11VA), 8–16 GB RAM, Windows 10/11 (128 GB SSD, `< 8 GB` free disk floor)  
**Companion Document:** [PRD.md](file:///C:/Projects/edit-ah/docs/PRD.md)  
**Date:** 2026-12-23  

---

## 1. Architectural Approaches Considered & Trade-Off Analysis

Sebelum menentukan stack, tiga arsitektur riil dievaluasi langsung terhadap tiga syarat utama **Edit Ah!**:
1. Harus **sangat ringan & mulus di laptop 2-core / SSD sempit** (i5-7300U + HD 620 + sisa disk `< 8 GB`).
2. Harus mendukung **Premiere-grade Real-Time Audio DSP (`< 20ms`, 0 dropouts)** + **CapCut-grade GPU Visual FX**.
3. Harus **mudah dikembangkan ke HP (Android & iOS) di V2** tanpa menulis ulang core engine.

| Dimensi Evaluasi | **Opsi A (DIPILIH): Tauri v2 + Rust Core (`editah-core`) + Native HW Media (`FFmpeg/libav` + QSV/D3D11VA) + `wgpu` + Native Rust Audio DSP (`cpal`)** | Opsi B: Electron + React + WebCodecs / Canvas2D + Web Audio API | Opsi C: Pure C++ / Qt Desktop Monolith |
|---|---|---|---|
| **Ukuran Installer** | **`~25–40 MB`** (memakai WebView2 bawaan Windows 10/11 & WKWebView macOS) | `~220–350 MB` (bundling Chromium penuh + Node) | `~60–110 MB` |
| **Idle RAM** | **`~90–140 MB`** | `~450–800 MB` | `~70–120 MB` |
| **Scrubbing di i5-7300U (2C/4T)** | **50–60 fps** (Zero-copy D3D11VA decode → `wgpu` native child surface + QSV proxy) | Rentan stutter (GC pause JS + copy frame CPU↔GPU + single-threaded WebCodecs bottleneck) | 50–60 fps |
| **Premiere-Grade Audio DSP** | **Lock-free 32-bit float real-time thread** (`< 15ms`, 0 GC pauses, bit-exact preview === export) | AudioWorklet terbatas di sandboxing & transfer buffer; sulit parity bit-exact dengan muxer | Sangat kuat, tapi rawan memory bug C++ |
| **Kecepatan Iterasi UI ala CapCut** | **Sangat Cepat** (React/TypeScript + Tailwind + HTML5 Canvas Timeline 60fps) | Sangat Cepat | Lambat (QML/Qt Widget sulit dibuat modern & animatif cepat) |
| **Portabilitas ke HP (V2)** | **~75–80% Kode Core Dipakai Ulang** (`editah-core` Rust → Android/iOS via `UniFFI` / Flutter Rust Bridge) | Sangat Rendah (harus rewrite engine di HP karena WebView mobile tidak kuat) | Tinggi (C++ NDK/Obj-C++), tapi tooling lintas platform & UI jauh lebih berat |

### Keputusan Arsitektur (Opsi A — Dipilih)
- **Desktop Shell & UI:** **Tauri v2** + **React 19 + TypeScript (Strict)** + **Tailwind CSS** + **HTML5 2D Canvas Virtualized Timeline** (bukan ratusan/ribuan DOM node untuk klip & waveform).
- **Native Video Preview Surface:** **Embedded Native `wgpu` Child Window / DirectComposition Surface** yang diposisikan presisi di belakang area *Program Monitor* WebView (sehingga **0 byte frame video pernah dikirim via JSON/base64 IPC!**).
- **Shared Core Engine (`editah-core` in Rust):** Seluruh model project, timeline math, command history, Auto Rough Cut engine, 32-bit float Audio DSP graph, dan WGSL shader graph ditulis di **Rust**, bebas dari ketergantungan Desktop/Tauri sehingga bisa langsung dikompilasi ke **Android & iOS** pada V2.

### 1.1 Adaptasi Runtime Desktop Lokal (Low-Disk Windows Build)
Pada mesin referensi dengan sisa disk `< 10 GB` yang belum memasang Rust/MSVC Build Tools (instalasi toolchain membutuhkan `~6–8 GB` yang berisiko memenuhi drive `C:`), Milestone M0 dan M1 dieksekusi menggunakan **FFmpeg 9.1 Hardware Sidecar (`h264_qsv` / `h264_mf` / `d3d11va` / `ffprobe`) + Node HTTP Engine (`@editah/engine`) + Vite/React Virtualized Canvas UI (`@editah/desktop`) + Windows Edge `--app` Chromeless Launcher**. Seluruh model `.editah` (`240,000 ticks/sec`), kontrak timeline, dan algoritma DSP tetap identik dan siap dikompilasi ke Tauri/Rust pada CI atau perangkat berkapasitas besar serta di-port ke Mobile V2.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph UI["UI Layer — Tauri v2 WebView (React + TS + Canvas Timeline)"]
        ExpressPro["Express ↔ Pro Workspace Shell"]
        CanvasTL["Virtualized 60fps Canvas Timeline & Waveforms"]
        ScriptUI["Transcript & Auto Rough Cut Editor"]
        AudioMixerUI["Pro Audio Mixer, 5-Band EQ FFT & LUFS Meters"]
        InspectorUI["Keyframe Graph, Color Wheels, Captions & FX Inspector"]
    end

    subgraph Bridge["Zero-Copy Bridge"]
        IPC["Typed Tauri IPC Commands (JSON Control Only, < 5KB)"]
        EventBus["Lightweight Event Stream (Playhead 60Hz, Peak/LUFS 30Hz, FFT 30Hz)"]
        NativeSurface["DirectComposition / Metal Native Child Viewport (0 IPC Frame Copy)"]
    end

    subgraph Core["Shared Native Core — editah-core (Rust — Desktop V1 & Mobile V2)"]
        ProjectStore["Canonical Project Engine (.editah + Undo/Redo + WAL Auto-Save)"]
        TimelineEngine["Timeline Graph, VFR Normalizer, J/L-Cut & Keyframe Evaluator"]
        ProxyMgr["Smart Adaptive Proxy Manager + Strict Disk Quota Guard (LRU)"]
        RoughCut["Auto Rough Cut Engine (Silero VAD + whisper.cpp INT8 + Retake + Hybrid LLM)"]
        AudioGraph["Lock-Free 32-bit Float Audio DSP Graph (EQ, Comp, De-Esser, RNNoise, Duck, LUFS)"]
        RenderGraph["Unified wgpu Shader Compositor (WGSL: FX, Transitions, 3D LUT, Masks, Captions)"]
        Exporter["Hardware MP4 Muxer/Exporter (QSV / NVENC / AMF / VideoToolbox / x264)"]
    end

    subgraph OS["OS Hardware Layer"]
        HWDec["HW Decode/Encode: D3D11VA / Intel QSV / MediaFoundation / VideoToolbox"]
        GPU["GPU: DirectX 12 / Vulkan / Metal (Intel HD 620 Ready)"]
        AudioIO["Audio IO: WASAPI (Win) / CoreAudio (macOS)"]
        LocalFS["Local Disk (Media Read-Only + Bounded LRU Cache)"]
    end

    UI <--> IPC
    EventBus --> UI
    IPC <--> ProjectStore
    IPC <--> RoughCut
    ProjectStore --> TimelineEngine
    TimelineEngine --> RenderGraph
    TimelineEngine --> AudioGraph
    ProxyMgr --> HWDec
    HWDec --> RenderGraph
    RenderGraph --> NativeSurface
    RenderGraph --> Exporter
    AudioGraph --> AudioIO
    AudioGraph --> Exporter
    RenderGraph --> GPU
    Exporter --> HWDec
    ProxyMgr <--> LocalFS
```

---

## 3. Low-Spec ("Laptop Kentang") Performance Engineering Architecture

Semua subsistem dioptimasi khusus agar **Intel Core i5-7300U (2C/4T) + Intel HD Graphics 620 + SSD 128 GB (`7.6 GB` free)** berjalan licin tanpa *thermal throttling* atau kehabisan ruang penyimpanan.

### 3.1 Strict Thread Budgeting (2 Cores / 4 Logical Threads)
Untuk mencegah UI hang atau suara putus-putus saat laptop hanya punya 4 hardware thread:

| Thread Pool | Jumlah Thread | Prioritas OS | Tugas |
|---|---|---|---|
| **Audio Real-Time Thread** | `1` (dedicated) | `REALTIME / HIGH` (`MMCSS Pro Audio` di Windows) | Menjalankan `AudioGraph` 48kHz lock-free tanpa alokasi heap & tanpa mutex |
| **UI & Render Presenter** | `1` (main + compositor) | `ABOVE_NORMAL` | WebView2 UI, Canvas timeline, `wgpu` present loop (VSync / 60Hz) |
| **Decode & Media Worker Pool** | `2` (bounded, adaptive `max(1, cores - 1)`) | `NORMAL` | Hardware video decode (`D3D11VA`), thumbnail strip, waveform extraction |
| **Background AI / Proxy Worker** | `1` (strictly capped!) | `BELOW_NORMAL / IDLE` | Smart proxy transcode (`h264_qsv`), Silero VAD, `whisper.cpp` INT8 — **otomatis pause** saat user sedang live playback agar 0 frame drop! |

### 3.2 Zero-Copy Hardware Video Path (Intel HD 620 Ready)
- **Kenapa editor web/Electron berat di HD 620?** Mereka men-decode frame di CPU, menyalinnya ke RAM JavaScript, menggambar ulang di Canvas 2D, lalu mengunggah ulang ke GPU (3–4 kali memory copy per frame!).
- **Solusi Edit Ah!:**
  1. Hardware decoder (`D3D11VA` / `Intel QSV` via `libavcodec`) mengeluarkan permukaan tekstur `NV12` langsung di memori GPU (shared D3D11 texture).
  2. `wgpu` (backend DX12/Vulkan/Metal) mengimpor tekstur `NV12`, mengonversi `NV12 → RGBA` di GPU fragment shader, lalu menjalankan seluruh rantai **Transform, Mask, Chroma Key, Color Wheels, 3D LUT, Video FX, Transition, dan Glyph-Atlas Subtitles** dalam **1–2 GPU render pass**!
  3. Hasil render ditampilkan langsung ke `NativeSurface` (embedded child window) — **tidak pernah melewati WebView IPC**.
  4. **Resolution Scaling Otomatis di Monitor:** Preview mendukung toggle kualitas `Full / 1/2 / 1/4` (default `1/2` = `540p` pada mesin 2-core) sementara Export selalu memakai `100%` resolusi asli.

### 3.3 Smart Adaptive Proxy & Disk Quota Guard (Anti-SSD Penuh!)
Karena laptop referensi hanya punya **7.6 GB free di drive C**, kebijakan disk dibuat **super defensif**:
1. **Disk Space Preflight:** Sebelum membuat proxy atau mengekspor, `ProxyMgr` mengecek sisa disk target:
   - Free disk `>= 15 GB` → Default Proxy Cache Cap = **`2.0 GB`** (`540p` short-GOP `GOP=15` H.264 QSV, ~`3–5 MB/menit`!).
   - Free disk `5–15 GB` → Default Proxy Cache Cap = **`1.0 GB`** (`480p` short-GOP H.264 QSV, ~`2.5 MB/menit`).
   - Free disk `< 5 GB` → **Ultra-Diet Mode (`350 MB` cap)**: hanya membuat proxy `360p` untuk footage berat (`4K` / `HEVC` / `VFR ekstrem`); footage `1080p H.264` standar langsung di-decode on-demand lewat hardware D3D11VA tanpa proxy.
2. **LRU Auto-Eviction:** Setiap kali cache menyentuh 90% batas, file proxy dari project lama yang paling jarang dibuka otomatis dihapus; file sumber asli user **tidak pernah disentuh**.
3. **Custom Cache Location:** User bisa memindahkan folder cache ke drive lain (`D:\` atau SD/eksternal) lewat 1 klik di Settings.
4. **On-Demand Asset Streaming:** Installer hanya berisi core binary + 15 transisi esensial + 5 SFX dasar + 5 LUT dasar (`< 45 MB`). Stiker, font ekstra, pack transisi, dan model Whisper (`tiny 75MB` / `base 140MB`) diunduh **hanya saat user pertama kali memakainya** dan terhitung dalam manajemen penyimpanan yang transparan.

### 3.4 Automatic VFR (Variable Frame Rate) Normalization
Rekaman kamera HP (iPhone/Android) umumnya berformat VFR yang sering membuat Premiere Pro kehilangan sinkronisasi bibir-suara:
- Saat import media, demuxer membaca rasio PTS/DTS (`avg_frame_rate` vs `r_frame_rate` & distribusi frame delta).
- Jika terdeteksi VFR (`jitter > 2ms`), `TimelineEngine` membangun **PTS Index Map (in-memory B-tree `< 200 KB` per jam video)** sehingga seek, scrubbing, rough-cut splice, dan CFR export (`24/30/60 fps`) selalu mencari frame yang persis cocok dengan timestamp audio `48 kHz` — **0 drift bahkan pada video HP berdurasi 1 jam**.

### 3.5 Virtualized HTML5 Canvas Timeline (60fps UI)
- Di React/DOM biasa, timeline dengan 200 potongan *Auto Rough Cut* + 1.000 penanda kata + 4 waveform membuat browser WebView kewalahan saat zoom/scroll.
- **Edit Ah!** merender seluruh area track timeline, peak waveform mipmap (precomputed 3 level resolusi: `256 / 2048 / 16384` samples-per-peak), keyframe diamond, J/L-cut handles, dan playhead di atas **satu `<canvas>` 2D tervirtualisasi** yang hanya menggambar objek di dalam viewport horizontal saat ini (`O(visible_clips)`).

---

## 4. Core Subsystems Deep Dive

### 4.1 Canonical Project Data Model (`.editah` Schema v1.0)

Satu sumber kebenaran (*Single Source of Truth*) yang identik untuk Desktop V1 dan Mobile V2. Tidak ada timeline kedua untuk Auto Rough Cut, Captions, atau Content Structure — semuanya memanipulasi atau merujuk pada `TimelineClip` kanonik.

```typescript
export interface EditAhProject {
  schemaVersion: "1.0";
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  settings: {
    width: number;            // e.g. 1080
    height: number;           // e.g. 1920 (9:16) or 1080 (16:9)
    fps: 24 | 25 | 30 | 50 | 60;
    sampleRate: 48000;        // Fixed 48kHz internal DSP clock
    magneticMainTrack: boolean; // true = CapCut feel, false = Premiere free-track
    targetLoudnessLufs: -14 | -16 | -23;
    truePeakCeilingDbtp: -1.0;
  };
  assets: Record<string, MediaAsset>;
  tracks: Track[];
  buses: AudioBusConfig[];    // dialogue, music, sfx, master
  transcripts: Record<string, AssetTranscript>; // keyed by assetId
  markers: TimelineMarker[];
}

export interface MediaAsset {
  id: string;
  relativePath: string;       // Portable across Desktop/Mobile
  absolutePathHint?: string;  // Local OS path (never synced to cloud)
  kind: "video" | "audio" | "image" | "lut" | "font";
  durationTicks: number;      // Integer ticks @ 240,000 ticks/sec (exact for 24/25/30/50/60fps & 48kHz = 5 ticks/sample)
  isVfr: boolean;
  width?: number;
  height?: number;
  hasAudio: boolean;
  proxyKey?: string;
}

export interface Track {
  id: string;
  kind: "video" | "audio" | "caption" | "adjustment";
  role?: "main" | "broll" | "overlay" | "dialogue" | "music" | "sfx" | "ambience";
  name: string;
  order: number;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  volumeDb: number;           // -inf .. +12 dB
  pan: number;                // -1.0 .. +1.0
  busId?: "dialogue" | "music" | "sfx" | "master";
  audioRack: AudioEffectNode[]; // Track-level Premiere Pro insert rack
  clips: TimelineClip[];
}

export interface TimelineClip {
  id: string;
  assetId?: string;
  linkGroupId?: string;       // Links V + A clips; unlink/J-L cut modifies independent start/in/out!
  timelineStartTicks: number; // Exact integer tick position
  durationTicks: number;
  sourceInTicks: number;
  sourceOutTicks: number;
  speed: SpeedConfig;         // Constant or Bezier curve + preservePitch: boolean
  contentSection?: "hook" | "tagline" | "introduction" | "main" | "cta";
  brollAnimation?: {
    preset: "none" | "ken-burns-in" | "ken-burns-out" | "pan-left" | "pan-right" | "slide-up" | "pop-reveal" | "zoom-pulse";
    intensity: number;
  };
  transform: TransformState;
  keyframes: KeyframeTrack[];
  videoEffects: VideoEffectNode[];
  colorGrade?: ColorGradeConfig;
  mask?: MaskConfig;
  transitionIn?: TransitionConfig;
  transitionOut?: TransitionConfig;
  audio?: {
    clipGainDb: number;
    channelMode: "stereo" | "mono-sum" | "fill-left" | "fill-right";
    fadeInMs: number;
    fadeOutMs: number;
    fadeCurve: "constant-power" | "linear" | "exponential";
    autoDeClickMs: number;    // Default 10ms on rough-cut boundaries
    clipRack: AudioEffectNode[];
  };
  roughCutMeta?: {
    origin: "manual" | "auto-silence" | "auto-filler" | "auto-retake" | "ai-story";
    rationale?: string;
  };
}
```

> **Detail Engineering Kritis — Integer Timebase (`240,000 ticks/detik`):**  
> `240,000` habis dibagi bulat oleh semua frame rate standar (`24` = 10.000, `25` = 9.600, `30` = 8.000, `50` = 4.800, `60` = 4.000, `120` = 2.000 ticks/frame) **DAN** clock audio `48,000 Hz` (tepat `5 ticks/sample`). Dengan integer ticks `240,000/s`, tidak pernah ada rounding drift `0.3333333` antara frame video dan sampel audio selama berjam-jam!

- **Undo/Redo & Crash Safety:** Setiap aksi editing adalah *reversible Command* (`SplitClipCmd`, `MoveClipCmd`, `ApplyRoughCutEdlCmd`, `UpdateAudioRackCmd`) yang ditulis secara *append-only* ke Write-Ahead Log (`project.wal.jsonl`) setiap 3 detik / setiap mutasi besar, lalu dikompak ke `project.json` secara atomik (`write temp → fsync → rename`).

---

### 4.2 Auto Rough Cut Pipeline Architecture

```mermaid
flowchart LR
    Src["Raw Video / Audio (Local)"] --> PCM["1. Streaming 16kHz Mono PCM Extractor (Zero RAM Bloat)"]
    PCM --> VAD["2. Adaptive Noise Floor + Silero VAD (Silence & Breath Detection)"]
    PCM --> ASR["3. Local whisper.cpp (Q5/INT8 tiny/base, Word-Level Timestamps ID/EN)"]
    VAD --> Det["4. Offline Deterministic Rough-Cut Analyzer\n(Silence + Contextual ID/EN Fillers + Fuzzy Retake Detector)"]
    ASR --> Det
    Det --> EDL1["Offline Tight-Cut EDL (Instant, 0 Biaya)"]
    Det -.->|"Optional: Transcript JSON Only (<25KB, 0 Media)"| LLM["5. Hybrid Smart Storytelling AI (BYOK / Pro Server)\n(Best-Take Rank + Story Arc Hook→Isi→CTA)"]
    LLM --> Val["Strict Timestamp & Schema Validator"]
    Val --> EDL2["Storytelling Rough-Cut EDL"]
    EDL1 --> Apply["Non-Destructive Timeline Applier\n(+10ms Equal-Power De-Click + Optional Jump-Cut Punch-In)"]
    EDL2 --> Apply
```

**Keamanan & Kualitas Pemotongan:**
1. **Breath & Consonant Protection:** Titik potong selalu digeser mundur/maju berdasarkan *energy envelope* (`RMS 5ms window`) dan *zero-crossing* sehingga tidak pernah memotong konsonan akhir (*"k/t/s"*) atau ujung napas pembicara.
2. **Indonesian + English Code-Switching Guard:** Daftar filler membedakan *pure hesitation* (`"eee"`, `"emm"`, `"hmm"`, `"anu"`, `"apa ya"`) dari kata hubung sah (`"yang"`, `"jadi"`, `"terus"`, `"itu"`) yang hanya disarankan potong jika terisolasi jeda panjang atau berulang berurutan (`"jadi jadi jadi..."`).
3. **Retake / False-Start Algorithm (Offline):** Sliding window membandingkan kemiripan token (normalized Levenshtein / Jaccard bigram) antara kalimat $S_i$ dan $S_{i+1}$. Jika $S_i$ adalah awal yang terpotong dari $S_{i+1}$ (mis. *"Hari ini kita mau... [pause] Hari ini kita mau bahas cara..."*), $S_i$ otomatis ditandai `auto-retake` dan *take* terakhir yang utuh dipertahankan!
4. **Hybrid Storytelling AI (Optional):** Hanya mengirim array `{ id, startMs, endMs, text, energyScore }` (tanpa audio/video!), memvalidasi setiap `keep/cut/reorder` ID secara deterministik sebelum diterapkan, sehingga AI tidak pernah bisa merusak format timeline.

---

### 4.3 Premiere-Grade Real-Time Audio DSP Graph (`editah-audio`)

Agar kualitas suara setara Premiere Pro **dan** berjalan `0 dropouts` di CPU 2-core:

```mermaid
flowchart LR
    C1["Dialogue Clip\n(J/L-Cut + De-Click + Clip Gain + Channel Map)"] --> CFX["Clip FX Rack"]
    CFX --> TFX["Track FX Rack (Reorderable)\n1. 5-Band Parametric EQ (Biquad + FFT)\n2. RNNoise / Spectral Denoise\n3. De-Esser (4–10kHz Sidechain)\n4. Compressor (Soft Knee + GR Meter)"]
    TFX --> DBus["Dialogue Bus"]
    M1["Music Clip + Rubber-Band Keyframes"] --> MBus["Music Bus\n(Sidechain Auto-Ducker ← Dialogue Bus)"]
    DBus -.->|"Sidechain Envelope"| MBus
    S1["SFX Clips"] --> SBus["SFX Bus"]
    DBus --> Master["Master Bus\n1. Loudness Gain Offset (ITU-R BS.1770)\n2. True-Peak Brickwall Limiter (-1.0 dBTP)\n3. Peak / RMS / LUFS-I & S Meter"]
    MBus --> Master
    SBus --> Master
    Master --> Out1["Live Output (WASAPI / CoreAudio via cpal)"]
    Master --> Out2["Offline Export (Exact Same DSP Graph → AAC 192–320kbps)"]
```

**Detail Implementasi Lock-Free Real-Time DSP:**
- **Zero Allocation in Audio Callback:** Semua buffer kerja (`512` atau `1024` frames × `2` channels × `f32`), delay line limiter (`1.5ms` lookahead untuk True Peak 4x oversampling), koefisien filter *Direct Form II Transposed Biquad*, dan state RNNoise dialokasikan sebelumnya saat graph disiapkan.
- **Smooth Parameter Interpolation:** Perubahan fader volume, pan, atau EQ gain dari UI dikirim via *lock-free SPSC ring buffer* dan di-ramp halus selama `10ms` (one-pole smoother) agar menggeser slider saat playback tidak pernah menimbulkan *zipper noise*.
- **Bit-Exact Preview ↔ Export Parity:** Saat export MP4, `Exporter` memanggil metode `AudioGraph::render_block(frame_range)` yang **persis sama** secara offline secepat CPU mampu (biasanya `> 50x` realtime!), lalu menjalankan 2-pass loudness measurement (atau 1-pass menggunakan cached LUFS analysis) untuk menjamin target `-14.0 LUFS` / `-16.0 LUFS` dengan `0` clipping.
- **Live FFT Spectrum & Meters ke UI:** Audio thread menulis ringkas data meter (`peakL, peakR, lufsS, lufsI, grDb, 64-bin FFT magnitudes`) ke struktur `Atomic` / triple-buffer non-blocking yang dibaca UI pada `30 Hz` — nol beban ke audio thread!

---

### 4.4 Unified GPU Rendering & Hardware Export Pipeline (`editah-render`)

- **Satu Shader Graph (`wgpu` WGSL):** Semua node visual (Transform, Crop, Blend Mode, 8-Channel HSL, Lift/Gamma/Gain, 3D LUT texture sampling, Gaussian/Directional Blur, Glitch, Film Grain, Masking, Chroma Key, Animated B-Roll transform, dan Text/Caption SDF/Bitmap atlas) dijalankan oleh `RenderGraph` yang sama untuk:
  - **Live Preview:** Output langsung ke `NativeSurface` (pada resolusi preview adaptif `540p`/`720p`/`1080p`).
  - **Final Export:** Output ke offscreen `wgpu::Texture` (resolusi penuh `1080p`/`4K`) → GPU `RGBA → NV12` compute shader → langsung disuapkan ke hardware encoder!
- **Hardware Encoder Priority Cascade (Windows / macOS):**
  1. Windows: `h264_qsv` (Intel Quick Sync — sangat cepat di Intel HD 620!) → `h264_nvenc` (NVIDIA) → `h264_amf` (AMD) → `h264_mf` (Windows Media Foundation universal) → `libx264` (`veryfast`) fallback.
  2. macOS: `h264_videotoolbox` / `hevc_videotoolbox` → `libx264` fallback.
- **Post-Export Verification Gate:** Setelah muxing MP4 (`faststart` / `moov` atom di depan), exporter otomatis memverifikasi: signature `ftyp`, durasi video vs audio (`Δ <= 20ms`), jumlah frame terenkode, True Peak (`<= -1.0 dBTP`), dan status readable container.

---

### 4.5 Mobile V2 Architecture Path (Android & iOS)

Karena seluruh otak aplikasi berada di workspace Rust murni (`editah-core`), ekspansi ke HP di **Milestone M6 (V2)** tidak memerlukan rewrite:

| Lapisan | Desktop V1 (Windows / macOS) | Mobile V2 (Android / iOS) | Persentase Reuse |
|---|---|---|---|
| **Timeline, Project `.editah`, Undo/Redo, VFR Index** | `editah-core` (Rust) | `editah-core` (Rust via `UniFFI`) | **100%** |
| **Auto Rough Cut (VAD, Filler, Retake, Hybrid AI)** | `editah-roughcut` (Rust + `whisper.cpp`) | `editah-roughcut` (Rust + CoreML/NNAPI `whisper.cpp`) | **95%** |
| **Pro Audio DSP Graph (EQ, Comp, De-Esser, Duck, LUFS)** | `editah-audio` (Rust) + `cpal` (WASAPI/CoreAudio) | `editah-audio` (Rust) + `Oboe` (Android) / `AVAudioEngine` (iOS) | **95%** |
| **GPU Compositor & Shaders (FX, LUT, Transitions, Captions)** | `editah-render` (`wgpu` WGSL → DX12/Metal) | `editah-render` (`wgpu` WGSL → Vulkan/Metal) | **90%** |
| **Hardware Video Codec Adapter** | `D3D11VA / QSV / VideoToolbox` | `Android MediaCodec` / `iOS AVFoundation` | Platform Adapter (~10%) |
| **User Interface Shell** | Tauri v2 + React/TS (Express ↔ Pro Desktop) | Flutter atau SwiftUI/Kotlin (Touch-First CapCut UX) | Native per form factor |

---

## 5. Proposed Repository & Workspace Layout

```text
edit-ah/
├── docs/
│   ├── PRD.md                      # Product Requirements Document v1.0
│   └── ARCHITECTURE.md             # Technical Architecture & Engineering Design
├── crates/                         # Shared Rust Core (Desktop V1 + Mobile V2)
│   ├── editah-core/                # Canonical schema (.editah), timeline graph, integer ticks, undo/redo, WAL
│   ├── editah-audio/               # Lock-free 32-bit float DSP graph (EQ, Comp, De-Esser, RNNoise, Duck, LUFS)
│   ├── editah-roughcut/            # Silero VAD, whisper.cpp wrapper, ID/EN filler & retake engine, hybrid AI validator
│   ├── editah-render/              # wgpu WGSL compositor, shaders (FX, LUT, transitions, masks, captions, B-roll anim)
│   ├── editah-media/               # FFmpeg/libav HW decode/encode (QSV/D3D11VA/NVENC/VT), VFR index, Smart Proxy + Disk Guard
│   └── editah-ffi/                 # UniFFI bindings for Mobile V2 (Android/iOS)
├── apps/
│   ├── desktop/                    # Tauri v2 Desktop App (Windows/macOS)
│   │   ├── src-tauri/              # Tauri commands, Native wgpu Child Viewport, OS tray/file dialogs, updater
│   │   └── src/                    # React + TypeScript UI (Express ↔ Pro, Canvas Timeline, Pro Audio Mixer, Script Editor)
│   └── mobile/                     # (V2 — M6) Native Android & iOS touch client consuming editah-ffi
└── tests/
    ├── benchmarks/                 # Automated i5-7300U performance, RAM, disk-cap, and export throughput harnesses
    └── fixtures/                   # Reference VFR phone clips, ID/EN talking-head samples, audio loudness test tones
```

---

## 6. Security, Privacy & Packaging Strategy

- **Zero Telemetry Media Leakage:** Tidak ada file video, audio, thumbnail, atau transkrip yang pernah meninggalkan perangkat tanpa klik eksplisit user (*opt-in* khusus mode Hybrid Storytelling AI, dengan pratinjau payload teks yang akan dikirim).
- **BYOK Secret Safety:** Jika user memasukkan API Key LLM sendiri (Gemini/OpenAI/Anthropic) untuk Hybrid Storytelling Cut, key disimpan di **OS Credential Store** (Windows Credential Manager / macOS Keychain) — tidak pernah ditulis plain-text ke file project `.editah`.
- **Lightweight Packaging & Updates:**
  - Windows: NSIS Installer (`~30–40 MB`), memanfaatkan Microsoft Edge WebView2 runtime yang sudah tertanam di Windows 10/11.
  - macOS: Universal DMG (`Apple Silicon + Intel`).
  - Signed incremental updates via Tauri Updater.

---

## 7. Key Engineering Risks & Mitigations

| Risiko Teknis | Dampak | Mitigasi Arsitektur |
|---|---|---|
| **Intel HD 620 Driver Quirks pada D3D11VA / QSV** | Crash decode/encode pada driver lawas (`30.0.101.x`) | Validasi capability saat startup (micro-probe 2-frame QSV test); fallback otomatis mulus ke `h264_mf` (Media Foundation) atau `x264 veryfast` + logging diagnostik jelas. |
| **Thermal Throttling di CPU 15W 2-Core (i5-7300U)** | Penurunan FPS saat proxy/Whisper berjalan bersamaan dengan playback | Background proxy & Whisper strictly capped di `1 thread` prioritas `IDLE` dan **auto-pause instan** begitu user menekan Play atau Scrubbing. |
| **Drive C Penuh (`< 8 GB` free) Saat Proxy / Export** | Crash OS atau export corrupt di 99% | `DiskQuotaGuard` memeriksa `free_space >= estimated_export_size * 1.5 + 500 MB` sebelum export; proxy cache auto-shrink & LRU-evict; tombol pindah cache ke drive eksternal/D:. |
| **Sinkronisasi Native `wgpu` Surface di dalam Tauri WebView** | Geser 1–2px saat resize window atau DPI scaling Windows (`125%/150%`) | Listener DPI/resize native Windows (`WM_SIZE` / `WM_DPICHANGED`) menyinkronkan rect viewport langsung di Rust main thread tanpa delay IPC asinkron. |
| **Akurasi Whisper Lokal pada Bahasa Indonesia Campur Inggris** | Salah tulis nama/istilah teknis di caption & rough cut | Default prompt bias ID-EN + *Editable Custom Glossary* + model `whisper-base-q5_1` (terkuantisasi, akurat & ringan ~60 MB) + koreksi kata inline yang langsung sinkron ke timeline. |
| **VFR Phone Footage A/V Drift** | Bibir dan suara tidak sinkron di menit ke-5+ | Pembuatan `PTS Index Map` saat import + `240,000 ticks/sec` integer timebase menjamin frame & audio sample alignment `<= 10 ms`. |
