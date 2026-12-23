# PRD EDIT AH! v2.1

## Product Requirements, ADR, Feature Specification, Platform Compatibility, Test & Acceptance Plan, dan LLM Workflow Guide

**Status:** Draft implementasi untuk validasi bertahap\
**Tanggal:** 23 Desember 2026\
**Pemilik produk:** Ajie\
**Platform awal:** Windows Desktop dan Android Native\
**Platform pendamping:** Web App untuk macOS dan iOS

> Prinsip utama: satu format proyek, satu shared editing core, beberapa
> platform media backend yang diuji. Dokumen ini adalah sumber
> persyaratan untuk perencanaan dan implementasi Antigravity. Angka
> performa adalah target pengujian, bukan klaim sebelum benchmark.

# 0. Aturan Penggunaan Dokumen

Label: - **LOCKED:** keputusan produk yang menjadi dasar implementasi. -
**PROPOSED:** rekomendasi teknis yang harus divalidasi melalui
prototype. - **OPEN:** belum boleh diasumsikan final. - **GATE:** syarat
kelulusan sebelum tahap berikutnya.

Aturan untuk Antigravity: 1. Baca bagian PRD dan ADR yang relevan
sebelum mengubah kode. 2. Jangan mengubah arsitektur, dependency utama,
project schema, lisensi, atau privacy model tanpa ADR dan persetujuan
pemilik. 3. Jangan menyebut fitur selesai hanya karena UI tampil. Fitur
harus terhubung ke engine dan lulus acceptance test. 4. Jangan menghapus
data/effect yang tidak didukung platform. Pertahankan dan tampilkan
placeholder. 5. Jangan mengklaim build/test berhasil jika command tidak
dijalankan. 6. Jika requirement ambigu dan berdampak besar, berhenti,
tulis asumsi, lalu minta keputusan. 7. Satu task harus memiliki scope,
acceptance criteria, test, dan laporan hasil.

# 1. Ringkasan Produk

## 1.1 Visi dan positioning

Edit Ah! adalah video editor untuk kreator yang ingin mengubah footage
mentah menjadi video siap publikasi dengan cepat, tanpa kehilangan
kontrol editing profesional yang memadai.

**Positioning:** Edit Ah! adalah video editor untuk kreator yang ingin
bekerja cepat tanpa kehilangan kontrol editing profesional.

Produk bukan tiruan penuh Premiere Pro, CapCut, After Effects, atau
DaVinci Resolve. Produk mengambil workflow dan kemampuan bernilai
tinggi, lalu mengoptimalkannya untuk perangkat dengan sumber daya
terbatas.

## 1.2 Masalah pengguna

-   Memotong jeda, kesalahan bicara, dan bagian tidak diperlukan.
-   Membuat dan memperbaiki caption.
-   Menambahkan B-roll, title, musik, dan callout.
-   Membersihkan serta menyeimbangkan audio.
-   Menyiapkan berbagai rasio dan preset ekspor.
-   Menghadapi editor yang terlalu berat atau terlalu membatasi kontrol.

## 1.3 Workflow unggulan

1.  Buat project.
2.  Import footage.
3.  Probe metadata dan rekomendasikan proxy.
4.  Buat transkrip/caption lokal atau cloud setelah persetujuan.
5.  Koreksi teks dan hapus jeda/filler secara terkontrol.
6.  Tambahkan B-roll, title, musik, dan callout.
7.  Perbaiki audio dan warna dasar.
8.  Pilih rasio dan preset ekspor.
9.  Export dan validasi file.

**North Star Workflow:** satu video bicara 10 menit dapat disunting
lebih cepat daripada workflow manual pembanding, tanpa crash dan tanpa
kehilangan project.

## 1.4 Segmen pengguna

-   **Primer: Solo Creator dan Educator.** Video bicara, edukasi,
    tutorial, sosial, YouTube. Butuh transcript, caption, cut, B-roll,
    audio, title, export.
-   **Sekunder: Podcaster dan Content Repurposer.** Rekaman panjang
    menjadi klip pendek; butuh multi-track audio, transcript editing,
    caption, export vertikal.
-   **Sekunder: UMKM dan Brand Owner.** Konten produk/promosi; butuh
    Brand Kit, template, logo, variasi rasio.
-   **Tersier: Editor pemula/freelance.** Butuh timeline presisi,
    shortcut, keyframe, kontrol efek.

## 1.5 Di luar cakupan awal

Film finishing sinema, HDR mastering, 3D/raytracing, simulasi partikel
berat, rotoscoping AI real-time, multicam profesional, kolaborasi
real-time, optical flow/denoise berat saat preview pada hardware lama,
unduh konten pihak ketiga tanpa izin, native macOS/iOS.

# 2. Keputusan Produk dan Platform

  -----------------------------------------------------------------------
  Platform                Status                  Peran
  ----------------------- ----------------------- -----------------------
  Windows Desktop         LOCKED, prioritas 1     Editor utama, kemampuan
                                                  paling lengkap

  Android Native          LOCKED, prioritas 2     Editor mobile,
                                                  touch-first

  Web App                 LOCKED, prioritas 3     Companion untuk
                                                  macOS/iOS, bukan parity
                                                  desktop

  macOS/iOS Native        Di luar tahap awal      Akses melalui Web App
  -----------------------------------------------------------------------

Prinsip: - Project schema dan command model shared. - Media
decode/encode, file access, GPU capability, background jobs menggunakan
adapter per platform. - UI boleh berbagi komponen, tetapi layout desktop
dan mobile berbeda. - Unsupported effects harus dipertahankan sebagai
placeholder. - Web tidak menjanjikan kemampuan native yang tidak
tersedia. - Editing inti lokal tidak bergantung internet. - Cloud sync
dan AI adalah layanan opsional.

