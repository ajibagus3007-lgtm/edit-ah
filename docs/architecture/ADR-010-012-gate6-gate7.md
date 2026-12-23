# ADR-010-012: Arsitektur Gate 6 (Cloud Service, Auth, Entitlement, Managed AI, Sync) & Gate 7 (Web Companion)

**Status:** ACCEPTED  
**Tanggal:** 23 Desember 2026  
**Acuan:** PRD v2.1 ADR-010, ADR-011, ADR-012, AI-002..005, ACC-001..003, SYNC-001..002

## Konteks
Setelah Windows Desktop Beta (Fase 0–2) dan Android Native Offline MVP (Gate 5) terverifikasi, PRD v2.1 menetapkan:
- **Gate 6:** Akun dasar, entitlement Free/Plus server-authoritative, Managed AI Gateway (tanpa API key milik user), consent eksplisit sebelum upload cloud, retention/deletion workflow, serta manual cloud sync dengan conflict copy.
- **Gate 7:** Web Companion PWA untuk macOS/iOS (bukan full parity desktop) yang memeriksa kapabilitas browser runtime (`WebGL2`, `WebCodecs`, `OPFS`) dan mempertahankan field/efek tak didukung sebagai placeholder.

## Keputusan
1. **Tambahkan `packages/cloud` (`@editah/cloud`) — Zero-Dependency Node HTTP Cloud Service:**
   - Menggunakan built-in `node:http`, `node:crypto` (`scrypt` + `timingSafeEqual` + HMAC-SHA256), dan `node:fs/promises` (atomic temp-write rename).
   - **Dilarang keras** menerima atau menyimpan API key provider dari client (`400 USER_API_KEY_FORBIDDEN`). Kredensial provider hanya dibaca dari env server (`EDITAH_AI_PROVIDER_URL` + `EDITAH_AI_PROVIDER_KEY`).
   - Jika kredensial provider belum dikonfigurasi, gateway secara jujur mengembalikan HTTP `503` (`AI_PROVIDER_NOT_CONFIGURED`) dan **tidak pernah memalsukan transkrip cloud**.
   - **Entitlement server-authoritative:** upgrade/pembatalan Plus hanya bisa lewat webhook bertanda tangan HMAC (`EDITAH_BILLING_WEBHOOK_SECRET`), bukan dari payload client.
   - **Manual Sync Resumable + Conflict Copy:** upload chunked dengan verifikasi SHA-256; jika `baseVersion` tertinggal dari versi server, server otomatis menyimpan **conflict copy** baru dan mengembalikan `conflict: true` sehingga tidak pernah terjadi silent overwrite.
   - **Offline-first tetap utuh:** kegagalan atau ketidakterjangkauan server cloud tidak pernah memblokir editing offline di Windows maupun Android.
2. **Tambahkan `apps/web` (`@editah/web`) — Web Companion PWA (macOS/iOS):**
   - Berbagi `@editah/core` tanpa menduplikasi skema project.
   - Deteksi kapabilitas browser runtime (`WebGL2`, `WebGPU`, `WebCodecs`, `OPFS`, `IndexedDB`, estimasi kuota).
   - Parser/builder `.editah` PKZIP murni browser (`CompressionStream` / stored fallback + CRC32 + guard path traversal & batas 25 MB) yang mempertahankan seluruh unknown fields & efek desktop sebagai placeholder.
   - Cakupan v1 Web: buka/review `.editah`, attach file video/proxy lokal (tetap di browser), preview WebGL2 (fallback 2D Canvas), edit judul/caption/overlay/trim dasar, simpan draft lokal ke OPFS/IndexedDB, export `.editah` & `.SRT`, dan koneksi opsional ke `@editah/cloud`.
3. **Zero external npm runtime deps baru:** menjaga lisensi tetap bersih (MIT/Apache) dan repo ringan.

## Konsekuensi
- **Positif:** seluruh kontrak keamanan, privasi, kuota, conflict copy, dan kompatibilitas Web Companion dapat diuji otomatis sekarang tanpa biaya cloud atau kredensial eksternal.
- **Keterbatasan Jujur:** untuk produksi publik, `@editah/cloud` perlu dipasang di belakang HTTPS/TLS reverse proxy, memakai database terkelola (mis. Postgres/D1) + object storage (R2/S3), provider AI resmi dengan DPA, serta payment gateway (Midtrans/Xendit/Stripe) yang mengirim webhook bertanda tangan.
