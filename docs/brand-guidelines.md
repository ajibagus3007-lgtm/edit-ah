# EditAh! Visual Brand Guidelines v1.0 (Opsi 1: HORE-Inspired Playful Rounded Ligature)

> **Quick Reference (Official Brand Kit: `assets/brand-kit/`)**
> - **Brand Name:** `EditAh!` (exact casing: `E` capital, `dit` lowercase, `A` capital, `h` lowercase, `!` exclamation)
> - **Tagline:** *Semudah CapCut. Se-proper Premiere Pro. Sekencang Native di Laptop Kentang.*
> - **Primary Color:** `#FF6B1A` (Creator Tangerine)
> - **Core Ink / Dark Surface:** `#111318` (Obsidian Studio)
> - **Warm Light Surface:** `#FFFDF9` (Cream Paper)
> - **Display / Logo Typeface:** `Fredoka 600` (traced SVG master di `assets/brand-kit/logo-svg/`)
> - **UI & Body Typeface:** `Plus Jakarta Sans 400/600/800`
> - **Technical / Timecode Font:** `JetBrains Mono`
> - **Radius:** App Icon `22.3%`, Card `16px`, Pill `999px`
> - **Motion Tokens:** `tap 180ms`, `enter 360ms`, `hero 700ms`, `stagger 140ms`; `ease-enter cubic-bezier(0.34,1.56,0.64,1)`, `ease-move cubic-bezier(0.65,0,0.35,1)`, `ease-exit cubic-bezier(0.4,0,1,1)`
> - **Brand Voice:** Santai-Cepat, Jelas-Praktis, Ramah Kreator
> - **Catatan Vektor:** SVG pada paket `assets/brand-kit/` ditrace dari gambar referensi; untuk cetak skala besar atau pendaftaran merek, rapikan kurva atau gunakan vektor asli dari pembuat logo.

---

## 1. Logo System (Opsi 1: Curled `E` + `▶` + Flowing `Ah` Ligature)

### 1.1 Anatomy & Concept
1. **Curled Playful `E` (`E`):** Mengadopsi kurva bulat membal dan ekor ikal ceria ala *HORE* agar terasa hangat, akrab, dan tidak kaku seperti software studio lama.
2. **Play Triangle (`▶`) di dalam App Icon (`E▶`):** Menggabungkan huruf awal `E` langsung dengan simbol *play/video* sehingga fungsi aplikasi langsung terbaca dalam 0,2 detik bahkan di ukuran `24px`.
3. **Flowing `A`-to-`h` Underline Ligature:** Garis lengkung manis yang mengalir dari kaki `A` ke bawah `h` memberi ritme gerak layaknya timeline/cut yang mulus.
4. **Angled Playhead `!`:** Tanda seru miring `7°` menjadi percikan energi *"Edit Ah!"* sekaligus merepresentasikan *playhead/blade cut*.

### 1.2 Logo Variants & File Locations
| Varian | File Path | Penggunaan Utama |
|---|---|---|
| **Official Source Archive** | `assets/brand-kit/` (`logo-svg/`, `logo-png/`, `tokens.css`, `tokens.json`) | Sumber tunggal yang tidak diubah |
| **Full Horizontal (Light)** | `assets/logos/full-horizontal/logo-full-color.svg` (`lockup-light.svg`) | Header light mode, dokumen, slide, web |
| **Full Horizontal (Dark)** | `assets/logos/full-horizontal/logo-reversed.svg` (`lockup-dark.svg`) | Header dark mode, splash screen, video intro |
| **Full Horizontal (Mono)** | `assets/logos/full-horizontal/logo-mono.svg` (`lockup-mono.svg`) | Lockup monokrom |
| **Stacked (Light / Dark)** | `assets/logos/stacked/logo-stacked-{light,dark}.svg` | SplashLoader & poster vertikal |
| **Logotype Only** | `assets/logos/logotype/logotype-{cream,obsidian,tangerine}.svg` | Teks `EditAh!` tanpa squircle |
| **App Icon Primary** | `assets/logos/icon-only/icon-full-color.svg` (`icon-app.svg`) | App icon utama, PWA, social avatar |
| **App Icon Glyph Cream** | `assets/logos/icon-only/icon-reversed.svg` (`icon-glyph-cream.svg`) | Foreground adaptif / latar gelap |
| **App Icon Mono / Store** | `assets/logos/icon-only/icon-{mono,square-store}.svg` | Monokrom & store full-bleed |
| **Monochrome Logotype** | `assets/logos/monochrome/logo-{black,white}.svg` | Watermark / cetak satu warna |
| **Windows Favicon** | `assets/icons-1x1/windows/editah.ico` (`16,770 bytes`) | Executable, shortcut & browser `favicon.ico` |
| **PWA PNG Icons** | `apps/desktop/public/icons/` & `apps/web/public/icons/` | Home screen Android, iOS & Desktop |
| **Official Motion MP4s** | `assets/motion/editah-{intro-16x9,splash-9x16,loading-loop-9x16,export-selesai-9x16}.mp4` | Intro, splash, loading loop & export selesai |

