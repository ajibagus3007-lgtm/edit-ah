# EditAh! App Icon (`1:1`) & Brand Usage Matrix (Opsi 1)

Dokumen panduan cepat pemakaian ikon `1:1`, varian logo, splash screen, watermark, dan motion graphics **EditAh!** di Desktop, Web/PWA, Android APK, iOS, serta konten sosial.

---

## 1. Paket Ikon `1:1` (`assets/icons-1x1/`)

| Folder / File | Spesifikasi | Tujuan Penggunaan |
|---|---|---|
| `squircle/1024.png` s/d `16.png` | `1:1` rounded squircle transparan | Desktop UI, web card, Discord/Slack, dokumentasi |
| `full-bleed/icon-1024-fullbleed.png` | `1:1` tanpa sudut transparan (`#FF6B1A`) | Apple App Store & Google Play Store listing |
| `full-bleed/icon-180-apple-touch.png` | `180x180` full-bleed | `apple-touch-icon` di iOS Safari (*Add to Home Screen*) |
| `android-adaptive/ic_launcher_foreground.png` | `1024x1024` transparan, safe-zone **`66%`** | Layer depan Android Adaptive Icon (tidak terpotong mask bulat/squircle) |
| `android-adaptive/ic_launcher_background.png` | `1024x1024` solid `#FF6B1A` | Layer belakang Android Adaptive Icon |
| `android-adaptive/ic_launcher_{48,72,96,144,192}.png` | Mipmap `mdpi` s/d `xxxhdpi` | Legacy Android launcher icons |
| `reversed-dark/icon-dark-{1024,512}.png` | `#111318` squircle + `#FF6B1A`/`#FFFDF9` | Mode gelap, banner oranye, stiker promo |
| `monochrome/icon-mono-{white,black}-512.png` | 1 warna solid transparan | Watermark video, stempel, cetak satu warna |
| `windows/editah.ico` | Multi-frame (`16, 32, 48, 64, 256` px) | Executable `EditAh.exe`, shortcut Desktop/Start Menu, browser `favicon.ico` |

---

## 2. Pemakaian Langsung di Dalam Aplikasi
1. **TopBar Desktop (`>= 640px`):** `EditAhLogo` penuh (ikon `E▶` + wordmark `EditAh!` dengan swoosh `Ah` dan `!` miring `7°`).
2. **TopBar Mobile (`< 640px`):** `EditAhLogo compact` (ikon `E▶` saja) agar ruang kontrol Undo/Redo, Tema, dan Export tetap lapang.
3. **SplashLoader (`SplashLoader.tsx`):** Muncul saat aplikasi bootstrap pertama kali (menggunakan *GPU-composited* `transform`, `opacity`, dan SVG `stroke-dashoffset`, otomatis halus di mode `prefers-reduced-motion`).
4. **Desktop Installer & Taskbar:** `editah.ico` tertanam langsung di PE resource `EditAh.exe` dan shortcut `EditAh!.lnk`.
5. **Interactive Motion Logo Studio:** Akses lewat tab **Set -> Buka Motion Logo Studio** (`/motion-studio/index.html`) untuk memainkan 6 signature animasi interaktif & merekam `.WebM` `60fps`.
6. **Pre-rendered Video Stingers (`assets/motion/`):** Intro `16:9`, Reels `9:16`, dan Icon Loop `1:1` siap diseret langsung ke timeline **EditAh!**.
