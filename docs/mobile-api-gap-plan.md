# Mobile API Gap Plan — edusales-app vs edusales-api

Sintesis HANYA dari compact evidence (prior result 1,2,3,4,5,6,7). Bahasa Indonesia, ringkas.
Tanggal: 2026-11-26.

## 1. Ringkasan

- App (`edusales-app`, Expo Router, channel FL/OL/HY): 132 route files, 17 fitur, **masih mock-only**.
  Bukti: `AGENTS.md:53` "There is no API yet: screens use mock.ts"; `stores/mock.ts:3` (M10) + `:35` (M12);
  `catalog/mock.ts:3-4` (M25-M26); search `fetch|axios|apiClient|/api/v1` di `src/features` = 0 hit.
- API (`edusales-api`, Fastify+Zod+JWT+PG): **29 endpoint, 7 modul saja**
  (`account admin auth catalog health landing stores`), prefix di `src/app.ts:135-173`.
- Notif (`edusales-notif`, NestJS+Baileys): 7 endpoint WA + guard `x-notif-key`.
- Kesenjangan utama: **visits, sales, follow-ups, commissions/payout/dispute, online-activities,
  materials, training/quiz, tickets, notifications, dashboard/target, help, onboarding/KYC, uploads**
  = 100% frontend-only (nol rute backend).
- Yang ADA dan siap pakai: auth (10), account profile/change-password/notification-prefs (5),
  catalog (3), stores (6), admin RBAC (4), health, landing, WA notif (7).

## 2. Gap Matrix (layar -> status API)

Status: **ADA** = endpoint ada; **KURANG** = ada tapi kurang field/fix; **BELUM** = modul tidak ada.

