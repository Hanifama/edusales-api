# Peta Screen → Endpoint API (Tim Mobile)

Panduan wiring `edusales-app` ke `edusales-api`: tiap screen memanggil
endpoint apa, kapan, dan dengan data apa. Detail kontrak field/error
lengkap ada di [mobile-client-contract.md](./mobile-client-contract.md)
dan Scalar UI `/docs` saat server jalan.

- Basis URL: `http://HOST:PORT` (dev) → semua path di bawah berprefix
  `/api/v1` kecuali disebut lain.
- `[PUBLIK]` = tanpa token. `[BEARER]` = header
  `Authorization: Bearer <JWT>`.
- Semua respons sukses: `{ status, message, data }`; error:
  `{ status, code, message }`. `data` list memakai filter query +
  halaman sesuai `/docs`.
- `clientRequestId`: string unik (UUID) wajib di tiap POST
  pembuatan/pengajuan agar retry aman (double-tap / timeout):
  request sama mengembalikan hasil semula (`200`, bukan duplikat).
- Flow di bawah berlaku untuk varian FL/OL/HY sekaligus kecuali
  disebut beda; ganti prefix rute `/fl|/ol|/hy` saja.

## 0. Splash, sesi, dan interceptor global

`src/app/index.tsx` (SplashScreen + `useSession` + `homeRouteFor`).

1. `[PUBLIK]` `GET /api/v1/app-versions/check?platform=android|ios&version=X.Y.Z`
   (`version` dari `expo-application`, format semver).
   - `supported: false` → layar blokir + tombol ke `storeUrl`.
   - `updateRequired: true` → layar wajib update (blokir).
   - `updateAvailable: true` saja → banner opsional.
2. Bila ada token: `[BEARER]` `GET /api/v1/auth/session` →
   `{ user, roles, account, registration, channel, ... }`,
   petakan ke rute (`homeRouteFor` yang sudah ada):
   `account/registration/channel` → `/login`, `/channel`,
   `/status`, `/fl`, `/ol`, `/hy`. Selalu `200`.
3. Interceptor `apiClient`: tiap `401` kedaluwarsa → `[BEARER]`
   `POST /api/v1/auth/refresh` → ulangi request semula dengan
   token baru. Bila refresh ikut `401/403` → logout ke `/login`.
4. Saat login sukses (background): `[BEARER]`
   `POST /api/v1/notifications/devices`
   `{ pushToken, platform: android|ios }` (`201` baru / `200`
   sudah ada). Saat logout: `[BEARER]`
   `DELETE /api/v1/notifications/devices` `{ pushToken }`
   lalu hapus token lokal.
5. Badge lonceng di semua header beranda: `[BEARER]`
   `GET /api/v1/notifications/unread-count` → angka badge.

## 1. Auth (`src/app/(auth)/`)

### Login — `login.tsx`

- `[PUBLIK]` `POST /api/v1/auth/login`
  `{ identifier, password }` → `{ user, token }`.
  - `403 PHONE_NOT_VERIFIED` → lempar ke Otp (mode registrasi)
    dengan identifier yang sama.
  - `403 ACCOUNT_SUSPENDED` → tampilkan pesan + arahan hubungi HRD.
- Tombol Google: tukar sesi Google jadi `idToken` (minta dengan
  Web Client ID) → `[PUBLIK]` `POST /api/v1/auth/google`
  `{ idToken }` → `{ user, token }` seperti login biasa.
  - `needsPhone: true` → arahkan ke Lengkapi HP (di bawah),
    bukan langsung beranda.

### Register — `register.tsx`

- `[PUBLIK]` `POST /api/v1/auth/register/identifier`
  `{ identifier, password }`.
  - Identifier HP → OTP WhatsApp; `token: null` → ke Otp.
  - Identifier email → saat ini `400 EMAIL_OTP_DISABLED`
    (kanal OTP email nonaktif). Arahkan pendaftar memakai
    nomor HP. Jangan tawarkan jalur email sampai diumumkan aktif.
  - Daftar ulang kontak sama yang belum terverifikasi = kirim
    ulang OTP (`200`), bukan error; hormati cooldown (`429`).

