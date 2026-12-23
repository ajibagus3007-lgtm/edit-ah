# Panduan Instalasi EditAh! v1.0

## Desktop (Windows)

Tersedia dua pilihan installer di `dist/installers/`:

1. **Standalone (Rekomendasi untuk PC user awam, 0 prerequisite):**
   `EditAh-Setup-v1.0-Standalone.exe`
   Sudah membundel **Node.js**, **FFmpeg**, dan **FFprobe** di folder `runtime\` sehingga PC target tidak perlu memasang apa pun secara manual.
2. **Lean (Ringan, 5 MB):**
   `EditAh-Setup-v1.0.exe`
   Cocok untuk laptop yang sudah memiliki **Node.js LTS** dan **FFmpeg** di `PATH`.

### Catatan Keamanan & Lisensi
- Installer belum memiliki digital code signing certificate, jadi Windows SmartScreen mungkin menampilkan peringatan saat pertama dijalankan. Pilih **More info > Run anyway** jika Anda membangunnya dari repo ini.
- Untuk audit lisensi FFmpeg (GPL vs LGPL sebelum distribusi komersial), baca `docs/LICENSING_AND_FFMPEG_AUDIT.md`.
- Semua proses editing & transkripsi AI lokal (Whisper) berjalan 100% di komputer Anda tanpa upload cloud.

### Cara Memasang
1. Jalankan `EditAh-Setup-v1.0-Standalone.exe` (atau versi Lean).
2. Klik **Install Sekarang**. File aplikasi dipasang ke `%LOCALAPPDATA%\EditAh`.
3. Shortcut **EditAh!** otomatis dibuat di Desktop dan Start Menu.

## Mobile Companion (Android APK)

Project Android tersedia di `apps/mobile-android/` dan APK dibangun otomatis lewat GitHub Actions (`.github/workflows/build-android-apk.yml`).

### Catatan Penting
- Build saat ini berupa **debug APK** (belum ditandatangani untuk Play Store). Aktifkan **Install unknown apps** saat memasang di HP.
- Aplikasi Android ini adalah **LAN Companion** yang terhubung ke laptop Anda di Wi-Fi yang sama.
- Jalankan `EditAh-Mobile-LAN.cmd` di laptop, lalu masukkan alamat LAN yang tampil (contoh `http://192.168.1.10:4174`) di aplikasi EditAh! pada HP.