| Area / layar | Status | Endpoint dibutuhkan |
|---|---|---|
| (auth) login/register/otp/forgot/new-password/verified (7 layar) | ADA | `POST /api/v1/auth/register,login,google,verify-otp,resend-otp,phone,forgot-password,verify-reset-otp,reset-password` + `GET /me` (auth.routes.ts:40-284) |
| (onboarding) kyc/status/revision/activation/channel (5 layar, 25 file) | BELUM | `POST /api/v1/onboarding/kyc` (nama,NIK16,alamat,ktpPhoto,selfiePhoto,rekening); `GET /onboarding/status`; `POST /onboarding/revision` (identity\|ktp\|selfie\|bank); `POST /uploads` |
| Akun: profile/edit/security/settings (3 channel) | KURANG | ADA: `GET+PATCH /account/profile`, `POST /change-password`, `GET+PUT /notification-prefs`. BELUM: `GET /profile/change-requests/active`, `GET /profile/me` (NIK+alamat+status dokumen), `GET /profile/documents`, verifikasi rekening (M45). Kini pending hanya banner lokal (`requestStorage.ts`, KEY `edusales.profileRequest`) |
| Stores FL/HY: list/detail/new/edit | KURANG | ADA: `GET /stores/`, `/regions`, `/duplicates`, `POST /`, `GET+PUT /:id` (stores.routes.ts:36-164, idempotent `clientRequestId`). KURANG: `visitCount+salesTotal+activities` di list/detail (JOIN), `POST /stores/:id/edit-request` (reason), **BUG filter q** (stores.repository.ts:336-348, `LIKE '%%'` cocok semua bila q tanpa digit) |
| Visits FL/HY: tab/new/[visitId] (21 file) | BELUM | `POST /api/v1/visits` (storeId,at,result,note,photos[1-5],location wajib,clientRequestId,revisionOf); `GET /visits?status&period`; `GET /visits/:id` (+history versi). GPS wajib, foto kamera min1 maks5 (visitSchema.ts) |
| Follow-ups FL/HY (10 file) | BELUM | `GET+POST /api/v1/follow-ups`, `GET+PATCH /api/v1/follow-ups/:id` (jadwal,toko,catatan,status,sync pengingat lokal `localReminder.ts`) |
| Sales FL/HY: list/new/[saleId]/request (30 file) | BELUM | `POST /api/v1/sales` (storeId,at,reference,source=field,activityId?,items[≤20]{productId,qty,price,discount},total,evidence[1-5],note,clientRequestId,revisionOf); `GET /sales?q&status&period`; `GET /sales/:id`; `POST /sales/:id/correction` (sections+proposed+reason+evidence); `POST /sales/:id/cancellation`. Tanpa GPS. Hanya `validated` dihitung |
| Catalog FL/HY/OL: grid + [productId] (17 file) | KURANG | ADA: `GET /catalog/products`, `/products/brands`, `/products/:id` (auth, harga Partner). KURANG: filter `?category&brand&q` produk aktif yg ditugaskan (M25-M26). NEGATIF: tanpa beli/checkout/keranjang/stok (CatalogScreen.test.tsx) |
| Commissions FL/HY + payout/[payoutId] + dispute (16 file) | BELUM | `GET /commissions/summary?period`, `GET /commissions/items?status&q`, `GET /payouts`, `GET /payouts/:id?include=items` (bruto-PPh2,5%-admin-netto,bank,transferReference,failedReason), `POST+GET /commission-disputes`. Payout = batch otomatis finance, bukan withdraw. NEGATIF: tanpa leaderboard/dompet/saldo/withdraw |
| Target/KPI FL/OL/HY | BELUM | `GET /api/v1/dashboard/target?channel&period` (periodName,overallPercent,metrics[{achieved,target,isCurrency}],onlineTypeBreakdown). FL: kunjungan+penjualan+toko; OL: aktivitas+breakdown 5 jenis |
| Dashboard home FL/OL/HY (21 file) | BELUM | `GET /api/v1/dashboard/home?channel` (visitsToday,activeStores,targetPercent,estimatedCommission,recent[]); `GET /dashboard/online-summary` (M09/M17/M34) |
| Online activities OL/HY (35 file) | BELUM | `POST /api/v1/online-activities` (type,platform,productId,at,description,extra,schemaVersion,evidence gambar/video ≤5 file total 50MB,clientRequestId,revisionOf); `GET /online-activities?type&status&period`; `GET /:id`. Tanpa GPS |
| Materials HY/OL (13 file) | BELUM | `GET /api/v1/materials?kind&category&format&q` (title,kind,format,sizeBytes,expiresAt,fileUrl,canDownload/canShare). Unduh kini hanya Alert |
| Training+quiz+agreement (12 file) | BELUM | `GET /training/modules`, `GET /modules/:id` (sections+quiz+passingScore), `POST /modules/:id/read`, `POST /modules/:id/quiz-attempts` (answers,score,passed), `GET /training/agreement`, `POST /agreement/accept` (receiptCode). State kini lokal (`storage.ts`) |
| Tickets (10 file) | BELUM | `GET+POST /api/v1/tickets` (category 5,subject,description,attachment), `GET /tickets/:id` (+messages), `POST /tickets/:id/replies`. Sengketa komisi terpisah (menu Komisi) |
| Notifications (5 file) | BELUM | `GET /api/v1/notifications?category&channel`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`. Kategori review\|revision\|announcement + deep-link targetRoute |
| Help (10 file) | BELUM | `GET /api/v1/help?category&q` (FAQ\|guide, steps[]; kategori per channel) |
| Admin RBAC | ADA | `GET /admin/roles`, `GET+POST /admin/users/:userId/roles`, `DELETE /users/:userId/roles/:roleCode` (mis_admin; 2 query + join memori, tanpa N+1) |
| Health/landing | ADA | `GET /health/`, `GET /` (public/index.html, cache memori) |
| WA notif | ADA | `GET /api/whatsapp/status,qr,qr-image,groups`, `POST /send,broadcast` (guard x-notif-key; `NOTIF_BASE_URL/NOTIF_KEY` di app.ts:156) |

NEGATIF eksplisit (jangan dibangun): cart/checkout/order-online, stok, promo-engine/voucher,
retur, leaderboard, dompet/saldo, withdraw manual, PIN/biometrik, check-in/out terpisah
(hanya GPS kunjungan + toleransi 100 m di teks notif).

## 3. Batches (prioritas build)

Status pengerjaan: ✅ = selesai dan terverifikasi live.

- **Batch 1 — Infra upload + inti lapangan (paling dibutuhkan mobile):** ✅ SELESAI
  ✅ `POST /api/v1/uploads` + `@fastify/multipart` + `@fastify/static`;
  ✅ fix BUG filter `q` stores; ✅ modul `visits`; ✅ modul `sales` (+correction/cancellation).
  Alasan: form wajib foto/GPS, M10/M12/M25-M26/M30/M32.
  Bonus: migrasi PK TEXT→VARCHAR (010), fix `toIsoDate` UTC→kalender lokal,
  `lastVisit` zona Jakarta.
- **Batch 2 — Toko lengkap + onboarding + follow-up + online:** ✅ SELESAI
  ✅ UNION aktivitas stores + `lastSaleAt` + `POST /stores/:id/edit-request`;
  ✅ modul `onboarding` (kyc/status/revision); ✅ `follow-ups`; ✅ `online-activities`.
- **Batch 3 — Uang + target + notifikasi:** ✅ SELESAI
  ✅ `commissions` (summary/items) + `payouts` (+items) + `commission-disputes`;
  ✅ `dashboard/home,online-summary,target`; ✅ `notifications` (+read/read-all+unread-count+kirim admin).
  Verifikasi rekening M45: status tampil di profil, payout memakai rekening terverifikasi.
- **Batch 4 — Engagement + bantuan:** ✅ SELESAI
  ✅ `training` (modules/read/quiz/agreement), ✅ `tickets` (+replies),
  ✅ `help` (publik), ✅ `materials`.
  fileUrl = URL publik /uploads (izin unduh/bagi ditegakkan klien untuk sekarang).
- **Batch 5 — Hardening:**
  migrasi PK TEXT->VARCHAR (semua tabel), INDEX §4, envelope+pagination standar,
  idempotensi `clientRequestId` di semua POST, tests per modul (ikuti 11 file tests/),
  trace BRD M01-M48/D04-D10, selesaikan unresolved §7.

## 4. Tables (baru + kolom + INDEX, JOIN/agregasi di SQL, tanpa N+1)

Konvensi: PK `VARCHAR` (lihat §6), FK tipe sama, `created_at/updated_at timestamptz`,
`client_request_id VARCHAR(64) UNIQUE` untuk POST idempotent, URL file = FULL URL.

- `visits(visit_id VARCHAR(26) PK, store_id FK, sales_id FK(users), at timestamptz, result VARCHAR(20), note VARCHAR(1000), lat numeric, lng numeric, accuracy numeric, status VARCHAR(20), revision_of FK nullable, version int)`; INDEX `(sales_id, at DESC)`, `(store_id, at DESC)`, `(status, at DESC)`.
- `visit_photos(visit_id FK, photo_url TEXT(FULL), sort smallint)`; INDEX `(visit_id)`.
- `sales(sale_id VARCHAR(26) PK, store_id FK, activity_id FK nullable, at timestamptz, reference VARCHAR(64) UNIQUE, source VARCHAR(20), total numeric, status VARCHAR(20), revision_of FK nullable, version int, note VARCHAR(300))`; INDEX `(store_id, at DESC)`, `(status, at DESC)`, `(reference)`.
- `sale_items(sale_id FK, product_id FK, qty int, price numeric, discount numeric, line_total numeric GENERATED qty*price-discount)`; INDEX `(sale_id)`, `(product_id)`.
- `sale_evidence(sale_id FK, file_url TEXT(FULL), sort)`; `sale_requests(request_id PK, sale_id FK, kind correction|cancellation, sections jsonb, proposed jsonb, reason TEXT, status, evidence_url[])`; INDEX `(sale_id, status)`.
- `follow_ups(follow_up_id PK, store_id FK, sales_id FK, due_at, note, status, reminder_at)`; INDEX `(sales_id, due_at)`, `(store_id, due_at)`.
- `online_activities(activity_id PK, sales_id FK, type VARCHAR(30), platform VARCHAR(30), product_id FK nullable, at, description, extra jsonb, schema_version int, status VARCHAR(20), revision_of nullable)`; INDEX `(sales_id, at DESC)`, `(type, status)`; `online_evidence(activity_id FK, file_url FULL, bytes int)`.
- `commission_items(item_id PK, sales_id FK, sale_id/activity_id FK, period CHAR(7), reference_number, source_label, product_name, sale_amount, rate_percent, commission_amount, status, payout_id FK nullable)`; INDEX `(sales_id, period, status)`, `(payout_id)`.
- `payouts(payout_id PK, payout_number UNIQUE, period_label, sales_id FK, status, gross, tax, admin_fee, net, bank_name, masked_account, transfer_reference, paid_at, failed_reason)`; INDEX `(sales_id, period_label)`; `payout_items(payout_id FK, item_id FK)`.
- `commission_disputes(ticket_number PK, sales_id FK, category VARCHAR(30), sale_reference, payout_id nullable, description, status, admin_note)`; INDEX `(sales_id, status)`.
- `notifications(notification_id PK, sales_id FK, category VARCHAR(20), title, message, target_route, ref_id, channel CHAR(2), is_read, created_at)`; INDEX `(sales_id, is_read, created_at DESC)`, `(sales_id, category)`.
- `training_modules(module_id PK, title, category VARCHAR(20), duration_minutes, summary, passing_score)`; `training_sections`, `training_quiz(question, options jsonb, correct_index, explanation)`; `training_progress(sales_id, module_id, is_read, best_score)` PK komposit; `quiz_attempts(attempt_id PK, sales_id, module_id, answers jsonb, score, passed)`; `agreement_accepts(sales_id, version PK, receipt_code UNIQUE, accepted_at)`.
- `tickets(ticket_number PK, sales_id FK, category VARCHAR(30), subject, description, status, attachment_url FULL nullable)`; INDEX `(sales_id, status, updated_at DESC)`; `ticket_messages(ticket_number FK, sender, sender_name, message, created_at)`; INDEX `(ticket_number, created_at)`.
- `materials(material_id PK, title, kind VARCHAR(20), category, format VARCHAR(20), spec, size_bytes, file_url FULL, published_at, expires_at)`; INDEX `(kind, category, expires_at)`.
- `kyc_applications(user_id PK, full_name, nik CHAR(16), address, bank_name, account_number VARCHAR(20), account_holder, status, reviewer_note, submitted_at, version)`; INDEX `(status, submitted_at)`; `kyc_documents(user_id FK, kind ktp|selfie, file_url FULL, version, status)`; `kyc_checklist(user_id, item_id, state, note)`.
- `help_entries(entry_id PK, channel CHAR(2), category, type faq|guide, question, answer, steps jsonb)`; INDEX `(channel, category)`.
- `devices(sales_id FK, push_token UNIQUE, platform)` — unresolved push-token; INDEX `(sales_id)`.

Pola query: list = `COUNT(*) OVER()` + `JOIN` agregat (`visit_photos`, `sale_items`,
`payout_items`) + `GROUP BY`; detail = 1 query header + 1 query children by FK
(seperti `admin.service` 2-query join memori, `stores.service` tanpa loop await).

## 5. Upload Design (SATU endpoint)

- **Satu endpoint:** `POST /api/v1/uploads` (auth, multipart).
  Field: `file` (biner) + `folder` enum `stores|visits|sales|online|tickets|kyc|materials`.
- **Penyimpanan:** `uploads/<folder>/YYYY/MM/<uuid>.<ext>` (ext dari allowlist, lowercase).
- **DB:** simpan **URL penuh** `https://<host>/uploads/<folder>/...` di kolom `*_url/file_url/photo_url`.
- **Validasi:** mime `image/jpeg,image/png,image/webp` semua folder; tambah `video/mp4` hanya
  `online|tickets`; foto ≤5 MB/file, video ≤50 MB total (online: ≤5 file); tolak svg/exe/zip;
  batasi dimensi via sharp bila perlu; rate-limit per user.
