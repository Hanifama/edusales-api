# Kontrak Klien Mobile — edusales-app vs edusales-api

Acuan integrasi aplikasi ke API. Aturan umum dulu, lalu per modul:
bagian **API** = perilaku server (final), bagian **APP** = yang wajib
dilakukan lapisan apiClient/adapter aplikasi saat wiring.

Tanggal: 2026-11-30. Hasil audit kontrak 99 temuan (8 BLOCKER + 43 MAJOR
+ 48 MINOR); yang butuh perubahan server sudah diimplementasikan, sisanya
dipetakan di sini agar tidak ada yang hilang.

## 0. Aturan umum

- **Envelope.** Semua respons JSON terbungkus `{ success, message, data,
  pagination, meta }` (sukses) atau `{ success:false, message, code, data:null,
  pagination:null, errors, meta }` (gagal). APP: selalu unwrap `data`.
- **Paging.** Endpoint daftar memakai `page`/`per_page` (default 20, maks 100)
  + `pagination`. APP: daftar yang dirender penuh wajib loop halaman atau
  kirim `per_page=100` (toko, aktivitas, materi, tiket, bantuan, komisi).
- **ID.** Server memakai key snake `*_id` (`store_id`, `sale_id`,
  `product_id`, `commission_id`, `payout_id`, `dispute_id`, `activity_id`,
  `module_id`, `ticket_id`, `notification_id`, `entry_id`, `device_id`,
  `visit_id`, `follow_up_id`, `user_id`, `request_id`); pesan tiket dan
  pesan notifikasi-device memakai `id`. APP: petakan `*_id` → `id` di adapter
  (satu fungsi per modul, bukan per layar).
- **Null vs undefined.** Server memakai `null` untuk kosong; tipe aplikasi
  memakai opsional. APP: koersikan `null` → `undefined` di adapter
  (reviewerNote, reason, refId/targetRoute, expiresAt, best/lastAttempt,
  answer, photoUri, completedAt, dst.).
- **Tanggal.** Server memakai ISO-8601 (`at`, `submittedAt`, `paidAt`,
  `nextPayoutDate` = `YYYY-MM-DD`, `activatedAt` = `YYYY-MM-DD`).
  APP: format via `formatDate`/`formatDateTime`/`formatRelativeDateTime`;
  jangan render mentah.
- **Upload dulu, URL kemudian.** Semua foto/bukti dikirim sebagai URL hasil
  `POST /api/v1/uploads` (`multipart`: `file` + `folder`), bukan URI lokal
  dan bukan base64. Urutan wajib: pilih berkas → upload per berkas →
  pakai `url` di body modul. Folder: `stores|visits|sales|online|tickets|
  kyc|materials`. Batas: foto JPG/PNG/WebP/HEIC/HEIF maks 5 MB/berkas;
  video MP4/MOV maks 50 MB dan hanya folder `online|tickets`.
  APP: cerminkan batas ini di validasi lokal agar gagal cepat dengan pesan
  Indonesia (server tetap memvalidasi ulang).
- **Batas panjang.** Server menolak 400 bila kelewatan; APP wajib menyamakan
  batas di zod agar pesan muncul lokal: nama 100, alamat 500,
  bank/holder 100, URL 2000, password 100, identifier/email 255, referensi
  nota 100, deskripsi sengketa 10–2000, subjek tiket 3–200, deskripsi tiket
  10–2000, balasan tiket 2000, isian extra online 2000/nilai, catatan
  follow-up 500, alasan toko 5–500.
- **Field tak dikenal diabaikan.** Server men-strip key yang tidak ada di
  skema (zod default): `total` + `name`/`unit` per item penjualan,
  `salesName`/`salesCode` di accept agreement, `remember` di login —
  boleh dikirim, tidak berpengaruh.
- **Draft lokal.** Draf (toko, kunjungan, penjualan, aktivitas, KYC)
  tetap 100% perangkat (`draftStorage`). Server tidak menyimpan draf;
  enum `draft` di respons penjualan/aktivitas tidak pernah terisi dari
  server dan tidak masuk agregat/riwayat.
