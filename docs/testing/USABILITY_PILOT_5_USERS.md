# Panduan Usability Pilot 5 Kreator — EditAh! (PRD §13.9)

**Tujuan:** Menguji apakah **minimal 4 dari 5 penguji baru** dapat menyelesaikan alur editing video bicara dari instalasi sampai export MP4 **dalam waktu kurang dari 10 menit tanpa bantuan**.

> **Catatan Jujur:** 5 penguji adalah *formative usability pilot* untuk menemukan hambatan UX terbesar, bukan validasi pasar statistik.

## 1. Kriteria Penguji
- 2 Solo Creator / Educator (biasa pakai CapCut).
- 1 Podcaster / Repurposer (biasa potong rekaman panjang).
- 1 Pemilik UMKM (butuh judul & caption cepat).
- 1 Editor pemula / laptop harian (RAM 8–16 GB).

## 2. Persiapan
- Gunakan installer **`EditAh-Setup-v1.0-Standalone.exe`** di PC Windows bersih (tidak perlu install Node/FFmpeg).
- Siapkan 1 file video bicara **1–2 menit** Bahasa Indonesia (HP vertikal 9:16 atau 16:9).
- Pastikan stopwatch siap. **Jangan memberi petunjuk** kecuali penguji benar-benar buntu > 2 menit (catat sebagai *help request*).

## 3. Naskah Tugas Standar (Bacakan Persis)
1. *"Pasang aplikasi EditAh! di laptop ini lalu buka sampai layar editor tampil."*
2. *"Masukkan video bicara yang sudah disiapkan ke timeline."*
3. *"Buat transkrip otomatis lokal (tab Cut), lalu potong jeda atau filler dan terapkan."*
4. *"Perbaiki 1 kata yang salah ketik dengan klik 2 kali, lalu aktifkan caption perkata (tab Teks)."*
5. *"Tambahkan 1 layer Judul di bagian atas video."*
6. *"Export video ke MP4 720p dan putar hasilnya untuk memastikan suara & gambar sinkron."*

## 4. Lembar Catatan Observasi
| Penguji | Spesifikasi Laptop | Waktu Total (target <10m) | Help Request | Misclick / Bingung | Berhasil Export? | Catatan Utama |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| P1 | | | | | Ya / Tidak | |
| P2 | | | | | Ya / Tidak | |
| P3 | | | | | Ya / Tidak | |
| P4 | | | | | Ya / Tidak | |
| P5 | | | | | Ya / Tidak | |

## 5. Kriteria Lulus Pilot (Exit Criteria)
- [ ] Minimal **4/5** penguji menyelesaikan export tanpa bantuan.
- [ ] Median waktu sampai export pertama **< 10 menit**.
- [ ] **0** crash atau kehilangan data project.
- [ ] Tidak ada laporan A/V out-of-sync pada video hasil export.
- [ ] Semua temuan bingung dicatat sebagai tiket perbaikan sebelum **Fase 3 (Windows RC & Code Signing)**.