**Android awal:** import, proxy, trim, split, ripple delete, track
sederhana, caption, title, basic transform/keyframe, gain/fade, basic
color, export 720p/1080p sesuai kemampuan. Graph editor lanjutan,
masking kompleks, multicam, efek berat bukan target awal.

**Web awal:** buka/review project, edit caption/title, basic trim jika
API mendukung, proxy preview, project metadata. Tidak menjanjikan
advanced color/audio, full compositing, 4K export, atau background
render panjang.

# 3. Product Requirements dan Success Metrics

Semua angka merupakan target validasi, bukan klaim sebelum pengujian.

  -----------------------------------------------------------------------
  Pilar                   Metrik                  Target awal
  ----------------------- ----------------------- -----------------------
  Cepat                   Workflow video bicara   50% lebih cepat dari
                          10 menit                baseline manual
                                                  terdefinisi

  Preview                 Proxy 1080p, satu       30 fps stabil pada
                          video + title + basic   perangkat recommended
                          color                   

  Preview minimum         Perangkat minimum       24--30 fps sesuai
                                                  konfigurasi

  Caption                 WER Indonesia, audio    ≤10% pada held-out
                          bersih                  dataset

  Timestamp               Median error timestamp  ≤100 ms pada dataset
                          kata                    bersih

  Sync                    Drift ekspor 10 menit   Target ≤1 frame dan
                                                  diukur juga dalam
                                                  ms/sample

  Reliability             Crash-free sessions     ≥99,5% pada release
                                                  candidate

  Usability               Pengguna baru           4 dari 5 penguji tanpa
                          menyelesaikan ekspor    bantuan

  Onboarding              Waktu sampai ekspor     \<10 menit pada project
                          pertama                 contoh

  Export                  1080p recommended       Target ≤1,5x durasi
                          device                  untuk preset/efek yang
                                                  ditentukan
  -----------------------------------------------------------------------

Baseline perbandingan wajib menggunakan task, footage, perangkat,
instruksi, dan penguji yang sama. Catat waktu aktif, error hasil, versi
aplikasi, dan konfigurasi.

# 4. Architecture Decision Records (ADR)

ADR adalah catatan keputusan. Perubahan harus membuat ADR baru, bukan
menghapus sejarah.

## ADR-001: Urutan Platform

**Status: LOCKED.** Windows Desktop → Android Native → Web App
companion. Native macOS/iOS tidak dibangun pada tahap awal.

Alasan: menghindari empat aplikasi native sekaligus. Konsekuensi: UI dan
kemampuan platform berbeda; parity tidak dijanjikan. Validasi: Windows
vertical slice dan Android media proof-of-concept.

## ADR-002: Shared Editing Core dan Platform Media Backend

**Status: PROPOSED, Gate 0.** Shared core mengelola project model,
timeline semantics, commands/undo, keyframe evaluation, effect
definitions, captions, serialization. Rekomendasi shared core Rust,
dengan binding native dan WASM bila layak.

Backend: - Windows: FFmpeg dan/atau Media Foundation setelah
benchmark/lisensi. - Android: MediaCodec/native APIs; FFmpeg hanya jika
dibutuhkan dan lisensinya diaudit. - Web: WebCodecs jika tersedia,
browser fallback untuk use case terbatas.

Konsekuensi: output tidak harus byte-identical, tetapi semantics dan
tampilan harus lolos conformance test.

## ADR-003: Renderer

**Status: PROPOSED, wajib dibuktikan.** Shared effect graph dan render
semantics; jangan memaksakan satu backend grafis. Windows/Android: wgpu
atau native GPU backend setelah benchmark. Web: WebGL2 baseline, WebGPU
akselerasi opsional.

Validasi transform, opacity, title, blend, basic color, keyframe,
transition pada preview dan export.

## ADR-004: Project Format

**Status: PROPOSED.** `.editah` adalah project package berversi. SQLite
untuk project database, manifest JSON untuk metadata. Working database
dipisah dari packaged export.

Wajib: UUID stabil, schema/app version, asset references/fingerprints,
sequence/tracks/clips/effects/keyframes/captions, unknown field
preservation, migration, recovery journal, backup, atomic save.

## ADR-005: Media Processing

**Status: PROPOSED.** Pisahkan probe, decode, frame scheduling,
compositing, audio, encode, mux, export validation. Capability detection
wajib; hardware decode/encode tidak boleh diasumsikan tersedia.

## ADR-006: Audio Engine

**Status: PROPOSED.** Sample-based timeline, internal Float32, target 48
kHz. Windows WASAPI/backend tervalidasi; Android native audio, evaluasi
Oboe/AAudio; Web Audio API + AudioWorklet. Ukur latency/drift dalam
ms/sample.

## ADR-007: Color Management

**Status: PROPOSED.** v1 fokus SDR Rec.709. Working/output transforms,
transfer function, primaries, white point, range, metadata eksplisit.
HDR mastering di luar v1. HDR/LOG yang belum didukung harus diberi
warning.

## ADR-008: Cache

**Status: PROPOSED.** Cache bounded, regenerable, fingerprint-based,
kategori terpisah, LRU eviction. Penghapusan cache tidak boleh merusak
project/media asli.

## ADR-009: Export

**Status: PROPOSED.** Export queue state machine, temporary output,
validation, retry, encoder fallback. Completed hanya setelah file
ditutup dan divalidasi.

## ADR-010: AI dan Privacy