### OTP — `otp.tsx` (3 mode, 1 komponen)

- Mode registrasi: `[PUBLIK]` `POST /api/v1/auth/verify-otp`
  `{ phone }` ATAU `{ identifier }` + `{ code }` → `{ user, token }`.
- Tombol kirim ulang: `[PUBLIK]` `POST /api/v1/auth/resend-otp`
  dengan identifier yang sama (cooldown 60 dtk → `429`).
- Mode reset password: `[PUBLIK]`
  `POST /api/v1/auth/verify-reset-otp` `{ identifier, code }` →
  `{ resetToken }` (15 menit) → teruskan ke NewPassword.
- Aturan: 6 digit, TTL 10 menit (`410 OTP_EXPIRED` bila basi),
  kunci setelah 5x salah (minta kode baru).

### Lupa password — `forgot-password.tsx` → `new-password.tsx`

- `[PUBLIK]` `POST /api/v1/auth/forgot-password` `{ identifier }`
  → `{ channel, destination }` tersamar. Judul layar OTP memakai
  info ini. Catatan: identifier email saat ini ditolak `400`
  (hanya HP); cooldown 60 dtk.
- `[PUBLIK]` `POST /api/v1/auth/reset-password`
  `{ token: resetToken, newPassword }` (alias `password` diterima)
  → ke `password-changed.tsx` (statis).

### Lengkapi HP (screen baru saat wiring, sebelum KYC)

- `[BEARER]` `POST /api/v1/auth/phone` `{ phone }` → OTP WA →
  verifikasi via `verify-otp` seperti mode registrasi.
- Dipakai: akun Google dan pendaftar yang `needsPhone: true`.

### Tanpa endpoint (statis)

- `(auth)/verified.tsx`, `(auth)/password-changed.tsx`: murni UI.

## 2. Onboarding (`src/app/(onboarding)/`)

### Channel — `channel.tsx`

- `[PUBLIK]` `GET /api/v1/regions` → dropdown 11 wilayah
  (`value` = slug, `label` = nama).
- `[BEARER]` `POST /api/v1/onboarding/channel`
  `{ channel: FL|OL|HY, region: slug }` (menimpa pilihan lama).
  - `404` = slug wilayah di luar master; `400` = channel tak dikenal.

### KYC — `kyc.tsx`

- Upload dulu tiap foto: `[BEARER]` `POST /api/v1/uploads`
  multipart `file` + `folder=kyc` → pakai URL hasilnya.
  (Foto jpg/png/webp/heic ≤ 5 MB.)
- `[BEARER]` `POST /api/v1/onboarding/kyc`
  `{ clientRequestId, fullName, nik, address, ktpPhoto, selfiePhoto,
  bankName, accountNumber, accountHolder }`.
  - `403 PHONE_NOT_VERIFIED` = HP belum terverifikasi (wajib).
  - Satu pengajuan per user; kirim ulang = revisi (di bawah).

### Status — `status.tsx`

- `[BEARER]` `GET /api/v1/onboarding/status` → status,
  catatan HRD, channel/wilayah, checklist 6 item. Polling/manual
  refresh untuk tahu hasil review HRD.

### Revisi — `revision.tsx` (hanya saat `needs_revision`)

- `[BEARER]` `GET /api/v1/onboarding/revision` → bagian yang
  diminta, masalah per bagian, riwayat versi, nilai sebelumnya
  (tanpa foto).
- `[BEARER]` `POST /api/v1/onboarding/revision`
  `{ clientRequestId, ...hanya bagian yang diminta }`; foto wajib
  upload ulang via `/uploads` (folder `kyc`); versi +1 otomatis.

### Aktivasi — `activation.tsx`

