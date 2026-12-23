# EditAh! App Icon (`1:1`) & Official Brand Kit Usage Matrix

Panduan pemakaian paket aset resmi **EditAh!** yang disimpan di `assets/brand-kit/` (sumber SVG/PNG asli + `tokens.css` + `tokens.json` + `BACA-SAYA.md`), beserta aset turunan siap pakai di Desktop, Web Companion PWA, Android APK, dan installer Windows.

> **Catatan Kejujuran Vektor (`assets/brand-kit/BACA-SAYA.md`):**
> File SVG resmi pada paket ini ditrace dari gambar referensi. Untuk kebutuhan cetak ukuran sangat besar atau pendaftaran merek dagang, rapikan kurva atau gunakan file vektor master dari desainer asli.

---

## 1. Sumber Master (`assets/brand-kit/`)

| File / Folder | Isi |
|---|---|
| `logo-svg/` (12 SVG) | `icon-app`, `icon-glyph-cream`, `icon-mono`, `icon-square-store`, `lockup-dark`, `lockup-light`, `lockup-mono`, `lockup-stacked-dark`, `lockup-stacked-light`, `logotype-cream`, `logotype-obsidian`, `logotype-tangerine` |
| `logo-png/` (12 PNG) | Padanan raster transparan resolusi tinggi (`1024x1024` s/d `2160x1323`) |
| `tokens.css` & `tokens.json` | Token warna, font (`Fredoka 600` & `Plus Jakarta Sans 400/600/800`), radius (`22.3%` appIcon, `16` card, `999` pill), dan kurva motion (`180ms` / `360ms` / `700ms`, stagger `140ms`) |
| `BACA-SAYA.md` | Catatan lisensi/tracing, clearspace `X = 1/3` tinggi ikon, dan aturan kontras `2.8:1` |

---

## 2. Paket Ikon `1:1` (`assets/icons-1x1/`, di-regenerate oleh `scripts/sync-brand-kit-icons.ps1`)

| Folder / File | Spesifikasi | Tujuan Penggunaan |
|---|---|---|
| `squircle/1024.png` s/d `16.png` | `1:1` squircle `rx=22.3%` dari `icon-app.png` | Desktop UI, web card, Discord/Slack, dokumentasi |
| `full-bleed/icon-1024-fullbleed.png` | `1:1` full-bleed `#FF6B1A` dari `icon-square-store.png` | Apple App Store & Google Play Store |
| `full-bleed/icon-180-apple-touch.png` | `180x180` full-bleed | `apple-touch-icon` di iOS Safari (*Add to Home Screen*) |
| `android-adaptive/ic_launcher_foreground.png` | `1024x1024` transparan (`icon-glyph-cream.png`, safe-zone `58%`) | Layer depan Android Adaptive Icon (aman dari potongan bulat/squircle) |
| `android-adaptive/ic_launcher_background.png` | `1024x1024` solid `#FF6B1A` | Layer belakang Android Adaptive Icon |
| `android-adaptive/ic_launcher_{48,72,96,144,192}.png` | Mipmap `mdpi` s/d `xxxhdpi` | Disinkronkan ke `apps/mobile-android/app/src/main/res/mipmap-*` |
| `reversed-dark/icon-dark-{1024,512}.png` | Squircle Obsidian `#111318` + glyph Cream `#FFFDF9` | Mode gelap, banner oranye, promo |
| `monochrome/icon-mono-black-512.png` | Dari `icon-mono.png` (`#111318` squircle) | Varian monokrom gelap |
| `monochrome/icon-mono-white-512.png` | Glyph `#FFFDF9` transparan | Watermark video gelap |
| `monochrome/icon-glyph-obsidian-512.png` | Glyph `#111318` transparan | Watermark latar terang / cetak satu warna |
| `windows/editah.ico` | Multi-frame (`16, 32, 48, 64, 256` px, `16,770 bytes`) | PE icon `EditAh.exe`, installer, shortcut, dan `favicon.ico` Desktop/Web |

---

## 3. Video Motion Resmi (`assets/motion/` & `/motion-studio/videos/`)

| File | Resolusi | FPS | Durasi | Ukuran |
|---|---|---|---|---|
| `editah-intro-16x9.mp4` | `1920x1080` | `30fps` | `9.0s` | `994,560 bytes` |
| `editah-splash-9x16.mp4` | `1080x1920` | `30fps` | `9.0s` | `901,395 bytes` |
| `editah-loading-loop-9x16.mp4` | `1080x1920` | `30fps` | `2.4s` | `99,604 bytes` |
| `editah-export-selesai-9x16.mp4` | `1080x1920` | `30fps` | `4.6s` | `349,418 bytes` |

Keempat video ini dapat diputar dan diunduh langsung melalui tab **Set -> Buka Motion Logo Studio** (`/motion-studio/index.html`).

---

## 4. Aturan Pemakaian & Kontras

1. **Desktop TopBar:** `EditAhLogo` merender `/icons/lockup-dark.svg` (dark mode) dan `/icons/lockup-light.svg` (light mode), atau `/icons/icon-full-color.svg` pada mode `compact` (`< 640px`).
2. **Desktop SplashLoader:** Merender `/icons/lockup-stacked-dark.svg` / `lockup-stacked-light.svg` dengan animasi `--editah-dur-enter: 360ms` & `--editah-ease-enter`.
3. **Web Companion Header & PWA:** Memakai `lockup-dark.svg` / `lockup-light.svg`, `favicon.ico`, `icon-192.png`, `icon-512.png`, dan `apple-touch-icon.png`.
4. **Installer Windows (`EditAhSetup.cs`):** Header Tangerine `#FF6B1A` memakai teks Obsidian `#111318` (rasio kontras `6.52:1`) sesuai aturan `BACA-SAYA.md`.
5. **Kontras Cream di atas Tangerine:** Hanya `2.8:1`, khusus untuk logo/ikon saja; semua teks UI di atas latar oranye wajib memakai Obsidian `#111318`.