**Status: LOCKED untuk larangan API key pengguna; provider PROPOSED.**
AI lokal yang diunduh secara eksplisit atau managed AI service Edit Ah!.
Key provider hanya di server. Cloud upload memerlukan consent, tujuan
dan retensi jelas, kuota, delete workflow, tidak mengirim media ke
telemetry.

## ADR-011: Business Model

**Status: PROPOSED.** Freemium + Plus; Team ditunda. - Free: offline
editing, basic timeline/motion/color/audio, manual captions, local AI
bila perangkat sanggup, basic export, tanpa forced watermark. - Plus:
advanced tools, cloud caption quota, translation, cloud sync/storage
sesuai paket, premium templates/Brand Kit, batch productivity. - Team:
ditunda sampai ada kebutuhan tervalidasi.

## ADR-012: Web Companion

**Status: LOCKED.** Web untuk macOS/iOS adalah companion, bukan full
parity. Capability detection wajib dan unsupported data dipertahankan.

## ADR-013: LLM-Assisted Development

**Status: LOCKED sebagai workflow.** LLM adalah alat bantu, bukan
pemilik arsitektur. Perubahan besar memerlukan ADR, test, review, dan
persetujuan pemilik.

# 5. Arsitektur Sistem

## 5.1 Logical layers

1.  Presentation: React + TypeScript.
2.  Application: use cases, command dispatch, validation, job
    orchestration.
3.  Shared Editing Core: project model, timeline, command history,
    keyframe, effect graph semantics, caption, serialization.
4.  Media Abstraction: probe, decoder, encoder, audio I/O, proxy,
    thumbnail, waveform.
5.  Platform Adapters: Windows, Android, Web.
6.  Persistence: SQLite/project package, local files, cache.
7.  Optional Services: account, entitlement, managed AI, cloud sync.

## 5.2 Diagram

``` text
React UI
  -> Application / Command Layer
  -> Shared Editing Core (Rust)
       Project & Timeline
       Undo / Redo
       Keyframe Evaluation
       Effect Graph Semantics
       Caption Model
       Serialization / Migration
  -> Media Abstraction
       Probe / Decode / Frame Scheduler
       Compositor / Audio / Encode / Mux
       Proxy / Cache
  -> Platform Adapters
       Windows: Tauri + Rust + FFmpeg/Media Foundation
       Android: Tauri Android + Kotlin + MediaCodec
       Web: WASM + WebCodecs/WebGL2/OPFS
  -> Optional Services
       Auth / Entitlement / Managed AI / Cloud Sync
```

## 5.3 Threading dan Resource Rules

-   UI thread tidak melakukan decode, encode, transcription, waveform,
    tracking.
-   Media jobs berjalan di worker/task system.
-   Audio callback tidak melakukan blocking, network, disk I/O, atau
    allocation besar.
-   Job punya cancellation token, progress, state, error, retry policy.
-   Playback lebih prioritas daripada background jobs nonessential.
-   Resource scheduler membatasi concurrency berdasarkan CPU/RAM/GPU.

## 5.4 Device Intelligence

Deteksi OS, CPU architecture/core, RAM, GPU/API, hardware decode/encode,
codec/profile/bit depth, storage, WebView/browser capability. Hasil
menentukan Performance, Balanced, Compatibility Mode. Jangan
menyimpulkan dukungan hanya dari nama CPU/GPU.

## 5.5 Render Conformance

Preview/export memakai semantics yang sama: transform, keyframe, effect
order, alpha/blend, color transform, crop/scale, frame timestamp. Tidak
perlu byte-identical. Perbedaan backend harus didokumentasikan dan diuji
dengan toleransi.

# 6. Feature Specifications

Prioritas: P0 = MVP; P1 = setelah P0 stabil; P2 = lanjutan.

## 6.1 Project and Media

  -----------------------------------------------------------------------------------------
  ID                Fitur                               Prioritas         Acceptance
  ----------------- ----------------------------------- ----------------- -----------------
  PRJ-001           Create/open/save/duplicate/rename   P0                Project ID/schema
                    `.editah`                                             stabil;
                                                                          close-open utuh;
                                                                          transactional
                                                                          save

  PRJ-002           Media bin/import/probe/thumbnail    P0                Import tidak
                                                                          freeze UI;
                                                                          unsupported codec
                                                                          diberi alasan

  PRJ-003           Autosave/recovery journal           P0                Force close tidak
                                                                          merusak DB;
                                                                          recovery tersedia

  PRJ-004           Relink media                        P0                Ambiguous match
                                                                          dikonfirmasi;
                                                                          timeline tetap
                                                                          utuh

  PRJ-005           Proxy                               P0                Source tidak
                                                                          berubah; export
                                                                          default memakai
                                                                          original;
                                                                          cancellable

  PRJ-006           Cache manager                       P0                Bounded,
                                                                          regenerable,
                                                                          active cache
                                                                          protected

  PRJ-007           Collect project                     P1                Manifest seluruh
                                                                          media;
                                                                          pengecualian
                                                                          dilaporkan
  -----------------------------------------------------------------------------------------

## 6.2 Timeline

  ----------------------------------------------------------------------------------------------------
  ID                Fitur                       Prioritas         Acceptance
  ----------------- --------------------------- ----------------- ------------------------------------
  EDT-001           Multi-track                 P0                Add/select/move/split/trim/delete,
                    video/audio/title/caption                     snapping, undo

  EDT-002           Split/trim/ripple           P0                Commands tervalidasi dan undoable
                    delete/duplicate/marker                       

  EDT-003           Keyboard dan touch controls P0                Desktop shortcuts dan Android touch

  EDT-004           Magnetic/free track modes   P1                Mode tidak mengubah render secara
                                                                  tak sengaja

  EDT-005           Roll/slip/slide             P1                Source bounds dan duration benar

  EDT-006           Nesting/compound clip       P1                Nested data tetap dapat diedit

  EDT-007           Multicam                    P2                Di luar MVP
  ----------------------------------------------------------------------------------------------------