- `[BEARER]` `GET /api/v1/account/profile` → kode sales,
  channel, wilayah, rekening + status verifikasi, dan pengajuan
  pending (bila ada).

## 3. Beranda, target, notifikasi

### Beranda — `(tabs)/index.tsx` (FL/OL/HY)

- `[BEARER]` `GET /api/v1/dashboard/home` → metrik + aktivitas
  terbaru + estimasi komisi (channel ikut profil; HY memakai FL).
- Khusus OL, tambah: `[BEARER]`
  `GET /api/v1/dashboard/online-summary` → kartu performa
  (total/disetujui/dalam-review/ditolak + tren; draf dikecualikan).
- Ikon lonceng: `GET /api/v1/notifications/unread-count` (poin 0.5).

### Target — `target.tsx` (FL/OL/HY)

- `[BEARER]` `GET /api/v1/dashboard/target?period=YYYY-MM` →
  target vs realisasi per metrik (+ breakdown per jenis untuk OL).

### Notifikasi — `notifications.tsx` (FL/OL/HY)

- `[BEARER]` `GET /api/v1/notifications` (filter
  kategori/channel) → personal + siaran channel, terbaru dulu.
- Tap item: `[BEARER]` `PATCH /api/v1/notifications/:id/read`.
- Tombol "tandai semua": `[BEARER]`
  `POST /api/v1/notifications/read-all`.

## 4. Komisi — `(tabs)/commissions.tsx` + turunannya

- `[BEARER]` `GET /api/v1/commissions/summary?period=YYYY-MM` →
  kartu estimasi + disetujui + telah cair (`paidTotal` per
  periode, bukan kumulatif). Khusus OL `manual_admin`:
  estimasi `0` = tampilkan "Menunggu Penetapan".
- `[BEARER]` `GET /api/v1/commissions/items?period=` → rincian
  transaksi penyusun komisi + status.
- `[BEARER]` `GET /api/v1/commissions/payouts?period=` → riwayat
  batch payout (bruto-pajak-admin-netto).
- `[BEARER]` `GET /api/v1/commissions/disputes` → sengketa milik
  sales + status penanganan admin.
- `commissions/dispute.tsx`: `[BEARER]`
  `POST /api/v1/commissions/disputes` `{ clientRequestId, ... }` →
  nomor tiket `DSP-` berurutan.
- `commissions/payout/[payoutId].tsx`: `[BEARER]`
  `GET /api/v1/commissions/payouts/:id` → rincian batch + item +
  rekening tujuan tersamar.

## 5. Toko — `stores/` (FL/HY)

- `(tabs)/stores.tsx`: `[BEARER]` `GET /api/v1/stores?q=&region=&status=`
  (milik sales) + `[BEARER]` `GET /api/v1/stores/regions` untuk
  opsi filter wilayah.
- `stores/new.tsx`: saat isi nama/nomor, cek `[BEARER]`
  `GET /api/v1/stores/duplicates?name=&phone=` → tampilkan
  kandidat sebagai peringatan (tidak memblokir). Upload foto
  (`folder=stores`) lalu `[BEARER]` `POST /api/v1/stores`
  `{ clientRequestId, ... }` → respons juga membawa kandidat
  duplikat sebagai peringatan.
- `stores/[storeId].tsx`: `[BEARER]` `GET /api/v1/stores/:id` →
  profil, relasi sales, pengajuan pending, 5 aktivitas terbaru.
  Tab riwayat: `[BEARER]`
  `GET /api/v1/stores/:id/activities?kind=&group=&period=&q=`
  (gabungan kunjungan + penjualan, terbaru dulu).
- `stores/edit.tsx`: `[BEARER]`
  `POST /api/v1/stores/:id/edit-request` `{ clientRequestId, ... }`
  (satu pending per toko; berlaku setelah direview).

## 6. Kunjungan — `visits/` (FL/HY)

