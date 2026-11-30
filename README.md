# Edusales API

Backend REST API Edusales — modular, dibangun dengan **Fastify 5 + TypeScript + JWT**, dokumentasi otomatis via **OpenAPI + Scalar**.

## Syarat

- Node.js >= 20 (disarankan >= 22.19)

## Mulai cepat

```bash
cd edusales-api
npm install
cp .env.example .env   # di Windows: copy .env.example .env
npm run dev
```

Server menyala di `http://localhost:3000`, dokumentasi interaktif di `http://localhost:3000/docs`.

## Scripts

| Script            | Fungsi                                      |
| ----------------- | ------------------------------------------- |
| `npm run dev`     | Jalan mode development (tsx watch)          |
| `npm run build`   | Compile TypeScript ke `dist/`               |
| `npm start`       | Jalan hasil build (`node dist/server.js`)   |
| `npm run typecheck` | Cek tipe tanpa emit                       |
| `npm test`        | Jalankan tests (vitest)                     |
| `npm run test:watch` | Tests mode watch                         |
| `npm run db:migrate` | Jalankan migrasi SQL ke Postgres           |
| `npm run db:seed` | Jalankan seed SQL ke Postgres              |
| `npm run db:setup` | Migrasi + seed sekaligus (satu command)   |

## Struktur folder

```
src/
├── server.ts            # entry point: load env, listen, graceful shutdown
├── app.ts               # rakit Fastify: plugin, error handler, daftar modul
├── config/
│   └── env.ts           # validasi environment variable (zod)
├── plugins/
│   ├── jwt.ts           # @fastify/jwt + decorator `authenticate`
│   ├── postgres.ts      # pool koneksi pg + decorator `app.pg`
│   └── docs.ts          # @fastify/swagger + Scalar UI (/docs, /openapi.json)
├── shared/
│   ├── access.ts        # klasifikasi staf vs sales dari klaim roles
│   ├── dates.ts         # format tanggal ISO (date-only)
│   ├── envelope.ts      # envelope respons general + builder-nya
│   ├── errors.ts        # AppError + subclass error
│   ├── pagination.ts    # skema query + builder metadata pagination
│   ├── password.ts      # hash & verify password (bcrypt)
│   ├── phone.ts         # validasi HP Indonesia
│   └── schemas.ts       # (cadangan skema bersama)
└── modules/
    ├── health/          # contoh modul sederhana (GET /health)
    ├── landing/         # landing page (GET /), HTML di public/
    ├── account/         # profil sales, ubah data, password, prefs, review HRD
    ├── admin/           # kelola relasi user-role + status akun (khusus mis_admin)
    ├── catalog/         # daftar, brand, detail produk aktif
    ├── regions/         # master wilayah publik (untuk onboarding)
    ├── whatsapp/        # klien Baileys + rute ops (status, QR, kirim)
    ├── email/           # kirim SMTP generik + OTP email
    ├── plugins/notif-key.ts  # penjaga header x-notif-key
    ├── stores/          # daftar, tambah, ubah, cek duplikat toko
    ├── uploads/         # satu endpoint upload file semua modul
    ├── visits/          # kirim, riwayat, detail kunjungan lapangan
    ├── sales/           # catat, riwayat, koreksi, batal penjualan
    ├── onboarding/      # KYC, status pendaftaran, revisi
    ├── follow-ups/      # jadwal tindak lanjut + pengingat
    ├── online/          # aktivitas digital sales online
    ├── commissions/     # ringkasan, rincian, payout, sengketa
    ├── dashboard/       # beranda, ringkasan online, target KPI
    ├── notifications/   # kotak masuk + siaran admin + token push perangkat
    ├── training/        # modul, kuis, progres, perjanjian
    ├── tickets/         # tiket bantuan + balasan
    ├── help/            # entri bantuan publik
    ├── materials/       # materi promosi resmi
    └── auth/            # register, login, me, google, otp (JWT)
        ├── auth.schemas.ts     # validasi input/output (zod)
        ├── auth.repository.ts  # kontrak + implementasi user, oauth, otp
        ├── auth.service.ts     # logika bisnis
        ├── auth.google.ts      # verifikasi ID token Google
        ├── auth.notif.ts       # stub OTP WA/email untuk tests
        ├── auth.routes.ts      # definisi rute (prefix /api/v1/auth)
        └── auth.session.ts     # rakitan sesi routing aplikasi (GET /session)

tests/                   # vitest, memakai app.inject (tanpa network)

public/                  # file statis (index.html landing page)

db/
├── migrate.mjs          # runner migrasi (npm run db:migrate)
├── seed.mjs             # runner seed (npm run db:seed)
├── migrations/          # file-file SQL berurutan (001_*.sql, 002_*.sql, ...)
└── seeds/               # data awal, wajib idempotent (ON CONFLICT DO NOTHING)
```

## Endpoint

