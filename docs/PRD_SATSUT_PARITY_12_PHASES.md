# EditAh! — Roadmap 5 Fase (Paritas 12 Fitur SatSut)

**Tanggal:** 2026-12-25  
**Target Repo:** `C:\Projects\edit-ah`  
**Prinsip Utama:** Mempertahankan keunggulan mesin produksi EditAh! (FFmpeg 9.1 lokal + QSV, Whisper offline, Pro Audio Rack, Auto Rough Cut, Kurva RGB + HSL 8-band, 58 transisi `xfade`, 120 motion B-Roll, auto-save), sekaligus menutup 12 gap fitur & kenyamanan UX yang ditemukan saat membandingkan dengan `satsut.ai.studio`.

---

## Peta 12 Fitur ke 5 Fase Eksekusi

| Fase | Kode Fitur | Fitur yang Dibangun | Cakupan Utama |
|---|---|---|---|
| **Fase A** | **#1, #7, #9** | **Direct Manipulation di Canvas**, **Shortcut & Aksi Timeline Lengkap** (`S`, `F` Freeze Frame, `C`, `Ctrl+C/V/D`, `Ctrl+S`, `Shift+W` Match End), **8 Framing Grids + Canvas Background global** (`Black` / `Blur` / `Color`) | `@editah/core`, `@editah/engine`, `ProgramMonitor.tsx`, `InspectorPanel.tsx`, `CanvasTimeline.tsx`, `App.tsx`, `useEditorStore.ts` |
| **Fase B** | **#8, #11, #12** | **Export `1440p` / `4K` / `MP3` / `WebM`**, **Import `.LRC` + `Clean [Chorus]` + `Script Sync` di tab `Teks`**, **6 Tema UI + Ringkasan Proyek (Project Summary)** di Inspector saat idle | `@editah/core`, `@editah/engine/exporter.ts`, `ExportModal.tsx`, `CaptionPanel.tsx`, `InspectorPanel.tsx`, `TopBar.tsx`, `theme.css` |
| **Fase C** | **#2, #3** | **Animasi Teks/Overlay In, Out & Loop** (18+ In/Out, 12 loop, gradient fill, shadow/outline) + **Stiker Animasi & Statis** (upload `PNG`/`WebP`/`GIF` + starter pack 24+ stiker vektor animasi lokal) | `@editah/core`, `@editah/engine/exporter.ts`, `CaptionPanel.tsx`, `ProgramMonitor.tsx`, `CanvasTimeline.tsx` |
| **Fase D** | **#4, #5** | **Audio Spectrum / Visualizer** (16+ preset reaktif audio + logo tengah opsional) + **Particle Overlays** (20+ preset salju, confetti, sparks, rain, bokeh, dll.) terhubung ke Canvas2D preview & baker FFmpeg | `@editah/core`, `@editah/engine/motion-broll-baker.ts`, `CreativeFxPanel.tsx`, `ProgramMonitor.tsx`, `CanvasTimeline.tsx` |
| **Fase E** | **#6, #10** | **Masking Custom Polygon** (`Draw / Edit Points` di player, feather, invert, FFmpeg `alphamerge`) + **12-Band Graphic Master EQ (16 preset cepat)** + **FX Beat-Reactive** (`Beat Glow`, `Beat Side Blur`, `Beat Shockwave`) | `@editah/core`, `@editah/engine/audio-filtergraph.ts`, `video-filtergraph.ts`, `ProAudioRack.tsx`, `CreativeFxPanel.tsx`, `ProgramMonitor.tsx` |

---

## Rincian Acceptance Criteria per Fase

### Fase A — UX "Sat-Set" & Shortcut NLE (#1, #7, #9)
- **#1 Direct Manipulation di Preview Canvas:**
  - Kotak seleksi interaktif muncul pada klip video/overlay yang aktif di `ProgramMonitor.tsx`.
  - Drag kotak untuk menggeser `transform.x` / `transform.y` (atau `overlay.x` / `overlay.y`).
  - Handle sudut untuk mengubah `transform.scale` (`0.25x..3.0x`) atau `overlay.widthPct` dengan mempertahankan proporsi.
  - Handle putar di atas kotak untuk `transform.rotationDeg` (`-180°..180°`), tahan `Shift` untuk snap kelipatan `15°`.
  - Tombol **9-Titik Quick Anchor** di `InspectorPanel.tsx` (`Gerak`) untuk menempatkan klip cepat di 9 titik layar.