- `(tabs)/visits.tsx`: `[BEARER]`
  `GET /api/v1/visits?status=&period=&storeId=` → riwayat
  kunjungan dalam cakupan.
- `visits/new.tsx`: upload foto bukti (`folder=visits`, 1–5 foto)
  lalu `[BEARER]` `POST /api/v1/visits`
  `{ clientRequestId, storeId, gps..., photoUrls, ... }`.
  GPS wajib; `revisionOf` hanya bila induk `needs_revision`.
- `visits/[visitId].tsx`: `[BEARER]` `GET /api/v1/visits/:id` →
  hasil, foto bukti, alasan revisi, riwayat versi.

## 7. Penjualan — `sales/` (FL/HY; OL tidak punya)

Catatan: tab `(tabs)/sales.tsx` milik OL/HY adalah **katalog**
(bagian 9), bukan daftar penjualan. Alur penjualan hanya di
`sales/index|new|request|[saleId].tsx` (FL/HY).

- `sales/index.tsx`: `[BEARER]` `GET /api/v1/sales?q=&status=&period=`
  → daftar + total tervalidasi.
- `sales/new.tsx`: upload nota/bukti (`folder=sales`) lalu
  `[BEARER]` `POST /api/v1/sales` `{ clientRequestId, ... }`.
  Total dihitung server; nota ganda hanya peringatan;
  `revisionOf` hanya bila induk `needs_revision`.
- `sales/[saleId].tsx`: `[BEARER]` `GET /api/v1/sales/:id` →
  item + diskon, bukti, timeline, pengajuan pending.
- `sales/request.tsx`: `[BEARER]`
  `POST /api/v1/sales/:id/correction` (item/harga/referensi/
  tanggal/pelanggan) atau `[BEARER]`
  `POST /api/v1/sales/:id/cancellation` `{ alasan }`.
  Khusus milik sendiri yang tervalidasi; berlaku setelah review.

## 8. Aktivitas online — `activities/` (OL/HY)

Prefix khusus: `/api/v1/online-activities`.

- `(tabs)/activities/index.tsx`: `[BEARER]`
  `GET /api/v1/online-activities?type=&status=&period=&q=` →
  posting/live/ads/chat/marketplace.
- `(tabs)/activities/new.tsx`: upload bukti (`folder=online`,
  1–5 berkas total ≤ 50 MB; video hanya di folder ini/tickets)
  lalu `[BEARER]` `POST /api/v1/online-activities`
  `{ clientRequestId, ... }`. Judul dibuat server; `revisionOf`
  hanya bila induk `needs_revision`.
- `activities/[activityId].tsx`: `[BEARER]`
  `GET /api/v1/online-activities/:id` → info + isian khusus,
  metrik Performa, bukti, timeline.

## 9. Katalog & materi — `catalog/`, `sales/materials`

- FL `catalog/index.tsx` + OL/HY `(tabs)/sales.tsx` (tab
  Penjualan OL/HY memang katalog): `[BEARER]`
  `GET /api/v1/catalog/products?q=&category=&brand=&sort=` +
  `[BEARER]` `GET /api/v1/catalog/products/brands` (dropdown).
- `catalog/[productId].tsx`, OL/HY `sales/[productId].tsx`:
  `[BEARER]` `GET /api/v1/catalog/products/:id` → deskripsi,
  manfaat, spesifikasi, ketentuan. Tombol share = lokal
  (`Share.share`), bukan endpoint.
- OL/HY `sales/materials.tsx`: `[BEARER]`
  `GET /api/v1/materials?type=&q=` → brosur/foto/video/sosmed
  + izin unduh/bagi + penanda kedaluwarsa/baru. Tombol unduh:
  `[BEARER]` `GET /api/v1/materials/:id/download` (server
  menegakkan izin + kedaluwarsa; hormati `403`).
- Catatan HY: `sales/[productId].tsx` dan `sales/[saleId].tsx`
  bentrok sebagai rute dinamis selevel — tim app perlu
  memisahkannya (mis. produk di bawah `sales/product/[id]`).