| Method | Path                  | Auth   | Keterangan                    |
| ------ | --------------------- | ------ | ----------------------------- |
| GET    | `/`                   | -      | Landing page                  |
| GET    | `/health`             | -      | Cek status API                |
| POST   | `/api/v1/auth/register` | -    | Registrasi, balas user + token |
| POST   | `/api/v1/auth/register/identifier` | - | Registrasi ringkas app (identifier + password) |
| POST   | `/api/v1/auth/login`  | -      | Login, balas user + token     |
| GET    | `/api/v1/auth/me`     | Bearer | Profil pengguna saat ini      |
| GET    | `/api/v1/auth/session` | Bearer | Sesi routing app (akun + pendaftaran + channel) |
| POST   | `/api/v1/auth/refresh` | Bearer | Perbarui token dari sesi valid |
| POST   | `/api/v1/auth/google` | -      | Login Google, balas user + token |
| POST   | `/api/v1/auth/verify-otp` | -    | Verifikasi kode OTP WhatsApp |
| POST   | `/api/v1/auth/verify-email-otp` | - | Verifikasi kode OTP email |
| POST   | `/api/v1/auth/verify-email-otp` | - | Verifikasi kode OTP email |
| POST   | `/api/v1/auth/resend-otp` | -    | Kirim ulang kode OTP |
| POST   | `/api/v1/auth/phone` | Bearer | Daftarkan HP + kirim OTP |
| POST   | `/api/v1/auth/forgot-password` | - | Minta OTP lupa password |
| POST   | `/api/v1/auth/verify-reset-otp` | - | Tukar OTP dengan token reset |
| POST   | `/api/v1/auth/reset-password` | - | Setel password baru |
| GET    | `/api/v1/account/profile` | Bearer | Profil sales + pengajuan pending |
| PATCH  | `/api/v1/account/profile` | Bearer | Ajukan ubah kontak/rekening/alamat |
| GET    | `/api/v1/account/change-requests` | HRD | Antrean pengajuan profil |
| POST   | `/api/v1/account/change-requests/:id/review` | HRD | Setujui/tolak pengajuan profil (M45) |
| POST   | `/api/v1/account/deletion-requests` | Bearer | Ajukan hapus akun (alasan+catatan) |
| GET    | `/api/v1/account/deletion-requests` | HRD | Antrean pengajuan hapus akun |
| POST   | `/api/v1/account/deletion-requests/:id/review` | HRD | Setujui/tolak hapus akun (deleted) |
| POST   | `/api/v1/account/change-password` | Bearer | Ubah password |
| GET    | `/api/v1/account/notification-prefs` | Bearer | Baca preferensi notifikasi |
| PUT    | `/api/v1/account/notification-prefs` | Bearer | Simpan preferensi notifikasi |
| GET    | `/api/v1/admin/roles` | Admin | Daftar role + jumlah user |
| GET    | `/api/v1/admin/users/:userId/roles` | Admin | Role milik satu user |
| POST   | `/api/v1/admin/users/:userId/roles` | Admin | Beri role ke user |
| DELETE | `/api/v1/admin/users/:userId/roles/:roleCode` | Admin | Cabut role dari user |
| PATCH  | `/api/v1/admin/users/:userId/status` | Admin | Tangguhkan/aktifkan akun sales |
| GET    | `/api/v1/regions` | - | Master wilayah (publik, untuk onboarding) |
| GET    | `/api/v1/app-versions/check` | - | Cek dukungan versi terpasang (publik, splash screen) |
| GET    | `/api/v1/audit-logs` | Admin | Telusur jejak audit API (filter + halaman) |
| GET    | `/pairing` | - | Halaman pairing WA (publik, buka di browser lalu pindai) |
| GET    | `/api/v1/whatsapp/status` | NotifKey | Status koneksi WhatsApp |
| GET    | `/api/v1/whatsapp/qr` | NotifKey | QR pairing sebagai string |
| GET    | `/api/v1/whatsapp/qr-image` | NotifKey | QR pairing sebagai PNG |
| GET    | `/api/v1/whatsapp/groups` | NotifKey | Daftar grup yang diikuti |
| GET    | `/api/v1/whatsapp/groups/search/:name` | NotifKey | Cari grup dari nama |
| POST   | `/api/v1/whatsapp/send` | NotifKey | Kirim pesan personal/grup + file |
| POST   | `/api/v1/whatsapp/broadcast` | NotifKey | Broadcast ke banyak target |
| POST   | `/api/v1/email/send` | NotifKey | Kirim email generik via SMTP |
| GET    | `/api/v1/whatsapp/status` | NotifKey | Status koneksi WhatsApp |
| GET    | `/api/v1/whatsapp/qr` | NotifKey | QR pairing sebagai string |
| GET    | `/api/v1/whatsapp/qr-image` | NotifKey | QR pairing sebagai PNG |
| GET    | `/api/v1/whatsapp/groups` | NotifKey | Daftar grup yang diikuti |
| GET    | `/api/v1/whatsapp/groups/search/:name` | NotifKey | Cari grup dari nama |
| POST   | `/api/v1/whatsapp/send` | NotifKey | Kirim pesan personal/grup + file |
| POST   | `/api/v1/whatsapp/broadcast` | NotifKey | Broadcast ke banyak target |
| POST   | `/api/v1/email/send` | NotifKey | Kirim email generik via SMTP |
| GET    | `/api/v1/app-versions` | Admin | Daftar kebijakan versi semua platform |
| GET    | `/api/v1/app-versions/:platform` | Admin | Detail kebijakan versi satu platform |
| PUT    | `/api/v1/app-versions/:platform` | Admin | Buat/ubah kebijakan versi |
| GET    | `/api/v1/catalog/products` | Bearer | Daftar produk aktif (cari/filter/urut/halaman) |
| GET    | `/api/v1/catalog/products/brands` | Bearer | Daftar brand unik |
| GET    | `/api/v1/catalog/products/:id` | Bearer | Detail satu produk |
| GET    | `/api/v1/stores` | Bearer | Daftar toko dalam cakupan (sales: milik sendiri) |
| GET    | `/api/v1/stores/regions` | Bearer | Daftar wilayah unik dalam cakupan |
| GET    | `/api/v1/stores/duplicates` | Bearer | Cek kandidat duplikat (peringatan) |
| POST   | `/api/v1/stores` | Bearer | Tambah toko (idempotent per clientRequestId) |
| GET    | `/api/v1/stores/:id` | Bearer | Detail satu toko |
| PUT    | `/api/v1/stores/:id` | Bearer | Ubah data toko |
| POST   | `/api/v1/uploads` | Bearer | Unggah file (multipart: file + folder) |
| GET    | `/uploads/<folder>/<file>` | - | Unduh file upload (publik, read-only) |
| GET    | `/api/v1/visits` | Bearer | Riwayat kunjungan (status/periode/toko/sales) |
| POST   | `/api/v1/visits` | Bearer | Kirim kunjungan (idempotent, GPS + foto wajib) |
| GET    | `/api/v1/visits/:id` | Bearer | Detail kunjungan + foto + riwayat versi |
| GET    | `/api/v1/sales` | Bearer | Riwayat penjualan + total tervalidasi |
| POST   | `/api/v1/sales` | Bearer | Catat penjualan (idempotent, nota ganda = peringatan) |
| GET    | `/api/v1/sales/:id` | Bearer | Detail penjualan + timeline + pengajuan pending |
| POST   | `/api/v1/sales/:id/correction` | Bearer | Ajukan koreksi (tervalidasi, milik sendiri) |
| POST   | `/api/v1/sales/:id/cancellation` | Bearer | Ajukan pembatalan (tervalidasi, milik sendiri) |
| POST   | `/api/v1/onboarding/channel` | Bearer | Simpan pilihan channel + wilayah |
| POST   | `/api/v1/onboarding/kyc` | Bearer | Ajukan verifikasi KYC |
| GET    | `/api/v1/onboarding/status` | Bearer | Status pendaftaran + checklist |
| GET    | `/api/v1/onboarding/revision` | Bearer | Info revisi untuk form perbaikan |
| POST   | `/api/v1/onboarding/revision` | Bearer | Kirim ulang perbaikan KYC |
| GET    | `/api/v1/onboarding/applications` | HRD | Antrean pengajuan KYC |
| POST   | `/api/v1/onboarding/applications/:userId/review` | HRD | Putuskan KYC + aktivasi sales |
| GET    | `/api/v1/follow-ups` | Bearer | Daftar jadwal (terdekat dulu) |
| POST   | `/api/v1/follow-ups` | Bearer | Buat jadwal follow-up |
| GET    | `/api/v1/follow-ups/:id` | Bearer | Detail satu jadwal |
| PATCH  | `/api/v1/follow-ups/:id` | Bearer | Ubah jadwal (jadwal ulang/selesai/batal) |
| GET    | `/api/v1/online-activities` | Bearer | Riwayat aktivitas digital |
| POST   | `/api/v1/online-activities` | Bearer | Ajukan aktivitas digital |
| GET    | `/api/v1/online-activities/:id` | Bearer | Detail aktivitas + bukti + timeline |
| GET    | `/api/v1/stores/:id/activities` | Bearer | Riwayat aktivitas toko |
| POST   | `/api/v1/stores/:id/edit-request` | Bearer | Ajukan perubahan data toko |
| GET    | `/api/v1/commissions/summary` | Bearer | Ringkasan kartu komisi per periode |
| GET    | `/api/v1/commissions/items` | Bearer | Rincian komisi |
| GET    | `/api/v1/commissions/payouts` | Bearer | Riwayat pencairan batch |
| GET    | `/api/v1/commissions/payouts/:id` | Bearer | Detail payout + item transaksi |
| GET    | `/api/v1/commissions/disputes` | Bearer | Daftar sengketa |
| POST   | `/api/v1/commissions/disputes` | Bearer | Ajukan sengketa (nomor tiket otomatis) |
| GET    | `/api/v1/dashboard/home` | Bearer | Beranda FL/OL |
| GET    | `/api/v1/dashboard/online-summary` | Bearer | Ringkasan performa online |
| GET    | `/api/v1/dashboard/target` | Bearer | Target KPI per periode |
| GET    | `/api/v1/notifications` | Bearer | Kotak masuk notifikasi |
| GET    | `/api/v1/notifications/unread-count` | Bearer | Hitungan badge belum dibaca |
| PATCH  | `/api/v1/notifications/:id/read` | Bearer | Tandai satu dibaca |
| POST   | `/api/v1/notifications/read-all` | Bearer | Tandai semua dibaca |
| POST   | `/api/v1/notifications` | Admin | Kirim notifikasi/siaran |
| POST   | `/api/v1/notifications/devices` | Bearer | Daftarkan token push perangkat |
| DELETE | `/api/v1/notifications/devices` | Bearer | Lepas token push perangkat |
| GET    | `/api/v1/training/modules` | Bearer | Daftar modul + progres |
| GET    | `/api/v1/training/modules/:id` | Bearer | Materi + soal (tanpa kunci) |
| POST   | `/api/v1/training/modules/:id/read` | Bearer | Tandai materi dibaca |
| POST   | `/api/v1/training/modules/:id/quiz-attempts` | Bearer | Kirim jawaban (dinilai server) |
| GET    | `/api/v1/training/modules/:id/quiz-attempts` | Bearer | Riwayat attempt + pembahasan |
| GET    | `/api/v1/training/agreement` | Bearer | Perjanjian aktif + penerimaan |
| POST   | `/api/v1/training/agreement/accept` | Bearer | Setujui perjanjian |
| GET    | `/api/v1/tickets` | Bearer | Daftar tiket bantuan |
| POST   | `/api/v1/tickets` | Bearer | Buat tiket (nomor otomatis) |
| GET    | `/api/v1/tickets/:id` | Bearer | Detail tiket + pesan |
| POST   | `/api/v1/tickets/:id/replies` | Bearer | Balas tiket |
| GET    | `/api/v1/help` | - | Daftar bantuan (publik) |
| GET    | `/api/v1/materials` | Bearer | Daftar materi promosi |
| GET    | `/api/v1/materials/:id/download` | Bearer | Tautan unduh materi (cek izin + kedaluwarsa) |
| GET    | `/openapi.json`       | -      | Spesifikasi OpenAPI           |
| GET    | `/docs`               | -      | Dokumentasi interaktif (Scalar) |