## 6.3 Motion

  -------------------------------------------------------------------------------------------------------
  ID                Fitur                                         Prioritas         Acceptance
  ----------------- --------------------------------------------- ----------------- ---------------------
  MOT-001           Position/scale/rotation/anchor/crop/opacity   P0                Preview/export
                                                                                    conformance

  MOT-002           Text dan shapes                               P0                Font fallback dan
                                                                                    safe-area warning

  MOT-003           Basic keyframes                               P0                Linear/Bezier dasar;
                                                                                    timestamp konsisten

  MOT-004           Graph editor                                  P1                Value/speed curve

  MOT-005           Parenting/null                                P1                Transform hierarchy

  MOT-006           Mask/track matte/blend                        P1                GPU capability dan
                                                                                    render budget

  MOT-007           Chroma/luma key                               P1                Quality levels

  MOT-008           Motion blur/tracking/stabilization            P2                Background/offline,
                                                                                    bukan real-time lama
  -------------------------------------------------------------------------------------------------------

## 6.4 Color

  --------------------------------------------------------------------------------
  ID                Fitur              Prioritas         Acceptance
  ----------------- ------------------ ----------------- -------------------------
  COL-001           Basic SDR          P0                Parameter tersimpan;
                    correction                           preview/export konsisten

  COL-002           RGB curves/color   P1                Test known footage
                    wheels                               

  COL-003           LUT `.cube`        P1                Import/validate/disable

  COL-004           LOG-to-Rec.709     P1                Daftar kamera terbatas
                    transform                            dan terdokumentasi

  COL-005           HSL                P2                Benchmark
                    qualifier/scopes                     

  COL-006           HDR mastering      Out of scope      Tidak dijanjikan v1
  --------------------------------------------------------------------------------

## 6.5 Audio

  ----------------------------------------------------------------------------------------
  ID                Fitur                           Prioritas         Acceptance
  ----------------- ------------------------------- ----------------- --------------------
  AUD-001           Multi-track, gain, pan, fade,   P0                Playback stabil;
                    mute, solo, waveform                              undoable

  AUD-002           Sample-based timeline, Float32, P0                Resampling dan
                    target 48 kHz                                     timing benar

  AUD-003           Audio clock/sync                P0                Drift diukur dalam
                                                                      ms/sample dan frame

  AUD-004           EQ/compressor/limiter           P1                DSP dan export
                                                                      conformance

  AUD-005           LUFS meter                      P1                Meter diuji dengan
                                                                      reference files

  AUD-006           Ducking/beat detection          P2                Hasil berupa
                                                                      editable automation

  AUD-007           Noise                           P2                Offline/background
                    reduction/isolation/de-reverb                     
  ----------------------------------------------------------------------------------------

## 6.6 Caption

  ------------------------------------------------------------------------------------
  ID                Fitur                          Prioritas         Acceptance
  ----------------- ------------------------------ ----------------- -----------------
  CAP-001           Manual subtitle, SRT           P0                Offline;
                    import/export                                    round-trip

  CAP-002           Local automatic transcription  P0 target         Device/model
                                                                     benchmark

  CAP-003           Word-level                     P0                Timestamp valid;
                    caption/style/highlight/safe                     manual correction
                    area                                             

  CAP-004           Transcript                     P1                Preview proposal;
                    editing/silence/filler removal                   undo

  CAP-005           Cloud                          P1                Consent, quota,
                    transcription/translation                        retention

  CAP-006           Auto reframe                   P2                Hasil editable
                                                                     keyframes
  ------------------------------------------------------------------------------------

WER = (Substitutions + Deletions + Insertions) / Reference Words. Buat
dataset Indonesia berisi berbagai speaker, aksen, clean/noisy audio,
code-switching, istilah teknis. Pisahkan development dan held-out
evaluation. Target WER ≤10% pada clean speech adalah target validasi,
bukan klaim. Target median timestamp error ≤100 ms dan laporkan P95.
Manual corrections harus dipertahankan saat transkripsi ulang.

## 6.7 Export

  ----------------------------------------------------------------------------------------------------------------------------------------
  ID                Fitur             Prioritas         Acceptance
  ----------------- ----------------- ----------------- ----------------------------------------------------------------------------------
  EXP-001           H.264 MP4         P0                Preset tervalidasi
                    720p/1080p                          

  EXP-002           Queue/state       P0                Queued/Preparing/Rendering/Encoding/Muxing/Validating/Completed/Failed/Cancelled
                    machine                             

  EXP-003           Hardware encoder  P0                Runtime detection dan fallback
                    detection                           

  EXP-004           Export validation P0                File playable, duration/resolution/fps/audio/timestamp valid

  EXP-005           Batch export      P1                Job isolation dan retry

  EXP-006           HEVC/ProRes/4K    P2                Lisensi dan benchmark terlebih dahulu
  ----------------------------------------------------------------------------------------------------------------------------------------

Export menggunakan temporary output. Status Completed hanya setelah file
ditutup dan divalidasi. Software fallback hanya boleh dipakai setelah
legal/technical review.