- **Error.** Branching memakai `code` stabil (`VALIDATION_ERROR`,
  `UNAUTHORIZED`, `PHONE_NOT_VERIFIED`, `ACCOUNT_SUSPENDED`,
  `PASSWORD_NOT_SET`, `NOT_FOUND`, `OTP_EXPIRED`, `TOO_MANY_REQUESTS`,
  `CONFLICT`, `FORBIDDEN`, `PAYLOAD_TOO_LARGE`,
  `NOTIF_GANGGUAN`/`DATABASE_GANGGUAN`/`WA_NOT_CONNECTED`/`EMAIL_GANGGUAN`),
  bukan pesan. `503` = coba lagi nanti; `INTERNAL_ERROR` (500) hanya
  untuk bug tak dikenal.

## 0b. Versi aplikasi (splash screen)

- Saat dibuka, aplikasi wajib memanggil `GET
  /api/v1/app-versions/check?platform=android|ios&version=X.Y.Z`
  (publik, tanpa token) sebelum routing sesi.
- `supported: false` → layar blokir "versi tidak didukung" + tombol ke
  `storeUrl` (tidak boleh lanjut ke login).
- `updateRequired: true` → layar wajib update (blokir, tombol ke toko).
- `updateAvailable: true` (tanpa required) → banner/sheet opsional
  "versi baru tersedia" dengan pesan `message`.
- Kirim `version` dari `expo-application` (`nativeApplicationVersion`)
  dalam format semver; backend menolak format lain dengan 400.

## 1. Auth & sesi

- **Register aplikasi** = `POST /api/v1/auth/register/identifier`
  `{ identifier, password }`. Username dibuat server; nama sementara dari
  identifier dan dikoreksi otomatis saat aktivasi KYC.
  - Identifier HP → OTP WhatsApp; `token: null` sampai OTP terverifikasi
    via `verify-otp`.
  - Identifier email → **sementara ditolak** `400 EMAIL_OTP_DISABLED`
    (kanal OTP email nonaktif; hanya WhatsApp). APP: arahkan pendaftar
    memakai nomor HP. Bila kanal email dinyalakan lagi (`OTP_EMAIL_ENABLED`
    server), alurnya: OTP email → `verify-email-otp` → `needsPhone: true`
    dan **wajib** lengkapi HP via `POST /auth/phone` → `verify-otp`
    sebelum KYC (server menolak KYC dengan 403 `PHONE_NOT_VERIFIED`).
  - Daftar ulang kontak yang sama selagi belum terverifikasi = kirim ulang
    OTP lewat kanal yang sesuai (`200`, hormati cooldown 60 dtk → `429`),
    bukan 409.
- **OTP**: `verify-otp`/`resend-otp` menerima `{ phone }` ATAU
  `{ identifier }`; saat ini hanya kanal WhatsApp yang aktif.
  `verify-email-otp` ada tapi selalu `400 EMAIL_OTP_DISABLED` sampai
  kanal email dinyalakan lagi.
  APP: teruskan identifier layar OTP apa adanya. Aturan: 6 digit,
  TTL 10 menit, cooldown 60 dtk per kanal, kunci setelah 5x salah
  (minta kode baru).
- **Lupa password**: `forgot-password` → `{ channel, destination }`
  tersamar; saat ini hanya `channel: 'whatsapp'` (identifier email
  ditolak `400 EMAIL_OTP_DISABLED`). APP: judul layar OTP memakai
  info ini; verifikasi selalu via `verify-reset-otp`.
  `verify-reset-otp` → `{ resetToken }` 15 menit → `reset-password`
  `{ token, newPassword }` (alias `password` diterima).
- **Login** `{ identifier, password, remember? }`. `remember` client-only
  (server mengabaikan; sesi JWT 7 hari untuk semua). 403
  `PHONE_NOT_VERIFIED` → arahkan ke layar OTP dengan identifier yang sama
  (app sudah memegangnya dari form login). 403 `ACCOUNT_SUSPENDED` →
  tampilkan pesan + arahan hubungi HRD.