Contoh:

```bash
# register
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Rizky Ramadhan","email":"rizky.ramadhan@example.com","username":"rizky_ramadhan","password":"password123","phone":"0812-3456-7890"}'

# me (ganti TOKEN)
curl http://localhost:3000/api/v1/auth/me \
  -H "Authorization: Bearer TOKEN"
```

## Format Respons

Semua endpoint JSON memakai envelope general yang sama:

```json
// Sukses
{
  "success": true,
  "message": "Data berhasil dimuat.",
  "data": { "...": "..." },
  "pagination": null,
  "meta": { "timestamp": "2026-11-26T14:30:00+07:00" }
}

// Gagal
{
  "success": false,
  "message": "Validasi gagal.",
  "code": "VALIDATION_ERROR",
  "data": null,
  "pagination": null,
  "errors": { "email": ["Format email tidak valid."] },
  "meta": { "timestamp": "2026-11-26T14:30:00+07:00" }
}
```

- `success` selalu ada; `message` kalimat manusia Bahasa Indonesia.
- `data` berisi payload (objek/array) atau `null`.
- `pagination` terisi hanya di endpoint daftar (`GET .../products`,
  `GET .../stores`), selain itu `null`.
- `meta.timestamp` waktu server zona lokal.
- Respons error selalu membawa `code` mesin yang stabil untuk branching
  di klien (pesan bisa berubah, kode tidak). `errors` berisi peta
  field-ke-pesan hanya untuk error validasi, selain itu `null`.

Kode error yang dipakai: `VALIDATION_ERROR`, `UNAUTHORIZED`,
`PHONE_NOT_VERIFIED`, `ACCOUNT_SUSPENDED`, `PASSWORD_NOT_SET`, `NOT_FOUND`,
`OTP_EXPIRED`, `TOO_MANY_REQUESTS`, `CONFLICT`, `FORBIDDEN`,
`PAYLOAD_TOO_LARGE` (413 berkas/body kebesaran),
`NOTIF_GANGGUAN`/`DATABASE_GANGGUAN`/`WA_NOT_CONNECTED`/`EMAIL_GANGGUAN`
(503 dependensi hilir),
`INTERNAL_ERROR` (hanya untuk bug tak dikenal; tidak membocorkan detail).

Kontrak integrasi aplikasi selengkapnya (mapping key, alur per layar,
batas validasi): `docs/mobile-client-contract.md`.

## Modul Audit Log

Setiap hit API tercatat otomatis via hook `onResponse` (fire-and-forget,
tidak pernah menggagalkan request): method, path template, modul (dari
tag rute), aksi (ringkasan rute), status, hasil
(`success`/`client_error`/`server_error`), user + role, latensi,
request id, ip, dan user agent. Dilewati: `/health`, `/docs`,
`/openapi.json`, dan unduh berkas `GET /uploads/*`.