## 10. Follow-up — `follow-ups/` (FL/HY)

- `follow-ups/index.tsx`: `[BEARER]`
  `GET /api/v1/follow-ups?status=` → terdekat dulu; status
  `overdue` dihitung server.
- `follow-ups/new.tsx`: `[BEARER]` `POST /api/v1/follow-ups`
  (`clientRequestId` opsional; dibuatkan server bila absen).
- Ubah/jadwal ulang: `[BEARER]` `GET /api/v1/follow-ups/:id`
  untuk prefill, lalu `[BEARER]` `PATCH /api/v1/follow-ups/:id`
  (waktu, catatan, pengingat, atau status selesai/batal).

## 11. Training — `training/` (FL/OL/HY)

- `training/index.tsx`: `[BEARER]`
  `GET /api/v1/training/modules?category=` → modul aktif +
  status/best-score milik sales.
- `training/[moduleId].tsx`: `[BEARER]`
  `GET /api/v1/training/modules/:id` → section materi + soal
  (tanpa kunci jawaban) + progres. Tombol "selesai baca":
  `[BEARER]` `POST /api/v1/training/modules/:id/read`
  (idempotent; membuka kunci kuis).
- `training/[moduleId]/quiz.tsx`: `[BEARER]`
  `POST /api/v1/training/modules/:id/quiz-attempts`
  `{ answers }` sejumlah soal → nilai + pembahasan per soal.
  Riwayat/ulangi hasil: `[BEARER]`
  `GET /api/v1/training/modules/:id/quiz-attempts` (20 terbaru).
- `training/agreement.tsx`: `[BEARER]`
  `GET /api/v1/training/agreement` → naskah + klausul +
  penerimaan milik sales (bila sudah setuju). Tombol setuju:
  `[BEARER]` `POST /api/v1/training/agreement/accept` →
  kode bukti `AGR-` unik (idempotent per sales + versi).

## 12. Riwayat aktivitas — `activity.tsx` (FL/HY)

- Dengan `storeId`: `[BEARER]`
  `GET /api/v1/stores/:id/activities?kind=&group=&period=&q=`.
- Tanpa `storeId` (feed global): gabungkan di client dari
  `[BEARER]` `GET /api/v1/visits` + `[BEARER]` `GET /api/v1/sales`,
  urut terbaru dulu; tap item → detail visit/sale masing-masing.

## 13. Akun — `(tabs)/account.tsx` + `account/`

- Menu `(tabs)/account.tsx`: `[BEARER]`
  `GET /api/v1/account/profile` (nama, kode sales, badge
  pengajuan pending), `[BEARER]` `GET /api/v1/tickets`
  (hitung yang aktif), badge lonceng (poin 0.5). Keluar =
  `DELETE /notifications/devices` + hapus token (poin 0.4).
- `account/profile.tsx`: `[BEARER]`
  `GET /api/v1/account/profile` (+ `[BEARER]`
  `GET /api/v1/auth/me` bila butuh data user dasar).
- `account/edit.tsx`: `[BEARER]` `PATCH /api/v1/account/profile`
  `{ clientRequestId, kontak/rekening/alamat baru }` → tercatat
  sebagai pengajuan menunggu HRD (data resmi tetap dipakai
  sampai disetujui).
- `account/security.tsx`: `[BEARER]`
  `POST /api/v1/account/change-password`
  `{ oldPassword, newPassword }` (baru harus berbeda).
- `account/settings.tsx`: `[BEARER]`
  `GET /api/v1/account/notification-prefs` (prefill saklar) →
  `[BEARER]` `PUT /api/v1/account/notification-prefs`
  (timpa semua sekaligus). Versi aplikasi = lokal
  (`expo-constants`), bukan endpoint.
- `account/tickets/index.tsx`: `[BEARER]`
  `GET /api/v1/tickets?status=&q=` (+ hitungan balasan).