- **Google**: kirim `idToken` (minta dengan Web Client ID) ke
  `POST /auth/google`. Bila `needsPhone: true`, arahkan ke koleksi HP
  (`POST /auth/phone` + OTP). Akun Google tanpa password: login password
  ditolak 401 dengan pesan jelas.
- **Sesi/routing**: `GET /api/v1/auth/session` → `{ user, roles, account,
  registration, channel, channelLabel, region, regionLabel, salesCode }`.
  Petakan ke `Session` + `homeRouteFor` yang sudah ada:
  `account/registration/channel` → `/login|/channel|/status|/fl|/ol|/hy`.
  Selalu 200 (tidak 404 seperti `/profile` dan `/status` saat data kosong).
- **Refresh**: `POST /api/v1/auth/refresh` (Bearer) → `{ user, token }`
  baru dengan role terkini. APP: panggil saat 401 kedaluwarsa lalu ulangi
  request semula; bila refresh ikut 401/403 → logout ke `/login`.
- **Logout**: client-side (hapus token) + `DELETE /notifications/devices`
  (body `{ pushToken }` atau query `?pushToken=`; idempotent). Tidak ada
  daftar-hitam token di server (JWT stateless).

## 2. Onboarding

- **Wilayah**: `GET /api/v1/regions` (publik) → `[{ value: slug, label }]`
  pengganti `sampleRegions`. Nilai kanonis = slug (`jakarta`,
  `bogor-depok`, …); label untuk tampil.
- **Channel**: `POST /api/v1/onboarding/channel` `{ channel: FL|OL|HY,
  region: slug }` (timpa bila diubah). Wajib sebelum KYC disetujui HRD.
- **KYC**: `POST /onboarding/kyc` = 8 field aplikasi + `clientRequestId`
  (UUID per submit via `createClientRequestId`) + foto sebagai URL upload
  `folder=kyc`. NIK unik global; 409 bila pengajuan sudah ada.
- **Status**: `GET /onboarding/status` → `{ status, submittedAt,
  reviewerNote, channel, channelLabel, region, regionLabel, checklist[6] }`;
  404 bila belum mengajukan (gunakan `/session` untuk routing). Format
  tanggal ISO di klien.
- **Revisi**: `GET /onboarding/revision` → `{ sections, reviewerNote,
  issues, history, previous }` (hanya saat `needs_revision`).
  `POST /onboarding/revision` `{ clientRequestId(baru), sections(dari GET),
  values }`; foto wajib upload ulang; versi +1; status kembali `submitted`.
  APP: router menyuntik `sections` + `clientRequestId` (layar mengirim
  `Partial<KycValues>` saja).
- **Aktivasi (oleh HRD)**: status `approved` → profil resmi + role
  `sales_*` + `salesCode` (`EDU-######` untuk FL/HY, `D-OL-######` untuk
  OL) + nama/alamat user dikoreksi dari KYC + rekening KYC terverifikasi.
  APP: `ActivationScreen` diisi dari `GET /account/profile`
  (`salesCode`, `channel`, `region`, `activatedAt`).

## 3. Akun

- `GET /account/profile` → `{ profile, pendingRequest }`. Data resmi tetap
  dipakai sampai HRD menyetujui (banner pending sudah benar).
- `PATCH /account/profile` `{ clientRequestId, contact?, bank?, address? }`
  (kontak = pasangan email+HP). Satu pending per user (409); replay id
  milik orang lain 409. Respons membawa `requestId` — APP: tambah field
  `requestId?` di tipe `ProfileChangeRequest`.
- Keputusan HRD: `approved` menerapkan kontak (HP ikut terverifikasi),
  rekening (`bank.verification: 'verified'`), alamat; `rejected` menutup
  dengan `reviewerNote`. APP: tampilkan `reviewerNote` bila ada; sesudah
  putusan, pengajuan baru diizinkan lagi.
- `POST /account/change-password` menerima `{ currentPassword, newPassword }`
  maupun alias aplikasi `{ current, password }`; baru harus beda (400).
  Akun Google tanpa password → 400 `PASSWORD_NOT_SET`.
- `GET` + `PUT /account/notification-prefs` `{ review, revision,
  announcement }` (default true semua) — cocok persis dengan tipe aplikasi.