Aksi bisnis penting dicatat eksplisit dari service dengan aktor +
target + meta ringkas: registrasi, login (sukses/gagal), OTP,
password, KYC (aju/revisi/review/aktivasi), pengajuan profil
(aju/putus), role (beri/cabut), suspend/aktivasi, koreksi/pembatalan
penjualan, sengketa komisi, dan daftar/lepas push-token.

- `GET /api/v1/audit-logs` (khusus `mis_admin`) — telusur dengan
  filter `userId`, `module`, `outcome`, rentang `from`/`to` ISO,
  pencarian `q` (path/aksi/target), + halaman. Retensi/pembersihan
  tabel via job terpisah (belum ada).

## Modul WhatsApp & Email

Klien Baileys + SMTP hidup seproses (pengganti service edusales-notif
yang terpisah; repo lama tidak dipakai lagi). Endpoint HTTP di bawah
dikunci header `x-notif-key` (`NOTIF_KEY`), dipakai tools/ops dan debug;
alur OTP aplikasi memanggil service langsung tanpa HTTP.

- `GET /pairing` — halaman pairing publik (tanpa kunci): buka di
  browser lalu pindai QR dari aplikasi WhatsApp.
- `GET /api/v1/whatsapp/status` — koneksi tersambung/tidak + timestamp.
- `GET /api/v1/whatsapp/qr` — string QR pairing (404 bila belum ada).
- `GET /api/v1/whatsapp/qr-image` — QR sebagai PNG untuk tools
  (butuh header); untuk browser pakai `/pairing`.
- `GET /api/v1/whatsapp/groups` — grup yang diikuti (id, nama,
  deskripsi, jumlah peserta). Tanpa koneksi → 503 `WA_NOT_CONNECTED`.
- `GET /api/v1/whatsapp/groups/search/:name` — cari satu grup dari
  nama (case-insensitive, pakai cache).
- `POST /api/v1/whatsapp/send` — multipart `to`, `message`,
  `isGroup`, `file` opsional (gambar/video/audio/dokumen).
- `POST /api/v1/whatsapp/broadcast` — multipart `targets` (JSON
  array/koma), `message`, `isGroup`, `delay` ms, `file` opsional;
  target gagal dicatat tanpa menghentikan sisanya.
- `POST /api/v1/email/send` — JSON `{ to, subject, text?, html? }`
  (salah satu body wajib); tanpa `SMTP_HOST` hanya dicatat log
  (`devLogged: true`); SMTP mati → 502.

Sesi WA tersimpan di `WA_AUTH_DIR` (default `auth_info`, dibuat
otomatis); koneksi dibuka background setelah server listen, QR tampil
di log + endpoint di atas. Logout eksplisit membersihkan sesi dan
menerbitkan QR baru; putus lain reconnect backoff maks 5x.

## Modul WhatsApp & Email

> Menggantikan service terpisah **edusales-notif** (repo lama tidak
> dipakai lagi): Baileys + SMTP hidup seproses agar satu host/domain.

**WhatsApp** (prefix `/api/v1/whatsapp`, kunci `x-notif-key`):

- `GET /pairing` — halaman pairing publik (tanpa kunci): buka di
  browser lalu pindai QR dari aplikasi WhatsApp.
- `GET /status` — koneksi tersambung/tidak + timestamp.
- `GET /qr` — string QR pairing (404 bila belum ada).
- `GET /qr-image` — QR sebagai PNG untuk tools (butuh header);
  untuk browser pakai `/pairing`.
- `GET /groups` — grup yang diikuti (id, nama, deskripsi, peserta).
  Tanpa koneksi → 503 `WA_NOT_CONNECTED`.
- `GET /groups/search/:name` — satu grup dari nama (case-insensitive).
- `POST /send` — multipart `to`, `message`, `isGroup`, `file` opsional
  (gambar/video/audio/dokumen).
- `POST /broadcast` — multipart `targets`, `message`, `isGroup`,
  `delay`, `file` opsional; target gagal dicatat tanpa menghentikan
  sisanya.

Sesi tersimpan di `WA_AUTH_DIR`; koneksi dibuka background setelah
server listen (tidak menahan boot/test); QR tampil di log + endpoint.
Logout membersihkan sesi dan menerbitkan QR baru; putus lain
reconnect backoff maks 5x.

**Email** (prefix `/api/v1/email`, kunci `x-notif-key`):

- `POST /send` — JSON `{ to, subject, text?, html? }` (salah satu
  body wajib); tanpa `SMTP_HOST` hanya dicatat log (`devLogged`).

## Modul App Version

Menjawab kebutuhan splash screen (prefix `/api/v1/app-versions`):

- `GET /check?platform=&version=` (publik, tanpa login) — putuskan
  apakah APK masih didukung: `supported`, `updateRequired` (wajib
  update: di bawah minimum, atau force_update aktif),
  `updateAvailable`, plus `message` dan `storeUrl` untuk layar update.
  Versi format semver `X.Y.Z`; perbandingan numerik per segmen.
- `GET /`, `GET /:platform`, `PUT /:platform` (khusus `mis_admin`) —
  kelola kebijakan per platform: versi minimum, versi terbaru, paksa
  update, pesan, tautan toko. Minimum tidak boleh lebih baru dari
  terbaru. Tidak ada hapus: menghapus kebijakan membuat check 404.

## Role & Otorisasi (BRD W02/S01)

Role mengikuti BRD section 02: `sales_fl`, `sales_ol`, `sales_hy`,
`regional_manager`, `sales_head`, `hrd`, `mis_admin`, `finance`.
Channel (FL/OL/HY) tetap atribut operasional terpisah, bukan role.

- Master di tabel `roles`, relasi di `user_roles` (siap multi-role).
- JWT membawa klaim `roles: [...]` yang dibaca dari database saat login.
- Guard `app.requireRoles('hrd', ...)` menolak 403 `FORBIDDEN` bila user
  tidak punya satu pun role yang diizinkan (dipakai mandiri, sudah
  termasuk verifikasi token).
- User seed: admin → `mis_admin`, Rizky → `sales_fl`, Dewi → `sales_ol`.
- `PATCH /admin/users/:userId/status` menangguhkan/mengaktifkan akun;
  akun `suspended` ditolak login dan refresh dengan 403 `ACCOUNT_SUSPENDED`.
- Kelola via `/api/v1/admin/...` (khusus `mis_admin`): lihat daftar role,
  lihat role user, beri dan cabut role. Mencabut admin diri sendiri
  ditolak agar tidak terkunci keluar.
- Klaim roles dibekukan saat token diterbitkan: perubahan role berlaku
  di token berikutnya (login ulang).

Belum ada: endpoint kelola role (butuh desain admin W02), permission
granular + cakupan wilayah, dan revokasi sesi (N04).