## 6.8 AI, Account, Sync

  ---------------------------------------------------------------------------------------------------
  ID                Fitur                Prioritas         Acceptance
  ----------------- -------------------- ----------------- ------------------------------------------
  AI-001            Local model manager  P0                Download/checksum/version/delete/storage
                                                           estimate

  AI-002            Consent sebelum      P0                Consent eksplisit dan tercatat
                    cloud upload                           

  AI-003            Managed AI gateway   P1                Provider keys server-side

  AI-004            Entitlement/quota    P1                Server-authoritative

  AI-005            Retention/deletion   P1                Delete workflow teruji

  ACC-001           Basic account        P1                Session lifecycle aman

  ACC-002           Free/Plus            P1                Offline core tetap berjalan
                    entitlement                            

  ACC-003           Subscription         P1                Status dan expiry jelas
                    management                             

  SYNC-001          Manual project sync  P1                Upload/download resumable

  SYNC-002          Conflict copy        P1                Tidak ada silent overwrite

  TEAM-001          Collaboration        P2/later          Bukan MVP
  ---------------------------------------------------------------------------------------------------

# 7. Model Bisnis

**Rekomendasi: Freemium + Plus. Team ditunda.**

Free: - Offline editing. - Basic multi-track. - Basic transform/title. -
Basic color/audio. - Manual caption/SRT. - Local AI bila perangkat
sanggup. - Basic export. - Tanpa forced watermark.

Plus: - Advanced motion/color/audio tools. - Kuota cloud
transcription/translation. - Cloud storage/sync sesuai paket. - Premium
templates/Brand Kit. - Batch/productivity features.

Cloud AI tidak boleh unlimited sebelum unit economics diketahui. Ukur
biaya per job: durasi audio, provider/model, input/output, storage,
bandwidth, retry, biaya sukses. Jangan membuat Team Plan sebelum ada
kebutuhan nyata.

# 8. Platform Compatibility Matrix

## 8.1 Target Device

Windows minimum target: Intel Core gen 6/comparable Ryzen, RAM 16 GB,
iGPU, SSD. Ini target best-effort; catat Windows version, model, driver,
codec yang benar-benar diuji.

Windows recommended: Intel gen 10+/Ryzen 5000+ class, RAM 16 GB+, SSD.

Android minimum target: Android 11+, 64-bit, RAM 6 GB target, storage
headroom. Recommended: Android 13+, RAM 8 GB+, mid-range SoC. Codec/GPU
dideteksi runtime.

Web: versi Safari/Chrome/Edge yang secara eksplisit didukung; WebGL2
baseline, WebCodecs optional, OPFS/IndexedDB quota diperiksa.

## 8.2 Compatibility Matrix

  ----------------------------------------------------------------------------
  Capability        Windows           Android           Web macOS/iOS
  ----------------- ----------------- ----------------- ----------------------
  App               Tauri desktop     Tauri Android +   Browser/PWA
                                      Kotlin            

  UI                React/TS          React/TS touch    React/TS

  Core              Rust              Rust              Rust/WASM bila layak

  Storage           SQLite + files    SQLite + app      OPFS/IndexedDB
                                      storage           

  Media             FFmpeg/Media      MediaCodec        WebCodecs/browser
                    Foundation                          

  Preview           GPU backend       GPU backend       WebGL2
                    tervalidasi       tervalidasi       

  Export            Local             Local             Capability-dependent

  Local AI          whisper.cpp       whisper.cpp       Tidak dijamin
                                      setelah benchmark 

  Project           Full              Full dalam batas  Supported subset;
                                      device            preserve unknown
                                                        fields

  Multi-track       Full MVP          Limited           Basic/gradual

  Advanced graph    P1                Tidak awal        Tidak awal

  Basic color       P0                Limited P0        Basic/gradual

  Multi-track audio P0                Basic             Basic

  Local             P0                Model/device      Tidak dijamin
  transcription                       dependent         

  1080p export      Target            Recommended       Capability-dependent
                                      devices           

  4K export         P2                Tidak awal        Tidak dijanjikan

  Background export Desktop jobs      OS-managed,       Tidak dijamin
                                      lifecycle         
                                      constrained       
  ----------------------------------------------------------------------------

Runtime rules: - Jangan menyimpulkan codec dari OS version saja. -
Jangan mengasumsikan hardware encode/decode. - Jangan mengasumsikan
WebGPU/WebCodecs. - Cek storage quota. - Beri alasan fallback. -
Unsupported effect tetap tersimpan. - Log capability tanpa konten media.

# 9. Performance, Resource, Cache

## 9.1 Adaptive Preview

-   Performance: kualitas/concurrency terbaik yang didukung.
-   Balanced: proxy-first dan bounded cache.
-   Compatibility: preview resolution lebih rendah, efek berat dikurangi
    atau diprerender.

Preview boleh turun kualitas; export mengikuti output settings.

## 9.2 Cache

Kategori: thumbnails, waveforms, proxies, decoded frames, effect cache,
render cache.

-   Usulan default budget 10 GB, dapat diubah.
-   LRU eviction untuk cache regenerable.
-   Active cache dilindungi.
-   Media asli tidak pernah dihapus.
-   Cache key: asset fingerprint + effect parameters + renderer
    version + resolution + frame time.
-   Disk-full ditangani dengan aman.
-   Proxy job cancellable.

## 9.3 Job Scheduler

Setiap job memiliki ID, type, priority, state, progress, resource
estimate, cancellation token, retry policy, error code, timestamps.
Playback lebih prioritas daripada background jobs nonessential.

# 10. Project Data and Interoperability

`.editah` package berisi `manifest.json`, `project.db`, dan optional
`assets/`. Working database dipisah dari packaged export.

Manifest minimum:

``` json
{
  "format": "editah",
  "schema_version": 1,
  "project_id": "uuid",
  "app_version": "0.1.0",
  "project_name": "Untitled Project",
  "created_at": "ISO-8601",
  "updated_at": "ISO-8601",
  "required_capabilities": [],
  "media_policy": "external-or-collected"
}
```