- Status `suspended` di profil → login/refresh 403 (diatur HRD via
  `PATCH /admin/users/:userId/status`).

## 4. Toko, kunjungan, follow-up, aktivitas

- **Toko**: `photoUri` aplikasi = `photoUrl` API (URL upload `folder=stores`).
  Foto wajib di form aplikasi, opsional di server (backoffice boleh tanpa
  foto). `reason` edit: min 5 kedua sisi. `GET /stores/:id` membawa
  `activities` (5 terbaru), `pendingEditRequest`, `relationship`
  (`assignedSince`, sales, wilayah, `lastVisitAt`, `lastSaleAt`).
  APP: tambah `pendingEditRequest?` di tipe `StoreDetail`.
  `relationship.notes` tidak pernah diisi server (opsional, tidak dirender
  bila absen) — tidak ada input penulisnya di aplikasi.
- **Kunjungan**: foto 1–5 URL (`folder=visits`), GPS wajib, `clientRequestId`
  wajib, `revisionOf` HANYA bila parent `needs_revision` (server 409 bila
  bukan). Status API = 6 status aplikasi persis.
- **Follow-up**: `clientRequestId` opsional (server buatkan bila absen).
  `note` maks 500 (APP: `maxLength`). Status `overdue` dihitung server.
  `notificationId` lokal diteruskan apa adanya untuk sinkron pengingat.
- **Riwayat toko**: `GET /stores/:id/activities` mendukung
  `?kind=visit|sale` `&group=processing|needs_revision|done|closed`
  `&period=all|7d|30d` `&q=` (cocok catatan) + paging. Kelompok status =
  `buildFeed` persis; draf penjualan selalu dikecualikan.

## 5. Penjualan, katalog, komisi, dashboard

- **Penjualan**: `total` dihitung server; `name`/`unit` per item di-snapshot
  dari master (klien boleh kirim, diabaikan). Referensi: min 3, maks 100
  (APP: tambah `max(100)`); nota ganda = peringatan
  `duplicateReference` case-insensitive, tidak memblokir. `revisionOf`
  hanya bila parent `needs_revision` (409). Koreksi/pembatalan hanya untuk
  `validated` milik sendiri; respons membawa `saleId` + `type`
  (= `kind`).
- **Katalog**: `imageUri` aplikasi = `imageUrl` API (nullable). Daftar kini
  memuat `summary` untuk kartu. `categories`: string[] server — APP wajib
  jaga `categories[0]` (fallback bila kosong) karena server tidak menjamin
  non-empty. Favorit masih "segera hadir": belum ada endpoint (butuh
  keputusan produk dulu).
- **Komisi**: `GET /summary?period=YYYY-MM` → `{ period, periodLabel,
  estimatedTotal, approvedTotal, paidTotal, nextPayoutDate }`. APP: pakai
  `periodLabel` untuk judul; format `nextPayoutDate` (ISO) di klien.
  `paidTotal` dihitung PER PERIODE (bukan kumulatif sepanjang masa).
  OL `manual_admin`: `estimatedTotal: 0` = "Menunggu Penetapan" (sudah
  ditangani layar). Sengketa: deskripsi min 10–maks 2000 (APP: samakan
  validasi); payout = batch finance (bukan withdraw).
- **Dashboard**: `estimatedCommission` selalu angka; APP: tampilkan
  "Belum tersedia" bila 0 (FL) — OL menangani 0 sebagai "Menunggu
  Penetapan". `time` aktivitas = ISO (format di klien). Label breakdown OL
  mengikuti server. `statusText` tidak ada di API dan tidak dirender
  layar — APP: hapus dari tipe.

## 6. Aktivitas online & materi

- **Aktivitas**: evidence = URL upload `folder=online` (1–5 berkas, total
  50 MB, foto ≤5 MB/berkas). APP: upload tiap berkas dulu lalu kirim
  `url` (bukan `uri` lokal); cerminkan batas 5 MB/foto + `maxLength` 2000
  per nilai extra. `revisionOf` hanya bila parent `needs_revision` (409).
  `schemaVersion: 1`, deskripsi maks 200, `extra` per jenis tetap.