## Login Google

Alurnya (dipakai aplikasi mobile nanti):

1. Aplikasi membuka login Google dan mendapatkan **ID token** dari Google.
2. Aplikasi mengirimnya ke API:
   ```bash
   curl -X POST http://localhost:3000/api/v1/auth/google \
     -H "Content-Type: application/json" \
     -d '{"idToken":"ID_TOKEN_DARI_GOOGLE"}'
   ```
3. API memverifikasi token ke Google (tanda tangan, kedaluwarsa, audience
   `GOOGLE_CLIENT_ID`), lalu:
   - kalau akun Google sudah tertaut → pakai user yang ada;
   - kalau email sudah terdaftar password → tautkan otomatis;
   - kalau belum ada → buatkan user baru (tanpa password).
4. API membalas `{ user, token }` JWT seperti login biasa.

User OAuth tidak punya password: login password untuk akun itu ditolak
401 dengan pesan yang jelas. Tautan tersimpan di tabel `oauth_accounts`.

## OTP WhatsApp + Email

OTP dikirim dua kanal seproses (tanpa service terpisah): WhatsApp
(Baileys, sesi di `WA_AUTH_DIR`) dan email (SMTP nodemailer):

1. `POST /api/v1/auth/register` dengan `phone` → user dibuat tanpa token
   (`token: null`), OTP dikirim ke WA.
   Nomor HP unik; duplikat ditolak 409 — kecuali daftar ulang kontak
   yang sama selagi belum terverifikasi (kirim ulang OTP, 200).
2. `POST /api/v1/auth/register/identifier` — versi ringkas aplikasi:
   `{ identifier, password }`, username otomatis. Pendaftar HP seperti
   di atas (OTP WA); pendaftar email menerima OTP email dan token
   ditahan sampai terverifikasi, lalu wajib melengkapi HP
   terverifikasi sebelum KYC.
3. `POST /api/v1/auth/verify-otp` dengan HP atau identifier + kode →
   HP terverifikasi, balas user + token seperti login.
   `POST /api/v1/auth/verify-email-otp` padanannya untuk OTP email.
4. `POST /api/v1/auth/resend-otp` dengan HP atau identifier → kode baru
   lewat kanal yang sesuai (cooldown 60 detik per kanal).
5. Login diblokir 403 `PHONE_NOT_VERIFIED` selama belum verifikasi;
   akun `suspended` diblokir 403 `ACCOUNT_SUSPENDED`.
6. User Google (tanpa HP): login Google → `POST /auth/phone` untuk
   mendaftarkan nomor + terima OTP → `verify-otp` seperti biasa.

Alur lupa password (identifier = email atau HP, cerminan aplikasi):

1. `POST /auth/forgot-password` → OTP dikirim lewat kanal sesuai
   identifier; respons `{ channel: 'email'|'whatsapp', destination }`
   tersamar untuk judul layar aplikasi.
2. `POST /auth/verify-reset-otp` → balas token reset JWT 15 menit.
3. `POST /auth/reset-password` dengan token + password baru (alias
   `password` ala aplikasi diterima).
4. Token reset tidak bisa dipakai sebagai token login (ditolak 401).

Aturan: kode berlaku 10 menit, salah 5 kali mengunci (minta kode baru),
kode disimpan sebagai hash. Respons user membawa `phone`, `phoneVerified`
(jujur: false bila belum ada/terverifikasi HP), dan `needsPhone`.
Gagal kirim membatalkan OTP otomatis sehingga kirim ulang tidak
terjegal cooldown. WA belum pairing → 503 `WA_NOT_CONNECTED`;
SMTP mati → 503 (`EMAIL_GANGGUAN` untuk OTP, `502` untuk endpoint
langsung); tanpa `SMTP_HOST`, email hanya dicatat log (dev).
Saat development, kode OTP juga tampil di log server agar bisa dicoba
tanpa kanal asli.

Sesi: `GET /api/v1/auth/session` merakit `{ user, roles, account,
registration, channel(+label), region(+label), salesCode }` untuk routing
`/fl /ol /hy /status /channel` aplikasi. `POST /api/v1/auth/refresh`
menerbitkan token baru dari sesi valid (role terkini). Logout =
client-side (hapus token) + lepas push token perangkat.

## Modul Account

Menjawab kebutuhan layar Akun di aplikasi (prefix `/api/v1/account`,
semua perlu login):

- `GET /profile` — profil sales lengkap + pengajuan pending bila ada.
  404 bila user belum punya profil (profil dibuat HRD/backoffice).
- `PATCH /profile` — ajukan ubah kontak dan/atau rekening. Body wajib
  `clientRequestId` (idempotency: kirim ulang id sama = hasil sama,
  id milik orang lain = 409) dan minimal satu perubahan. Hanya boleh
  satu pengajuan pending per user.
- `GET /change-requests` + `POST /change-requests/:id/review` (khusus
  `hrd`/`mis_admin`) — antrean dan putusan HRD. Approved menerapkan
  kontak (HP ikut terverifikasi), rekening + `verified` (M45), dan
  alamat; rejected menutup dengan catatan.
- `POST /deletion-requests` — ajukan hapus akun (alasan + catatan ≤
  300, idempotent per `clientRequestId`, satu pending per user).
  `GET /deletion-requests` + `POST /deletion-requests/:id/review`
  (khusus `hrd`/`mis_admin`) — antrean dan putusan HRD. Approved
  menandai profil `deleted` (login/refresh ditolak 403
  `ACCOUNT_DELETED`); rejected menutup dengan catatan.
- `POST /change-password` — ubah password; password baru harus beda
  (alias `current`/`password` ala aplikasi diterima).
  Akun Google tanpa password ditolak 400 `PASSWORD_NOT_SET`.
- `GET` + `PUT /notification-prefs` — tiga saklar boolean
  (`review`, `revision`, `announcement`), default semua true.

## Modul Katalog & Toko

Menjawab kebutuhan layar Katalog dan Toko di aplikasi (semua perlu login):

**Katalog** (`/api/v1/catalog`, read-only):

- `GET /products` — daftar produk aktif; query `q` (nama/tagline/
  brand/sku/ringkasan), `category` (herbal/kosmetik/suplemen/
  kesehatan), `brand`, `sort` (recent/name/price_asc/price_desc),
  `page`, `per_page`. Ringkasan memuat `summary` untuk kartu aplikasi.
- `GET /products/brands` — brand unik produk aktif, terurut.
- `GET /products/:id` — detail lengkap (manfaat, spesifikasi,
  syarat). 404 untuk produk nonaktif.

**Toko** (`/api/v1/stores`):