Entitas minimum: Project, Sequence, Asset, Track, Clip, Effect,
Keyframe, Caption, ExportJob.

Aturan: - UUID stabil dan foreign keys tervalidasi. - Migration
versioned. - Unknown fields/effects preserved. - Asset reference
mencakup URI, fingerprint, size, duration, codec, proxy. - Jangan simpan
secrets di project. - Project tidak boleh menjalankan script. - Archive
import dilindungi dari path traversal/decompression bomb.

Semua edit lewat command: AddClip, SplitClip, MoveClip, TrimClip,
DeleteRange, SetProperty, AddKeyframe, DeleteKeyframe, AddEffect,
RemoveEffect, RelinkAsset, UpdateCaption. Command harus deterministic,
validated, undoable, dan dites.

# 11. Security, Privacy, Licensing

-   Tauri least-privilege permissions.
-   Validasi path dan archive.
-   Tidak ada arbitrary project scripts.
-   Secure token storage.
-   Provider secrets hanya di backend.
-   Installer/update signing.
-   Dependency inventory dan SBOM.
-   Tidak ada media/secrets dalam logs.
-   TLS untuk network.
-   Account deletion/token revocation.
-   Cloud upload consent dan retention policy.
-   No default training use unless clearly disclosed and validly
    consented.
-   Audit FFmpeg build configuration; jangan anggap FFmpeg otomatis
    LGPL-only.
-   Audit codec patent/distribution implications dengan ahli.
-   Audit whisper.cpp/model/font/LUT/template/music/SFX licenses.

# 12. Error Handling and Observability

Error codes: - MEDIA: unsupported/corrupt media. - STORAGE: disk full. -
GPU: device lost. - PROJECT: corrupt database. - EXPORT: encoder
failure. - AI: model load failure. - NETWORK: upload interrupted. -
SYNC: version conflict. - AUTH: session expired. - PERMISSION: file
access denied.

Setiap error menjelaskan apa yang terjadi, dampak, keamanan data,
tindakan, retry safety, dan diagnostic code.

Telemetry opt-in dan minimal: app version, OS, capability class,
backend, job duration, error code, crash metadata. Jangan kirim media,
transcript, file names, paths, secrets, project text secara default.

# 13. Test and Acceptance Plan

## 13.1 Test Pyramid

1.  Unit: project model, commands, timeline math, keyframes,
    serialization.
2.  Integration: probe, decode, proxy, audio, render, export.
3.  Conformance: preview/export semantics dan project preservation
    lintas platform.
4.  Performance: memory, dropped frames, export speed, storage.
5.  Reliability: crash, disk-full, interrupted jobs, corrupt media.
6.  Usability: novice workflow dan mode switching.
7.  Security: archive, permissions, secrets/logging.

## 13.2 Gate 0: Feasibility Spike

**Tidak boleh polish UI sebelum Gate 0 lolos.**

Windows: - Import H.264 MP4. - Probe metadata. - Decode dan preview. -
Composite tiga layer/test layers. - Title dan transform. - Audio
playback. - Export 60 detik H.264. - Validate output.

Android: - Open media via picker. - Decode/preview. - Basic overlay. -
Export short MP4. - Lifecycle interruption/storage handling.

Acceptance: - Tidak ada unrecoverable crash pada repeated test. -
Timestamp audio/video valid. - Output dapat diputar di common players. -
Capability log tersimpan. - Unsupported paths fail clearly. -
Performance baseline dicatat.

## 13.3 Test Dataset

Versioned corpus: - H.264 720p/1080p 30 fps. - H.264 1080p 60 fps. -
HEVC 1080p jika didukung. - 4K source untuk proxy. - Variable frame rate
mobile footage. - Low/high bitrate. - Audio 44.1/48 kHz, mono/stereo. -
Clean/noisy speech. - Indonesian-English code switching. -
Corrupt/truncated media.

Setiap asset punya manifest codec, profile, bit depth, chroma, bitrate,
fps, dimensions, audio, expected behavior.

## 13.4 Unit Tests

Timeline conversion, frame rounding, clip source bounds, ripple
invariants, keyframe interpolation, effect validation, serialization
round-trip, migration, unknown field preservation, undo/redo
determinism, caption timestamp ordering, audio sample/time conversion.

## 13.5 Integration Tests

Import→probe→proxy→preview; save→close→reopen; split→trim→ripple→undo;
caption→correction→SRT; audio mix→export; effect graph→preview/export;
relink; cancel jobs; disk-full during proxy/export.

## 13.6 Performance Matrix

Test: - Oldest available Intel gen 6 class Windows device, RAM 16 GB. -
Recommended Windows device. - Minimum and recommended Android. -
Supported Safari on macOS/iOS. - Supported Chromium browser.

Measure startup, project open, import, proxy speed, playback fps,
dropped frames, RAM, CPU/GPU, storage growth, export time, Android
thermal throttling/battery.

Record device model, OS, driver, build, footage, project settings,
result. No performance claim without reproducible report.

## 13.7 Reliability

Force close during edit/proxy/export; low storage;
missing/unsupported/corrupt media; GPU loss; Android
background/resume/process kill; network loss; expired session; corrupt
DB; interrupted sync.

## 13.8 Caption Evaluation

Manual Indonesian reference corpus, held-out evaluation, report WER per
clean/noisy/code-switch subset, median/P95 timestamp error, CPU
inference time and memory. Preserve user corrections after rerun.

## 13.9 Usability Pilot

Five-person formative pilot: first launch, create project, import,
captions, split/trim, title/music, export. Observe completion time, help
requests, misclicks, confusion, data loss. Five users are not
statistically conclusive market validation.

## 13.10 Release Checklist