- **Detail**: `metrics` diisi dari isian angka sales (live: Durasi +
  Penonton Puncak; ads: Biaya Rp + Leads; chat: Pelanggan;
  posting/marketplace: kosong). APP: **sembunyikan kartu Performa bila
  `metrics` kosong** (saat ini selalu dirender). Baris `info` memakai
  label manusiawi; `title` dibuat server.
- **Materi**: tipe aplikasi wajib tambah `fileUrl` (+ `isExpired`/`isNew`
  opsional). Unduh resmi = `GET /materials/:id/download` (auth;
  menegakkan aktif + `canDownload` + kedaluwarsa; 403 bila melanggar).
  Catatan jujur: berkas `/uploads` tetap bisa diakses bila URL mentahnya
  diketahui (signed-URL/CDN privat = pekerjaan lanjutan).
  Hitungan kartu "Pilih Produk": API paginasi tanpa facet — APP: hitung
  dari halaman yang ada atau ambil `per_page=100`.

## 7. Training, tiket, notifikasi, bantuan

- **Training**: migrasi ke penilaian server — APP: hapus `evaluateQuiz`
  lokal untuk submit (kirim `answers` sejumlah soal → respons membawa
  nilai + `results` pembahasan). `GET /modules/:id/quiz-attempts`
  (20 terbaru) untuk memutar ulang layar hasil. Detail soal TIDAK
  membawa kunci (by design). `questionCount` daftar = `quiz.length`
  kartu. Accept: body `{ version }` saja (hapus `salesName`/`salesCode`;
  server ambil dari profil, 409 bila profil belum ada).
  `effectiveDate` = teks tampil ("1 November 2026"), bukan ISO.
  `best/lastAttempt`: `null` vs opsional (koersi di adapter).
- **Tiket**: daftar kini memuat `description`. Batas: subjek 3–200,
  deskripsi 10–2000, balasan 2000 (APP: samakan agar tidak 400 mendadak).
  Lampiran: satu foto → upload `folder=tickets` →
  `attachmentUrl` + `attachmentName`. Balasan sales membuka ulang tiket
  `resolved/waiting_reply`; `closed` menolak balasan (form disembunyikan
  — sudah benar).
- **Notifikasi**: WAJIB wiring app — `registerForPushNotificationsAsync`
  saat ini tidak dipanggil di mana pun. APP: panggil saat login →
  `POST /notifications/devices` `{ pushToken, platform }`; saat logout →
  `DELETE /devices`. Kotak masuk: `targetRoute`/`refId` nullable
  (cek truthy sudah aman); `channel` selalu dikirim server (boleh
  jadikan wajib di tipe). Deep-link HY rewrite tetap di klien.
- **Bantuan**: `GET /help` publik; `channel=FL|OL|HY` (HY = gabungan di
  seed); `answer` nullable (render null-safe sudah benar); pencarian
  mencakup label FAQ/panduan.

## 8. Endpoint HRD/backoffice (konsol web)

- `GET /onboarding/applications?status=&page=` + `POST
  /onboarding/applications/:userId/review` `{ decision: under_review|
  needs_revision|approved|rejected, fixSections?, sectionNotes?,
  reviewerNote? }` (`needs_revision` wajib `fixSections`; approved wajib
  channel/wilayah terisi; approved/rejected terminal).
- `GET /account/change-requests?status=` + `POST
  /account/change-requests/:id/review` `{ decision, reviewerNote? }`.
- `PATCH /admin/users/:userId/status` `{ active|suspended }`.
- `GET|POST|DELETE /admin/.../roles` (role) — tidak berubah.

## 9. Keputusan terbuka (butuh BRD/produk)

- Kanal OTP email (perlu SMTP); kontrak kini = verifikasi HP wajib semua.
- Signed-URL/CDN privat materi; unduh lintas perangkat training state.
- Favorit produk; metrik platform terverifikasi (views/likes/klik real).
- Apakah target kunjungan hanya yang disetujui; formula `overallPercent`.
- Riwayat password; penugasan supervisor saat aktivasi (kini placeholder
  "Belum ditetapkan"); efek "Ingat saya" (kini client-only).