- **#7 Shortcut & Aksi Timeline Lengkap:**
  - `S`: Split klip di playhead (di samping `Ctrl+B`).
  - `F`: **Freeze Frame** via FFmpeg lokal (`POST /api/media/freeze-frame`) yang menangkap 1 frame PNG pada timestamp asli klip, mendaftarkannya sebagai asset gambar baru, lalu menyisipkan klip still berdurasi default `2.0s` tepat di playhead.
  - `C`: Toggle cepat `fitMode` (`cover` <-> `contain` <-> `blur-bg`).
  - `Ctrl+C` / `Ctrl+V` / `Ctrl+D`: Copy, Paste di playhead, dan Duplicate klip terpilih (mempertahankan transform, audio, FX, dan keyframe).
  - `Ctrl+S`: Simpan proyek manual ke disk dengan toast konfirmasi.
  - `Shift+W`: **Match End** (trim akhir seluruh track di kanan playhead ke posisi playhead).
- **#9 Framing Grids (8 Mode) & Canvas Background Global:**
  - Pemilih 8 grid non-destruktif di `ProgramMonitor.tsx`: `off`, `thirds`, `golden-ratio`, `golden-spiral`, `center-cross`, `safe-margins`, `diagonals`, `square-grid` (Safe-Zone sosmed TikTok/Reels tetap tersedia).
  - Pengaturan **Latar Canvas** global di proyek (`black`, `blur`, `color` + color picker `canvasBgColor`) yang tampil konsisten di preview dan ekspor FFmpeg.

### Fase B — Export Ekstra, Subtitle `.LRC`/Script Sync & 6 Tema (#8, #11, #12)
- `ExportResolution` diperluas ke `"720p" | "1080p" | "1440p" | "4k"`, format output `mp4 | webm | mp3`.
- Tab `Teks` punya `Import .LRC`, tombol `Clean [ ]` (bersihkan `[Chorus]`/`(catatan)`), dan `Script Sync`.
- 6 Tema UI (`obsidian`, `daylight`, `indigo`, `emerald`, `crimson`, `espresso`) tersimpan di `localStorage` dengan kontras teks aman + panel `Ringkasan Proyek` saat tidak ada klip terpilih.

### Fase C — Animasi Teks/Overlay & Stiker Animasi (#2, #3)
- `GraphicOverlayItem` mendukung `inAnimation`, `outAnimation`, `loopAnimation`, `gradient`, `shadow`, dan `outlineWidth` (sinkron preview Canvas & FFmpeg export).
- Upload stiker `PNG`/`WebP`/`GIF` kustom + 24+ stiker vektor animasi bawaan (Subscribe, Like, Share, LIVE, NEW, Verified, Arrow, Circle, Sparkles, dll.).

### Fase D — Audio Spectrum & Particle Overlays (#4, #5)
- Layer `spectrum` (16+ preset FFT reaktif + logo tengah opsional) dan layer `particles` (20+ preset deterministik) terhubung ke Canvas2D preview dan baker FFmpeg (`motion-broll-baker.ts`).

### Fase E — Masking Custom Polygon & 12-Band Graphic EQ + Beat FX (#6, #10)
- Editor titik polygon interaktif di `ProgramMonitor.tsx` (`feather`, `invert`, undo/reset titik) dengan ekspor FFmpeg `alphamerge`.
- 12-Band Graphic Master EQ (`32Hz..20kHz`, Pre-Amp ±12 dB, 16 preset cepat) + FX Beat-Reactive (`Beat Glow`, `Beat Side Blur`, `Beat Shockwave`) memakai `detectAudioBeats` yang sudah ada.