-   [ ] Gate 0 passed with evidence.
-   [ ] P0 acceptance passed.
-   [ ] Project save/recovery passed.
-   [ ] Export validation passed.
-   [ ] Audio sync passed.
-   [ ] Unsupported feature preservation passed.
-   [ ] Security/license review.
-   [ ] Compatibility matrix updated.
-   [ ] No unresolved critical/high defect.
-   [ ] Crash-free target met on RC cohort.
-   [ ] Limitations and known issues documented.

# 14. Roadmap

Gate 0: architecture validation, Windows media prototype, Android proof,
shared core, project serialization, renderer/export experiment.

Gate 1: media foundation, import, probe, media bin, proxy, thumbnail,
waveform, cache, device intelligence.

Gate 2: project schema, command system, save/recovery, multi-track,
split/trim/ripple, undo/redo.

Gate 3: creator MVP, text, basic transform/keyframe, caption/SRT, basic
audio/color, H.264 export.

Gate 4: Windows stabilization, benchmark, compatibility, regression,
signing, release candidate.

Gate 5: Android touch UI, MediaCodec, proxy, basic timeline, caption,
export lifecycle.

Gate 6: account, entitlement, Free/Plus, managed AI, consent, cloud
sync.

Gate 7: Web companion, WASM feasibility, WebGL2, project open, caption
editing, review, browser tests.

Gate 8: P1 motion/color/audio, batch export, advanced trim, additional
codecs after licensing/benchmark.

Roadmap uses exit criteria, not fixed dates.

# 15. LLM and Antigravity Usage Guideline

## 15.1 Prinsip

LLM mempercepat repository understanding, planning, implementation,
testing, debugging, docs, dan review. LLM bukan pemilik arsitektur.

LLM tidak boleh mengarang API, mengganti ADR diam-diam, mengubah banyak
modul tanpa test, mengklaim test pass tanpa menjalankan command,
menghapus data yang tidak dipahami, atau menganggap mock UI sebagai
fitur selesai.

## 15.2 Model Selection by Task

  ---------------------------------------------------------------------------
  Task                        Jenis model             Catatan
  --------------------------- ----------------------- -----------------------
  ADR, architecture, threat   Reasoning kelas tinggi  Trade-off lintas
  model                                               subsistem

  PRD                         Reasoning               Konsistensi requirement
  decomposition/acceptance    menengah/tinggi         

  Rust media                  Coding + reasoning kuat Risiko teknis tinggi
  engine/concurrency/unsafe                           
  review                                              

  React UI/boilerplate        Coding cepat/menengah   Tugas terstruktur

  Kotlin/Android lifecycle    Coding kuat +           Detail platform
                              dokumentasi resmi       

  FFmpeg/codec investigation  Reasoning/coding kuat + Jangan menebak API
                              docs                    

  Unit test/fixture           Coding cepat            Tugas bounded

  Log triage                  Model cepat + log       Input dipersempit
                              terkurasi               

  Screenshot/UI review        Multimodal              Evaluasi visual

  Refactor lintas modul       Reasoning/coding kuat   Risiko regression

  Docs/changelog              Model cepat             Risiko lebih rendah

  Private code/data           Local model/lingkungan  Kurangi pengiriman data
                              disetujui               eksternal
  ---------------------------------------------------------------------------

Gunakan kategori model, bukan mengunci merek/nama model yang cepat
berubah.

## 15.3 Model Tiers

-   **Tier A --- Deep Reasoning:** architecture, ADR, complex debugging,
    security, concurrency, migration.
-   **Tier B --- Strong Coding:** Rust, Kotlin, media pipeline,
    integration tests.
-   **Tier C --- Fast Coding:** UI boilerplate, small refactor, simple
    unit tests, docs.
-   **Tier D --- Local/Private:** ringkasan log non-sensitive dan draft
    lokal. Jangan gunakan model kecil untuk keputusan arsitektur kritis.

Untuk keputusan high-risk, minta asumsi, sumber dokumentasi, risiko, dan
test plan.

## 15.4 Token Budget Policy

Jangan kirim seluruh PRD dan repository di setiap prompt.

-   Simpan dokumen sebagai `docs/PRD_v2.1.md`.
-   Buat `AGENTS.md` ringkas dengan aturan global dan pointer.
-   Pisahkan ADR, feature specs, testing docs.
-   Setiap task hanya menerima bagian PRD/ADR/file/test yang relevan.
-   Agent mencari simbol/dependency relevan sebelum membaca banyak file.
-   Setelah task, buat handoff ringkas.

Alokasi konteks awal sebagai pedoman: - 10--15% task, constraints,
acceptance. - 20--30% file/API relevan. - 30--40% reasoning dan
implementasi. - 15--20% test output, review, handoff.

Jika konteks hampir penuh, handoff berisi Goal, Decisions, Files
changed, Commands run, Test results, Known issues, Next task. Jangan
mengulang seluruh sejarah percakapan.

## 15.5 Repository Structure

``` text
edit-ah/
  AGENTS.md
  README.md
  apps/
    desktop/
    android/
    web/
  crates/
    editah-core/
    project-model/
    timeline/
    command-system/
    effect-graph/
    media-abstraction/
    audio-engine/
    export-engine/
  packages/
    ui/
    shared-types/
  native/
    windows/
    android/
  docs/
    PRD_v2.1.md
    architecture/
      ADR-001-platforms.md
      ADR-002-shared-core.md
      ADR-003-renderer.md
    specs/
      project.md
      media.md
      timeline.md
      audio.md
      caption.md
      export.md
    testing/
      test-plan.md
      compatibility-matrix.md
  tests/
    fixtures/
    unit/
    integration/
    conformance/
    performance/
```