- Cakupan otomatis: sales (`sales_*`) hanya melihat toko miliknya,
  staf (role lain, mis. `mis_admin`) melihat semua. Di luar cakupan
  dibalas 404.
- `GET /` — daftar + `pagination`; query `q` (nama/wilayah/digit
  HP), `status` (active/followup/inactive/all), `region`, `sort`
  (recent/name/sales), `page`, `per_page`.
- `GET /regions` — wilayah unik dalam cakupan (untuk filter aplikasi).
- `GET /duplicates?name=&phone=&region=[&excludeId=]` — kandidat
  duplikat (nomor sama atau nama mirip di wilayah sama); hanya
  peringatan, tidak memblokir.
- `POST /` — tambah toko; wajib `clientRequestId` (kirim ulang id
  sama = 200 tanpa duplikat, id milik orang lain = 409), `location`
  GPS wajib sebagai bukti, `photoUrl` opsional (URL). Respons
  membawa detail + `created` + kandidat `duplicates`.
- `GET /:id` — detail (PIC, WhatsApp, relasi sales, riwayat
  kunjungan/penjualan — masih kosong sampai modul berikutnya).
- `PUT /:id` — ubah penuh; `photoUrl` kosong = foto dipertahankan,
  `reason` diterima tapi diabaikan sampai alur review tersedia.

## Upload File

Satu endpoint untuk semua modul: `POST /api/v1/uploads` (perlu login).
Kirim `multipart/form-data` dengan field `file` (biner) dan `folder`
(`stores|visits|sales|online|tickets|kyc|materials`). Foto
(jpg/png/webp/heic, cerminan pemilih berkas aplikasi) maksimal 5 MB;
video mp4/mov maksimal 50 MB dan hanya untuk `online|tickets`.

File disimpan di `uploads/<folder>/<uuid>.<ext>` (nama acak, bukan nama
asli user) dan respons membawa URL penuhnya, misal
`http://localhost:3000/uploads/visits/<uuid>.jpg` — URL inilah yang
disimpan modul lain di database. File disajikan read-only di `/uploads/*`
(tanpa login). Basis URL ikut host request, atau dikunci lewat env
`PUBLIC_BASE_URL` (wajib di production di belakang proxy/CDN).

```bash
curl -X POST http://localhost:3000/api/v1/uploads \
  -H "Authorization: Bearer <TOKEN>" \
  -F "folder=visits" \
  -F "file=@bukti.jpg;type=image/jpeg"
```

## Modul Kunjungan

Menjawab kebutuhan layar Kunjungan (prefix `/api/v1/visits`, perlu login):

- `POST /` — kirim hasil kunjungan. Wajib `clientRequestId`
  (idempotent), `storeId` dalam cakupan, `at` (tidak boleh masa depan),
  `location` GPS, `result`, dan `photos` 1-5 URL hasil upload.
  `revisionOf` menjadikan kiriman versi baru, hanya bila induknya
  `needs_revision` (409 bila bukan). Status awal selalu `submitted`;
  counter dan tanggal terakhir toko ikut tercatat.
- `GET /` — riwayat + `pagination`, terbaru dulu; query `status`,
  `period` (all/7d/30d), `storeId`, dan `salesId` (khusus staf).
  Sales hanya melihat miliknya sendiri.
- `GET /:id` — detail (toko, GPS, foto, `revisionReason`) plus
  `history` rantai versi sebelumnya.

## Modul Penjualan

Menjawab kebutuhan layar Penjualan (prefix `/api/v1/sales`, perlu login):

- `POST /` — catat transaksi yang sudah terjadi. Wajib `clientRequestId`
  (idempotent), `storeId` dalam cakupan, `at`, `reference` (nota ganda
  case-insensitive hanya peringatan `duplicateReference`, tidak
  memblokir), `items` 1-20 (produk harus aktif; nama+satuan
  di-snapshot), `evidence` 1-5 URL upload. `activityId` opsional
  mengait ke kunjungan (M30), `revisionOf` membuat versi baru hanya
  bila induknya `needs_revision` (409 bila bukan). Total dihitung
  server; tanpa GPS. Status awal `submitted`; `sales_total` toko belum
  berubah (hanya tervalidasi yang dihitung, validasi di modul review
  menyusul).
- `GET /` — riwayat + `pagination`, terbaru dulu; query `q` (referensi/
  pelanggan), `status`, `period`, `storeId`, `salesId` (khusus staf).
  Respons membawa `validatedTotal` (jumlah total tervalidasi sesuai
  filter) untuk kartu total aplikasi.
- `GET /:id` — detail (item + diskon per baris, bukti, `timeline`
  aktor+waktu+alasan, `pendingRequest` bila ada pengajuan menunggu).
  Pengajuan membawa `saleId` + `type` (= `kind`) ala aplikasi.
- `POST /:id/correction` — ajukan koreksi: `sections` (items/price/
  reference/date/customer), `proposed`, `reason` min 10, bukti wajib.
- `POST /:id/cancellation` — ajukan pembatalan: `reason` + bukti wajib.
  Koreksi/batal hanya untuk penjualan tervalidasi milik sendiri,
  idempotent, dan satu pending per penjualan.

## Modul Onboarding/KYC

Menjawab kebutuhan layar pendaftaran (prefix `/api/v1/onboarding`,
perlu login, milik sendiri kecuali antrean/review khusus HRD):

- `POST /channel` — simpan pilihan channel (FL/OL/HY) + wilayah (slug
  master `GET /api/v1/regions`, publik); menimpa pilihan lama.
- `POST /kyc` — ajukan verifikasi: nama, NIK 16 digit (unik),
  alamat, foto KTP + selfie (URL upload), rekening. HP wajib
  terverifikasi dulu (403 bila belum). Satu pengajuan per user,
  idempotent. Status awal `submitted`.
- `GET /status` — status, waktu pengajuan, catatan HRD, channel/wilayah
  pilihan, dan checklist (data diri, KTP, selfie, rekening mengikuti
  bagian bermasalah; training + perjanjian menunggu modulnya).
- `GET /revision` — info form perbaikan: bagian yang diminta,
  masalahnya, riwayat versi, dan nilai sebelumnya (tanpa foto).
  Hanya saat `needs_revision`.
- `POST /revision` — kirim ulang: hanya bagian yang diminta, foto
  wajib upload ulang, versi +1, status kembali `submitted`.
- `GET /applications` + `POST /applications/:userId/review` (khusus
  `hrd`/`mis_admin`) — antrean dan putusan (`under_review` |
  `needs_revision` + `fixSections` | `approved` | `rejected`).
  Approved mengaktivasi: profil resmi, role `sales_*`, kode sales
  (`EDU-`/`D-OL-`), salin nama/alamat KYC, rekening terverifikasi.

## Modul Follow-up

