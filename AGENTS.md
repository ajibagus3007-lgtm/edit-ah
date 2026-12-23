# EditAh! Agent Guidelines (AGENTS.md)

Panduan singkat untuk agen AI yang bekerja di `C:\Projects\edit-ah`. Baca file ini dan bagian PRD/ADR yang relevan saja sebelum mengubah kode.

## Sumber Kebenaran (Pointers)
- PRD utama: `docs/PRD_v2.1.md` (jangan tempel seluruh file ke prompt; baca hanya section yang relevan).
- Keputusan arsitektur aktif: `docs/architecture/ADR-002-v1-windows-beta-before-rust.md`.
- Checkpoint progres: `docs/BRAND_MOTION_INSTALLER_PROGRESS.md`.
- Panduan instalasi: `docs/INSTALL_GUIDE.md`.

## Aturan Wajib
1. **Baca PRD section & ADR terkait** sebelum mengedit modul apa pun.
2. **Jangan mengubah arsitektur, project schema, dependency utama, lisensi, atau privacy model** tanpa ADR baru dan persetujuan pemilik produk.
3. **Satu task = satu perubahan terbatas (bounded)** lengkap dengan acceptance criteria dan unit/integration test.
4. **Dilarang menyajikan mock/placeholder sebagai fitur selesai.** Semua fitur harus terhubung ke engine nyata dan lolos verifikasi.
5. **Preserve unknown fields & effects** pada serialization project agar lintas platform/versi tetap aman.
6. **Jalankan dan laporkan verifikasi nyata** (`npm.cmd run release:check` atau tes spesifik). Jangan mengklaim test lulus jika belum dijalankan.
7. **Jangan commit otomatis** secrets, API keys, `.env*`, media pribadi, atau build artifact besar (`dist/`, `node_modules/`, `.editah-cache/`).
8. **Zero em dash (`—`)** pada semua teks UI aplikasi.
9. **Keamanan & Privasi:** tidak ada API key provider di sisi user; AI lokal eksplisit dan opt-in; upload cloud wajib consent jelas.

## Disiplin Token & Konteks
- Jangan kirim seluruh repo atau seluruh PRD di satu prompt.
- Cari simbol/baris spesifik terlebih dahulu sebelum membaca file penuh.
- Saring log panjang (ambil 30–50 baris error terakhir) sebelum dianalisis.
- Untuk perubahan berisiko tinggi (FFmpeg, audio sync, concurrency, schema, security), tulis rencana singkat, risiko, dan test plan sebelum mengedit.