### 1.3 Clear Space & Minimum Size
- **Clear Space Minimum:** Jarak bebas di sekeliling logo minimal **`X = 1/3` tinggi ikon** (usulan dari `assets/brand-kit/BACA-SAYA.md`).
- **Ukuran Minimum Digital:**
  - Full Horizontal Logo: **`120px`** lebar minimum.
  - App Icon (`E▶`) Only: **`24px`** (favicon), **`32px`** (UI bar), **`180px–192px`** (mobile icon).
- **Ukuran Minimum Cetak:**
  - Full Horizontal Logo: **`35mm`** lebar minimum.
  - App Icon Only: **`10mm`** lebar minimum.

### 1.4 Approved Backgrounds & Strict Don'ts
- **Latar yang Disetujui:** Cream `#FFFDF9` / putih bersih (pakai varian Light), Obsidian `#111318` / gelap (pakai varian Reversed), atau Creator Tangerine `#FF6B1A` (pakai wordmark putih murni `#FFFDF9` besar).
- **DILARANG (Don'ts):**
  - Jangan meregangkan (*stretch*) atau memipihkan rasio logo.
  - Jangan memutar (*rotate*) seluruh lockup logo (hanya `!` yang miring `7°`).
  - Jangan menambahkan *drop shadow*, *outer glow*, atau gradasi warna di luar palet resmi.
  - Jangan mengubah warna menjadi neon acak di luar palet.
  - Jangan menempatkan logo di atas foto/video ramai tanpa *backing plate* solid.

---

## 2. Color System

### 2.1 Primary & Secondary Palette
| Nama Token | Hex | RGB | HSL | Peran & Rasio |
|---|---|---|---|---|
| **Creator Tangerine** | `#FF6B1A` | `255, 107, 26` | `21°, 100%, 55%` | Aksen utama, app icon, CTA, playhead (10–20% UI) |
| **Obsidian Studio** | `#111318` | `17, 19, 24` | `223°, 17%, 8%` | Surface dark mode, tinta teks light mode (60% dark) |
| **Cream Paper** | `#FFFDF9` | `255, 253, 249` | `40°, 100%, 99%` | Surface light mode, foreground logo gelap (60% light) |
| **Story Violet** | `#6D28D9` | `109, 40, 217` | `263°, 70%, 50%` | Aksen kreatif opsional (marketing, sticker, highlight) |
| **Cut Amber** | `#FFB703` | `255, 183, 3` | `43°, 100%, 50%` | Caption word-pop, badge transisi, keyframe diamond |

### 2.2 Neutral & Semantic Tokens
| Nama Token | Dark Mode | Light Mode | Peran |
|---|---|---|---|
| `--bg-app` | `#0B0E11` | `#F4F5F7` | Latar luar workspace |
| `--bg-panel` | `#111318` | `#FFFDF9` | Panel alat, header, inspector |
| `--bg-elevated` | `#181C23` | `#FFFFFF` | Kartu kontrol & modal |
| `--text-primary` | `#F4F4F5` | `#111318` | Teks utama |
| `--text-secondary` | `#A1A1AA` | `#52525B` | Label sekunder & keterangan |
| `--success` | `#22C55E` | `#15803D` | Export terverifikasi, hemat waktu |
| `--warning` | `#F59E0B` | `#B45309` | Retake, gain reduction, auto-duck |
| `--danger` | `#EF4444` | `#DC2626` | Mute, clipping, hapus |

### 2.3 Measured WCAG 2.1 Contrast Ratios
| Pasangan Warna | Rasio Kontras | Status WCAG | Aturan Pakai |
|---|---|---|---|
| Obsidian `#111318` on Cream `#FFFDF9` | **`18.29:1`** | AAA | Teks utama light mode |
| Obsidian `#111318` on Amber `#FFB703` | **`10.64:1`** | AAA | Badge & caption box |
| Secondary `#52525B` on Cream `#FFFDF9` | **`7.61:1`** | AAA | Teks sekunder light mode |
| Secondary `#A1A1AA` on Obsidian `#111318` | **`7.25:1`** | AAA | Teks sekunder dark mode |
| Cream `#FFFDF9` on Violet `#6D28D9` | **`6.99:1`** | AA+ | Banner promo kreatif |
| Obsidian `#111318` on Tangerine `#FF6B1A` | **`6.52:1`** | AA+ | **Wajib** untuk teks tombol CTA kecil/normal |
| Tangerine `#FF6B1A` on Obsidian `#111318` | **`6.52:1`** | AA+ | Teks aksen, tab aktif, ikon |
| Cream `#FFFDF9` on Tangerine `#FF6B1A` | **`2.80:1`** | Display Only | **Hanya** untuk logo/ikon grafis besar (`>= 24px` bold), bukan teks tombol kecil |

---

## 3. Typography System

### 3.1 Font Stack
```css
--font-brand: 'Fredoka', 'Nunito', 'Arial Rounded MT Bold', sans-serif;
--font-ui: 'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif;
--font-mono: 'JetBrains Mono', 'Cascadia Mono', Consolas, monospace;
```

### 3.2 Type Scale (Desktop / Mobile)
| Elemen | Font | Weight | Desktop / Mobile | Line Height | Tracking |
|---|---|---|---|---|---|
| **Logo / Hero Display** | `--font-brand` | 700 | `48px / 32px` | `1.05` | `-0.03em` |
| **H1 (Section Title)** | `--font-ui` | 700 | `32px / 24px` | `1.2` | `-0.02em` |
| **H2 (Panel Heading)** | `--font-ui` | 700 | `18px / 16px` | `1.3` | `-0.01em` |
| **UI Body / Controls** | `--font-ui` | 500–600 | `13px / 13px` | `1.45` | `0` |
| **Small / Helper** | `--font-ui` | 400 | `11px / 11px` | `1.4` | `0` |
| **Timecode / LUFS / dB** | `--font-mono` | 600 | `12px / 11px` | `1.2` | `0` (`tabular-nums`) |

---

## 4. Brand Voice & Tone (Bahasa Indonesia Creator-First)

| Ciri | Kami Itu (We Are) | Kami Bukan (We Are Not) |
|---|---|---|
| **Santai & Ringkas** | Langsung ke hasil (*"Hemat 2.6d"*, *"Potong Jeda"*) | Kaku, korporat, penuh istilah birokratis |
| **Jelas & Jujur** | Transparan soal status lokal/hardware (*"Intel QSV aktif"*, *"Whisper CLI opsional"*) | Membesar-besarkan fitur AI yang belum berjalan |
| **Ramah Pemula, Kuat buat Pro** | Bahasa sehari-hari di Express, angka presisi dB/LUFS di Pro | Memaksa pemula membaca manual DSP panjang |

### Contoh Copy per Konteks
- **Marketing:** *"Edit video talking head nggak perlu nunggu laptop nge-freeze. Tinggal klik, rapi, gas export."*
- **Success Toast:** *"Rough cut diterapkan: 3 klip, hemat 2.6d."*
- **Error Recovery:** *"Proyek kamu tetap aman tersimpan di disk lokal. Muat ulang untuk lanjut editing."*
- **Dilarang Dipakai:** Tanda *em dash* panjang (`—`) di teks UI, klaim palsu (*"AI magic tanpa batas"*), atau istilah *"enterprise-grade synergy"*.

---

## 5. Imagery, Iconography & Motion
- **Ikon UI:** Lucide outlined (`stroke-width: 2`, grid `24px`, corner halus) agar selaras dengan kesan ramah namun tajam.
- **Radius Sudut:** Squircle ikon `22.6%` (`rx=116` pada `512px`), kartu UI `8px–10px`, tombol `6px`.
- **Gaya Visual Aplikasi:** Flat 2D crisp, kontras tinggi di *Dark Mode* & *Light Mode*, minim noise dekoratif agar fokus selalu pada video kreator.
- **Motion:** Cepat, elastis ringan (`150–220ms`, ease-out), menghormati `prefers-reduced-motion`.