- **Nama aman:** `randomUUID()` + ext allowlist; strip path (`basename`), tanpa nama asli user;
  `content-disposition` aman; serve read-only via `@fastify/static` prefix `/uploads`.
- **Butuh dipasang:** `@fastify/multipart` + `@fastify/static` (kini belum ada di package.json).
- **Klien:** semua evidence/foto dikirim sebagai hasil upload (string URL), bukan base64;
  form tetap validasi jumlah (visits/sales 1-5, online ≤5).

## 6. PK Plan (TEXT -> VARCHAR + aturan baru)

Status: ✅ SELESAI 2026-11-30 — semua PK + kolom ID acuan memakai VARCHAR,
diedit in-place di file migrasi 001-025 (tanpa file migrasi baru) dan
diterapkan ke DB lewat ALTER langsung; DB tetap longgar tanpa FK.

Kondisi awal (10 tabel PK TEXT): `users.user_id`, `oauth_accounts.oauth_account_id`,
`sales_profiles.user_id`, `profile_change_requests.request_id`, `notification_prefs.user_id`,
`otp_codes.otp_id`, `roles.role_code`, `user_roles.user_role_id`, `products.product_id`,
`stores.store_id`.

- **Migrasi aman per tabel (satu migrasi per tabel, dalam transaksi):**
  1. `ALTER TABLE t ADD CONSTRAINT chk_len CHECK (char_length(pk) <= N) NOT VALID; VALIDATE CONSTRAINT;`
  2. `ALTER TABLE t ALTER COLUMN pk TYPE VARCHAR(N) USING pk::VARCHAR(N);`
  3. FK anak ikut `TYPE VARCHAR(N)` berpasangan dalam migrasi sama.
  4. `ANALYZE t;` rollback = `TYPE TEXT` (selalu aman, longgar).