Menjawab kebutuhan layar Jadwal Follow-up (prefix `/api/v1/follow-ups`):

- `POST /` — buat jadwal: toko dalam cakupan, waktu, pengingat
  (0/15/60/1440 menit), catatan, opsional kait kunjungan + id
  notifikasi lokal. `clientRequestId` opsional (dibuatkan server bila
  absen); idempotent bila dikirim.
- `GET /` — daftar + `pagination`, jadwal terdekat dulu; query `q`
  (toko/wilayah/catatan), `status`, `storeId`, `salesId` (staf).
  Status `overdue` dihitung (jadwal lewat), bukan disimpan.
- `GET /:id` — detail satu jadwal. `PATCH /:id` — jadwal ulang,
  catatan, pengingat, toko, status (selesai mengisi `completedAt`).

## Modul Aktivitas Digital

Menjawab kebutuhan sales online (prefix `/api/v1/online-activities`):

- `POST /` — ajukan aktivitas: jenis (posting/live/ads/chat/
  marketplace), platform sesuai jenis, produk aktif wajib, waktu,
  deskripsi maks 200, isian khusus jenis (validasi angka/tautan/
  pilihan), bukti 1-5 berkas total 50 MB (URL upload), `revisionOf`
  hanya bila induknya `needs_revision` (409 bila bukan). Judul dibuat
  server ("Jenis – Nama Produk"). Idempotent.
- `GET /` — riwayat + `pagination`; query `q`, `type`, `status`,
  `period`, `salesId` (staf).
- `GET /:id` — detail (label jenis, produk, info + isian khusus
  berlabel manusiawi, bukti, timeline, versi). `metrics` kartu Performa
  diisi dari isian angka sales (durasi/penonton, biaya/leads,
  pelanggan); kosong untuk posting/marketplace.

## Toko Lengkap

Tambahan modul toko untuk layar detail:

- `GET /stores/:id/activities` — riwayat aktivitas (gabungan
  kunjungan + penjualan, terbaru dulu) + `pagination`; query `kind`,
  `group` (processing/needs_revision/done/closed), `period`,
  `q` (catatan). Draf penjualan selalu dikecualikan.
- `POST /stores/:id/edit-request` — ajukan perubahan data (nilai
  lengkap + alasan wajib), idempotent, satu pending per toko.
- `GET /stores/:id` kini mengisi `activities` (5 terbaru),
  `pendingEditRequest`, dan `relationship.lastSaleAt`.

## Modul Komisi

Menjawab kebutuhan layar Komisi & Penghasilan (prefix
`/api/v1/commissions`, perlu login):

- `GET /summary?period=YYYY-MM` — kartu estimasi, disetujui, telah
  cair, dan tanggal payout berikut. Estimasi = estimasi + memenuhi
  syarat; disetujui = disetujui + terjadwal; cair = dibayar.
- `GET /items` — rincian + `pagination`; query `q` (referensi/sumber/
  produk/skema), `status`, `period`, `salesId` (staf).
- `GET /payouts` — riwayat batch pencairan finance (bukan withdraw
  manual); rekening selalu disamarkan.
- `GET /payouts/:id` — detail (bruto, PPh, admin, netto, bank,
  referensi transfer, alasan gagal) + item transaksi (`?include=none`
  untuk tanpa item).
- `GET /disputes` + `POST /disputes` — daftar dan ajukan sengketa
  (kategori, referensi, penjelasan, ekspektasi nominal opsional).
  Nomor tiket `DSP-YYYYMM-XXX` dibuat server, idempotent.

Item komisi dibuat job finance dari transaksi tervalidasi (menyusul);
API membaca snapshot-nya. Hanya rekening terverifikasi yang dipakai
payout (status verifikasi tampil di profil; perubahan rekening lewat
`PATCH /account/profile`).

## Modul Dashboard

Menjawab kebutuhan beranda dan target (prefix `/api/v1/dashboard`):

- `GET /home?channel=FL|OL` — beranda sesuai channel (default ikut
  profil; HY memakai FL sampai memilih mode). FL: kode sales,
  badge notifikasi, kunjungan hari ini, toko aktif, persen target,
  estimasi komisi belum cair, 5 aktivitas terbaru. OL: ringkasan +
  3 aktivitas terbaru.
- `GET /online-summary` — total, disetujui, dalam review, ditolak,
  sebaran jenis, target + persen, tren vs bulan lalu.
- `GET /target?channel&period=YYYY-MM` — metrik KPI + persen total
  (rata-rata per metrik), sisa hari, breakdown jenis promosi (OL).

## Modul Notifikasi

Menjawab kebutuhan pusat notifikasi (prefix `/api/v1/notifications`):

- `GET /` — kotak masuk (personal + siaran channel cocok/ALL),
  terbaru dulu; query `category`, `channel`, halaman.
- `GET /unread-count` — hitungan badge belum dibaca.
- `PATCH /:id/read` — tandai satu dibaca (status baca siaran
  per user). `POST /read-all` — tandai semua dibaca.
- `POST /` (khusus `mis_admin`) — kirim personal (`salesId`) atau
  siaran (`channel`).
- `POST /devices` — daftarkan Expo Push Token dari aplikasi
  (`pushToken`, `platform` android/ios/web opsional); idempotent
  (daftar ulang = 200), token pindah pemilik bila didaftarkan
  user lain. `DELETE /devices` — lepas token milik sendiri
  (logout); idempotent (`removed` false bila bukan miliknya);
  token boleh lewat body atau query `?pushToken=`.

## Modul Training

Menjawab kebutuhan Training Center (prefix `/api/v1/training`):

- `GET /modules?category=` — daftar modul aktif + progres milik
  sendiri (status, materi dibaca, attempt terbaik/terakhir).
- `GET /modules/:id` — materi (section + bullets) + soal kuis
  **tanpa kunci jawaban** + progres.
- `POST /modules/:id/read` — tandai materi dibaca (idempotent).
- `POST /modules/:id/quiz-attempts` — kirim jawaban sejumlah soal;
  dinilai server (best terbaru menang saat seri, lulus bila skor ≥
  passing); respons membawa nilai + pembahasan per soal.
- `GET /modules/:id/quiz-attempts` — 20 attempt terbaru + pembahasan
  (untuk memutar ulang layar hasil). Kode bukti perjanjian retry
  otomatis bila tabrakan.
- `GET /agreement` — perjanjian aktif + klausul + penerimaan milik
  sendiri (bila sudah setuju).
- `POST /agreement/accept` — setujui versi aktif; idempotent;
  kode bukti `AGR-YYYY-XXXX` unik; nama + kode sales dari profil.

## Modul Tiket

Menjawab kebutuhan Tiket Bantuan (prefix `/api/v1/tickets`):