Usulan saja. Agent wajib audit repository dulu dan tidak membuat ulang
struktur jika sudah ada konvensi sehat.

## 15.6 AGENTS.md Rules

-   Baca PRD section dan ADR terkait.
-   Jangan ubah ADR tanpa persetujuan.
-   Satu task satu bounded module/change.
-   Jangan membuat mock pengganti engine.
-   Jangan tambah dependency tanpa alasan dan license review.
-   Semua perubahan disertai tests.
-   Jalankan lint/typecheck/unit/integration test relevan.
-   Jangan klaim test pass jika tidak dijalankan.
-   Jangan commit secrets, API keys, media pribadi, credentials.
-   Preserve unknown fields/effects.
-   Schema change wajib migration tests.
-   Update docs dan compatibility matrix bila behavior berubah.

## 15.7 Task Prompt Template

``` text
ROLE:
Implement one bounded task in Edit Ah!.

SOURCE OF TRUTH:
- PRD: [section]
- ADR: [IDs]
- Existing repository conventions: inspect before editing.

TASK:
[One specific task]

SCOPE:
- Allowed modules/files: [list or discover]
- Out of scope: [list]

CONSTRAINTS:
- Do not change architecture/public interfaces without approval.
- Do not add dependencies without justification.
- Preserve project compatibility and unknown fields.
- Do not report placeholder behavior as complete.

ACCEPTANCE:
1. [observable result]
2. [edge case]
3. [error behavior]
4. [test]

WORKFLOW:
1. Inspect and report short plan.
2. Identify assumptions/risks.
3. Implement smallest complete change.
4. Add/update tests.
5. Run relevant commands.
6. Report files, tests, results, remaining risks.

STOP:
Stop and ask if task requires changing ADR, schema, dependency strategy,
security model, or platform support promise.
```

## 15.8 Debugging Prompt

``` text
Do not rewrite the module yet.

BUG: [symptom]
EXPECTED: [expected]
ACTUAL: [actual]
ENVIRONMENT: [OS/device/app/backend/codec]
EVIDENCE: [logs/reproduction]

1. Rank likely causes.
2. Give evidence for/against.
3. Propose smallest diagnostic experiment.
4. Do not modify unrelated files.
5. Implement only after root cause is supported.
6. Add regression test.
```

## 15.9 Code Review Prompt

``` text
Review this diff against PRD v2.1 and ADRs.

Check correctness, edge cases, threading/races, memory lifetime,
cancellation, project compatibility, platform behavior, security,
privacy, performance, missing tests.

Return blocking/high/medium issues, missing tests, and whether acceptance
criteria are met. Do not rewrite code unless asked.
```

## 15.10 Agent Roles

-   **Product/Architecture Agent:** decomposition, ADR, risk, no broad
    code edits.
-   **Rust Core Agent:** project model, timeline, commands,
    serialization, media abstractions.
-   **Platform Agent:** Windows/Kotlin/Web adapters; no unilateral
    shared-core contract changes.
-   **UI Agent:** React, desktop/mobile layouts, accessibility, real
    commands only.
-   **QA Agent:** test cases, test execution, acceptance evidence.

Work sequentially until interfaces stabilize. Parallelize only with
explicit module boundaries and API contracts.

## 15.11 Definition of Done for AI Code

-   Implementation in correct module.
-   No fake/mock behavior misrepresented.
-   Tests added.
-   Tests actually run and results reported.
-   Build/typecheck/lint reported.
-   Error paths considered.
-   Docs updated.
-   No secrets committed.
-   No unapproved ADR/schema changes.
-   Limitations disclosed.

# 16. Open Decisions

1.  Subscription price/cadence.
2.  Local model distribution: bundled, optional download, or
    user-selected.
3.  Cloud AI provider and data processing agreements.
4.  Exact supported Windows versions/device list.
5.  Android device compatibility list.
6.  Whether Android P0 has one or multiple video tracks.
7.  Final renderer backend after Gate 0.
8.  FFmpeg build configuration and legal review.
9.  Cloud storage provider and sync conflict policy.
10. App signing/distribution costs.
11. iOS Safari editing subset after feasibility testing.

# 17. Immediate Antigravity Backlog

**TASK-001 Repository Audit** - Inspect stack, modules, dependencies,
tests, build commands. - Report conflicts with PRD. - Do not modify
files.

**TASK-002 Architecture Spike Plan** - Propose minimal Windows vertical
slice and Android proof-of-concept. - Identify risks/dependencies. - No
full implementation.

**TASK-003 Shared Project Core Spike** - Define minimal schema. -
Serialization round-trip. - Unknown field preservation. - No full
timeline UI.

**TASK-004 Windows Media Spike** -
Import/probe/decode/render/audio/export 60-second test. - Record
benchmark and environment. - No polished UI.

**TASK-005 Android Media Spike** - File picker, MediaCodec decode,
overlay, export. - Lifecycle and storage tests. - Record device
capability.

**TASK-006 Gate 0 Review** - Compare evidence with acceptance
criteria. - Update ADR status. - Decide proceed/revise/stop.

# 18. Final Product Principles

1.  Reliability before feature count.
2.  Real editing engine before polished mock UI.
3.  One project model, platform-specific media backends.
4.  Offline editing as first-class capability.
5.  AI optional and privacy-transparent.
6.  No user-supplied provider API keys.
7.  Unsupported effects/data preserved.
8.  Performance claims require reproducible benchmarks.
9.  No architecture change without ADR.
10. No feature is done without acceptance evidence.
11. Antigravity implements in small, reviewable increments.
12. Owner approves major product, architecture, business, and privacy
    decisions.

**End of PRD Edit Ah! v2.1**