- **Panjang baku:** id ULID/UUID `VARCHAR(26/36)`; `role_code VARCHAR(32)`;
  `reference/payout_number/ticket_number VARCHAR(64)`; `client_request_id VARCHAR(64)`;
  `nik CHAR(16)`; `account_number VARCHAR(20)`; `channel CHAR(2)`; `period CHAR(7)`.
- **Aturan tabel baru (§4):** PK wajib `VARCHAR(n)` (bukan TEXT/SERIAL);
  FK wajib tipe+panjang sama dengan PK induk; UNIQUE untuk `reference/payout_number/
  ticket_number/receipt_code/client_request_id`; INDEX FK + kolom filter/sort.
- **Urutan:** Batch 5 setelah modul stabil; dahulukan tabel tanpa anak
  (`otp_codes, notification_prefs`), terakhir `users, stores, products`.

## 7. Unresolved (tetap terbuka)

- BRD `BRD_eduSales_EPMS_v1.docx` (66KB) + `docs/TASKLIST.md` (M01-M48/D04-D10) belum diparse —
  kebutuhan di atas dari mock/tipe, bukan kutipan BRD.
- Tabrakan rute `/hy/sales` (tab katalog vs `hy/sales/index.tsx` daftar) belum verifikasi runtime.
- Beberapa file HY mirror belum dibuka langsung (dianggap identik FL/OL dari pola+listing).
- `NOTIF_BASE_URL/NOTIF_KEY` (app.ts:156) -> ujung NestJS belum diverifikasi; Baileys session
  `auth_info`, `views/`, test notif belum dipindai.
