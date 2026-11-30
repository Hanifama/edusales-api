-- 017_ol_sales.sql — user Sales OL + komisi manual_admin contoh (M35-M38, M40).
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- Akun seed (development saja):
--   dewi.anggraini@example.com / password123  (role sales_ol)
--
-- Isi komisi disalin dari mock aplikasi (mockOlCommissionSummary/Items/
-- Payouts/Disputes) agar layar Komisi OL mode manual_admin langsung terisi:
-- estimasi 0 (menunggu penetapan Admin), 2 item approved, 1 payout sukses.

INSERT INTO users (user_id, name, email, username, password_hash, phone, phone_verified_at, address) VALUES (
  'b2b2b2b2-0000-4000-8000-000000000003',
  'Dewi Anggraini',
  'dewi.anggraini@example.com',
  'dewi_anggraini',
  '$2b$10$MG01.yV5CeEqjAnMLlr9/.49wSE4uHY5ca4GJw5hO7loyFC1aWBne',
  '081234567891',
  now(),
  'Jl. Asia Afrika No. 45, Bandung'
)
ON CONFLICT (email) DO NOTHING;

INSERT INTO user_roles (user_role_id, user_id, role_code) VALUES
  ('c3c3c3c3-0000-4000-8000-000000000003', 'b2b2b2b2-0000-4000-8000-000000000003', 'sales_ol')
ON CONFLICT DO NOTHING;

INSERT INTO sales_profiles (
  user_id, sales_code, channel, channel_label, region,
  supervisor_name, supervisor_role, status, activated_at,
  bank_name, bank_account_number, bank_account_holder, bank_verification
) VALUES (
  'b2b2b2b2-0000-4000-8000-000000000003',
  'D-OL-000032',
  'OL',
  'Sales Online (OL)',
  'Bandung',
  'Rina Wijaya',
  'Regional Manager',
  'active',
  '2026-11-10',
  'Bank Mandiri',
  '1234567890',
  'Dewi Anggraini',
  'verified'
)
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO commission_items (
  item_id, sales_id, sale_id, activity_id, period, reference_number,
  transaction_type, source_label, product_name, sale_amount, rate_percent,
  commission_amount, rule_version, at, status, note, payout_id
) VALUES
  (
    'ci-ol-1', 'b2b2b2b2-0000-4000-8000-000000000003', NULL, NULL, '2026-11',
    'ACT-OL-089', 'activity', 'TikTok Live Parenting & Edukasi',
    'Flash Sale Buku Cerita Anak Interaktif',
    10000000, 10, 1000000, 'Penetapan Admin OL',
    now() - interval '6 days', 'approved',
    'Ditetapkan Admin setelah review Live TikTok (closing 10 paket), siap payout 28 Nov 2026',
    NULL
  ),
  (
    'ci-ol-2', 'b2b2b2b2-0000-4000-8000-000000000003', NULL, NULL, '2026-11',
    'ACT-OL-084', 'activity', 'Broadcast WA Mitra Sekolah',
    'Paket Belajar Tematik SD Kelas 1-6',
    5500000, 10, 550000, 'Penetapan Admin OL',
    now() - interval '11 days', 'approved',
    'Insentif kampanye WA & closing 2 paket sekolah oleh Admin Finance',
    NULL
  ),
  (
    'ci-ol-3', 'b2b2b2b2-0000-4000-8000-000000000003', NULL, NULL, '2026-10',
    'ACT-OL-071', 'activity', 'Instagram Reels Katalog Herbal',
    'HerbaFit+ Suplemen Daya Tahan Tubuh',
    12000000, 10, 1200000, 'Penetapan Admin OL',
    now() - interval '33 days', 'paid',
    'Ditetapkan Admin setelah verifikasi closing kampanye IG Reels',
    'pay-ol-1'
  )
ON CONFLICT (item_id) DO NOTHING;

INSERT INTO payouts (
  payout_id, payout_number, sales_id, period_label, scheduled_date, paid_at,
  status, gross_amount, tax_deduction, admin_fee, net_amount,
  bank_name, account_number, account_holder, transfer_reference, failed_reason
) VALUES (
  'pay-ol-1', 'PAY-OL-202611-01', 'b2b2b2b2-0000-4000-8000-000000000003',
  'Periode Oktober 2026', '2026-11-05', now() - interval '25 days',
  'success', 1200000, 30000, 6500, 1163500,
  'Bank Mandiri', '1234567890', 'Dewi Anggraini', 'TRF-MDR-OL-902114', NULL
)
ON CONFLICT (payout_id) DO NOTHING;

INSERT INTO commission_disputes (
  dispute_id, ticket_number, sales_id, client_request_id, category,
  sale_reference, description, expected_amount, status, admin_note
) VALUES (
  'disp-ol-1', 'DSP-OL-202611-002', 'b2b2b2b2-0000-4000-8000-000000000003', 'seed-ol-disp-1',
  'missing_commission', 'ACT-OL-080',
  'Aktivitas Live Instagram tanggal 15 Nov sudah disetujui dan menghasilkan 4 transaksi WA, namun komisi belum diinput.',
  NULL, 'under_review', 'Sedang ditinjau Admin untuk pencocokan bukti closing sebelum penetapan nominal.'
)
ON CONFLICT (dispute_id) DO NOTHING;