- `POST /` — buat tiket (kategori, judul, penjelasan, lampiran URL
  opsional); nomor `TKT-YYYYMM-XXX` dibuat server, idempotent.
- `GET /` — daftar + `pagination`; query `q`, `status`, `salesId`
  (staf); ringkasan memuat `description` untuk kartu aplikasi.
  `GET /:id` — detail + pesan (id atau nomor tiket).
- `POST /:id/replies` — balas tiket; pengirim ikut role (sales vs
  Tim Support). Tiket tertutup ditolak; balasan sales membuka ulang
  yang selesai; balasan support meminta balasan.

## Modul Help & Materials

- `GET /api/v1/help` — **publik tanpa login**: FAQ + panduan;
  query `q`, `category`, `channel` (FL/OL/HY). Konten dikelola
  admin tanpa rilis aplikasi.
- `GET /api/v1/materials` (perlu login) — materi promosi resmi;
  query `q`, `kind`, `category`, `format`, `hideExpired`, `sort`,
  halaman. Respons membawa `fileUrl` (unduh langsung), izin
  unduh/bagi, dan penanda kedaluwarsa/baru (zona Jakarta).
  Materi kedaluwarsa tetap tampil kecuali `hideExpired=true`.
- `GET /api/v1/materials/:id/download` (perlu login) — tautan unduh
  resmi; menegakkan `canDownload` + kedaluwarsa di server (403 bila
  melanggar). Pencarian bantuan mencakup label FAQ/panduan.

## Cara menambah modul baru

1. Buat folder `src/modules/<nama>/` berisi `<nama>.schemas.ts`, `<nama>.service.ts`, `<nama>.routes.ts` (tirukan modul `auth`).
2. Daftarkan di `src/app.ts`: `await app.register(<nama>Routes, { prefix: '/api/v1/<nama>' })`.
3. Rute otomatis masuk dokumentasi `/docs` selama memakai schema zod.
4. Tambah test di `tests/<nama>.test.ts`.

Rute yang butuh login: tambah `onRequest: [app.authenticate]` dan `security: [{ bearerAuth: [] }]` di schema (lihat `GET /me`).

## Database (PostgreSQL)

Aplikasi memakai Postgres lokal lewat library `pg` (SQL murni, tanpa ORM).
Skema dikelola sebagai file SQL di `db/migrations/`, dijalankan berurutan
dan dicatat di tabel `schema_migrations` agar tidak jalan dua kali.

Filosofi skema: database longgar, API yang menegakkan aturan. Satu-satunya
constraint adalah PRIMARY KEY (identitas baris) dan UNIQUE (anti duplikat);
tanpa FOREIGN KEY dan tanpa NOT NULL (kecuali bawaan PK). Validasi
kelengkapan ada di API (zod). Konsekuensinya: hapus data manual via SQL
harus urut child-dulu (tidak ada CASCADE otomatis).

Konvensi penamaan: primary key selalu `<singular>_id` bertipe
`VARCHAR(36)` (contoh: tabel `users` -> kolom `user_id`), nilainya UUID
yang dibuat aplikasi. Ikuti pola yang sama untuk tabel baru: PK wajib
`VARCHAR(n)`, bukan TEXT. Kolom ID non-PK (acuan longgar antar tabel)
juga `VARCHAR` mengikuti panjang PK yang diacu (`VARCHAR(36)` untuk id
UUID, `VARCHAR(32)` untuk kode role, `VARCHAR(100)` untuk
`client_request_id`/`ref_id`, `VARCHAR(200)` untuk id notifikasi lokal,
`VARCHAR(255)` untuk id user provider OAuth, `VARCHAR(30)` untuk kode
sales); relasi tetap ditegakkan API, tanpa FOREIGN KEY di database.
Kolom konten bebas (nama, alamat, catatan, URL) tetap TEXT.

Performa query: daftar memakai `COUNT(*)` + `LIMIT/OFFSET` dalam dua
query, tidak pernah N+1 (tanpa query per baris di loop); JOIN agregat
dipakai untuk hitungan anak; `ORDER BY` dari allowlist; semua nilai
user lewat placeholder `$n`. Tiap tabel punya INDEX di kolom yang
sering difilter/diurut (lihat file migrasi).

Setup awal (cukup sekali):

```sql
-- jalankan sebagai superuser (misal user postgres)
CREATE ROLE edusales WITH LOGIN PASSWORD 'ISI_PASSWORD_KUAT';
CREATE DATABASE edusales OWNER edusales;
```

```bash
# 1. isi password di .env
DATABASE_URL=postgresql://edusales:ISI_PASSWORD@localhost:5432/edusales

# 2. jalankan migrasi + seed sekaligus (bikin tabel + user, role,
#    produk, dan toko awal)
npm run db:setup

# 3. jalankan server — data user kini tersimpan permanen
npm run dev
```

Akun seed (development saja, bisa login langsung):

| Email              | Password    |
| ------------------ | ----------- |
| admin@edusales.id  | Admin12345  |
| rizky.ramadhan@example.com | password123 |
| olivia.putri@example.com | password123 |

Seed juga mengisi 8 role master (admin = `mis_admin`, Rizky =
`sales_fl`, Olivia = `sales_ol`), 10 produk aktif, 3 toko milik
Rizky, 4 kunjungan contoh (termasuk satu rantai revisi v3 → v4),
3 penjualan contoh, KYC Rizky (approved), 2 jadwal follow-up,
2 aktivitas digital milik Olivia, komisi + 2 payout + 1 sengketa,
target KPI November 2026, 3 notifikasi contoh, 3 modul training +
perjanjian v1.2, 2 tiket contoh, 24 entri bantuan, dan 14 materi.

Menambah tabel baru: buat file `db/migrations/024_nama.sql` berisi
`CREATE TABLE ...`, lalu `npm run db:migrate`.

Catatan: tests (`npm test`) menyuntik `InMemoryAuthUserRepository` agar
cepat dan tidak butuh database. Aplikasi yang jalan (`dev`/`start`)
selalu memakai Postgres (`PgAuthUserRepository`).

## Environment

Lihat `.env.example`. `JWT_SECRET` wajib minimal 16 karakter, `JWT_EXPIRES_IN` format jsonwebtoken (`7d`, `12h`, ...), `DATABASE_URL` wajib URL Postgres yang valid, `GOOGLE_CLIENT_ID` wajib client ID Web dari Google Cloud Console,
`NOTIF_KEY` untuk endpoint WhatsApp/email, `WA_AUTH_DIR` sesi Baileys, `SMTP_*` opsional (kosong = dev-log),
`UPLOAD_DIR` folder upload (default `uploads`), dan `PUBLIC_BASE_URL`
opsional untuk mengunci host URL file.