- `account/tickets/new.tsx`: upload lampiran (`folder=tickets`,
  satu foto) lalu `[BEARER]` `POST /api/v1/tickets`
  `{ clientRequestId, ... }` → nomor `TKT-` berurutan.
- `account/tickets/[ticketId].tsx`: `[BEARER]`
  `GET /api/v1/tickets/:id` (id atau nomor) → naskah + riwayat
  pesan; kirim balasan `[BEARER]`
  `POST /api/v1/tickets/:id/replies` (balasan membuka ulang
  tiket resolved; closed menolak).
- `account/help.tsx` + root `help.tsx`: `[PUBLIK]`
  `GET /api/v1/help?q=&channel=` → FAQ + panduan (bisa pra-login).
- `account/delete-account.tsx`: `[BEARER]`
  `POST /api/v1/account/deletion-requests`
  `{ clientRequestId, reason?, note? }` (`reason` salah satu
  `no_longer_partner|switching_account|app_issue|other`;
  `note` ≤ 300; centang + frasa `HAPUS AKUN` tetap validasi
  klien). `201` baru / `200` idempotent; `409` bila sudah ada
  pending atau akun sudah dihapus. Berlaku setelah HRD
  menyetujui (login ditolak `403 ACCOUNT_DELETED`); layar
  sukses + signOut lokal tetap di klien.
- Root `privacy-policy.tsx`: statis, tanpa endpoint.

## 14. Pola upload file (semua form)

`[BEARER]` `POST /api/v1/uploads` multipart `file` (biner) +
`folder`: `stores|visits|sales|online|tickets|kyc|materials`.
Foto jpg/png/webp/heic ≤ 5 MB; video mp4/mov ≤ 50 MB dan
hanya untuk `online|tickets`. Alur: upload tiap berkas dulu →
pakai URL hasil di body submit modul (KYC, visit, sale,
aktivitas online, tiket, toko).

## 15. Kode error yang wajib ditangani

- `400 VALIDATION_ERROR` → tampilkan pesan per field.
- `400 EMAIL_OTP_DISABLED` → kanal OTP email mati; arahkan ke HP.
- `401 UNAUTHORIZED` → refresh token (poin 0.3), gagal → login.
- `403 PHONE_NOT_VERIFIED` → ke layar OTP.
- `403 ACCOUNT_SUSPENDED` → pesan + hubungi HRD.
- `403 ACCOUNT_DELETED` → akun dihapus via HRD; logout + pesan.
- `404 NOT_FOUND` → data tidak ada / master salah.
- `409 CONFLICT` → duplikat (email/username/HP terpakai).
- `410 OTP_EXPIRED` → minta kode baru.
- `429 TOO_MANY_REQUESTS` → hormati cooldown, tampilkan hitungan.
- `503` (`WA_NOT_CONNECTED`, `SERVICE_UNAVAILABLE`, ...) →
  gangguan hilir; tampilkan pesan + tombol coba lagi.

## 16. Bukan untuk aplikasi mobile (jangan dipanggil)

- `/api/v1/admin/*`, `/api/v1/audit-logs` → konsol Admin/MIS web.
- `GET /api/v1/onboarding/applications`,
  `POST /api/v1/onboarding/applications/:userId/review`,
  `GET /api/v1/account/change-requests`,
  `POST /api/v1/account/change-requests/:id/review`,
  `GET /api/v1/account/deletion-requests`,
  `POST /api/v1/account/deletion-requests/:id/review`,
  `PUT /api/v1/stores/:id` → konsol HRD/staf web.
- `GET /api/v1/app-versions`, `GET /api/v1/app-versions/:platform`,
  `PUT /api/v1/app-versions/:platform` (manajemen) → konsol web;
  aplikasi hanya memakai `/check`.
- `/api/v1/whatsapp/*`, `/api/v1/email/*` (kunci `x-notif-key`),
  halaman `/pairing`, `/health` → ops/debug, bukan aplikasi.
