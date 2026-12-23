# Panduan Instalasi EditAh! v1.0

## Desktop (Windows)

File installer: `dist/installers/EditAh-Setup-v1.0.exe` (launcher langsung: `dist/desktop/EditAh.exe`).

### Prasyarat di PC Target
- **Node.js LTS** terpasang dan tersedia di `PATH` (digunakan untuk menjalankan engine lokal di port `4174`).
- **FFmpeg** terpasang dan tersedia di `PATH` (digunakan untuk proxy, waveform, auto rough cut, caption burn-in, dan export MP4).
- Windows 10 atau 11 (64-bit) dengan .NET Framework 4.x (sudah bawaan Windows).

### Catatan Keamanan
- Installer ini belum memiliki digital code signing certificate, jadi Windows SmartScreen mungkin menampilkan peringatan saat pertama kali dijalankan. Pilih **More info > Run anyway** jika Anda membangunnya dari repo ini.
- Semua proses video berjalan secara lokal di laptop Anda.

### Cara Memasang
1. Jalankan `EditAh-Setup-v1.0.exe`.
2. Klik **Install Sekarang**. File aplikasi dipasang ke `%LOCALAPPDATA%\EditAh`.
3. Shortcut **EditAh!** otomatis dibuat di Desktop dan Start Menu.

## Mobile Companion (Android APK)

Project Android tersedia di `apps/mobile-android/` dan APK dibangun otomatis lewat GitHub Actions (`.github/workflows/build-android-apk.yml`).

### Catatan Penting
- Build saat ini berupa **debug APK** (belum ditandatangani untuk Play Store).
- Aplikasi Android ini adalah **LAN Companion** yang terhubung ke laptop Anda di Wi-Fi yang sama.
- Jalankan `EditAh-Mobile-LAN.cmd` di laptop, lalu masukkan alamat LAN yang tampil (contoh `http://192.168.1.10:4174`) di aplikasi EditAh! pada HP.