- Push-token/device registration: ✅ SELESAI 2026-11-30 —
  `POST+DELETE /api/v1/notifications/devices` + tabel `devices` (migrasi 024).
  Sisa terbuka: signed-URL vs CDN publik materi, sinkron TrainingState lintas perangkat.
- `OlHomeScreen` kartu uang, `/fl/activity` feed, duplikasi 3-role detail belum dibuka.

## 8. Tindak lanjut audit kontrak 2026-11-30

Audit app-vs-API level field/flow (5 auditor paralel + sintesis, 99 temuan:
8 BLOCKER + 43 MAJOR + 48 MINOR). Yang diimplementasikan di API:

- **BLOCKER (8/8):** register identifier-only (+kirim ulang OTP saat
  unverified), OTP via identifier + flag `needsPhone` + gate HP di KYC,
  simpan channel/region + master wilayah, review KYC + aktivasi HRD
  (profil + role + kode sales), approve pengajuan profil/M45, endpoint
  sesi routing, refresh token + blokir suspended.
- **MAJOR:** summary katalog, description tiket, saleId+type
  request, guard revisi 409 (sales/online/visits), agregat tanpa draf,
  duplikat nota case-insensitive, clientRequestId follow-up opsional,
  filter riwayat toko, upload HEIC/MOV, kanal lupa-password, alias
  password, metrik extra + label info, riwayat quiz, unduh materi
  berotorisasi, retry receiptCode, pencarian help, `phone` di user.
- **Dokumen:** sisanya (mapping `*_id`→`id`, envelope, paging,
  null→undefined, format tanggal, batas validasi klien) dipetakan di
  `docs/mobile-client-contract.md` — dikerjakan sekali di apiClient,
  bukan per modul.

Sisa terbuka: signed-URL materi, sinkron TrainingState lintas
perangkat, favorit produk, metrik platform terverifikasi (kini dari
isian sales). OTP email ✅ SELESAI 2026-11-30 (notifikasi digabung ke
API: Baileys seproses + SMTP; edusales-notif tidak dipakai lagi —
lihat README bagian "Modul WhatsApp & Email").

## 9. Sumber evidence (audit awal)

- Prior 5 (visits/sales/catalog/stores/online/materials, 23 pages, TIDAK PERLU cart/stok/retur).
- Prior 2 (uang: komisi 3 tab, payout batch otomatis, dispute, target/KPI, tanpa leaderboard/dompet).
- Prior 4 (engagement: dashboard/target/notif/training/materi/help/tiket, mock lokal).
- Prior 1 (akun+onboarding: profil/KYC/status/revisi, tanpa PIN, request lokal).
- Prior 3 (API: 29 endpoint, 10 tabel PK TEXT, BUG stores q, tanpa N+1/SQLi, tanpa upload plugin).
- Prior 6 (critic: 7 modul vs 17 fitur, 132 route files, WA 7 endpoint, 11 tests, BRD+docs).
- Prior 7 (guards `_layout.tsx:51-71`, `access.ts:3-15`, mock-only M10/M12/M25-M26, prefix app.ts:135-173).
