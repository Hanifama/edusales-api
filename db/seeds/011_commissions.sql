-- 011_commissions.sql — komisi, payout, dan sengketa contoh milik Rizky.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- Item ci-1/ci-2 konsisten dengan penjualan seed j1/j2 (5% dari total).

INSERT INTO commission_items (
  item_id, sales_id, sale_id, activity_id, period, reference_number,
  transaction_type, source_label, product_name, sale_amount, rate_percent,
  commission_amount, rule_version, at, status, note, payout_id
) VALUES
  (
    'ci-1', 'b2b2b2b2-0000-4000-8000-000000000002', 'j1', NULL, '2026-11',
    'INV-2611-001', 'sale', 'Toko Sejahtera', 'Serum Herbal 30 ml +1 produk',
    480000, 5, 24000, 'Skema Reguler FL v2.0',
    now() - interval '5 hours', 'estimated', 'Menunggu validasi penjualan.', NULL
  ),
  (
    'ci-2', 'b2b2b2b2-0000-4000-8000-000000000002', 'j2', NULL, '2026-11',
    'INV-2611-002', 'sale', 'Mitra Makmur', 'Sabun Herbal (karton isi 12)',
    480000, 5, 24000, 'Skema Reguler FL v2.0',
    now() - interval '30 hours', 'approved', 'Disetujui finance, menunggu batch payout.', NULL
  ),
  (
    'ci-3', 'b2b2b2b2-0000-4000-8000-000000000002', NULL, NULL, '2026-10',
    'INV-2610-019', 'sale', 'Toko Sejahtera', 'Masker Wajah Sachet',
    30000000, 6, 1800000, 'Skema Reguler FL v2.0',
    now() - interval '30 days', 'paid', NULL, 'pay-1'
  ),
  (
    'ci-4', 'b2b2b2b2-0000-4000-8000-000000000002', NULL, NULL, '2026-10',
    'INV-2610-012', 'sale', 'Mitra Makmur', 'Serum Herbal 30 ml',
    40000000, 8.5, 3400000, 'Skema Fasilitas Sekolah v1.2',
    now() - interval '32 days', 'paid', NULL, 'pay-1'
  )
ON CONFLICT (item_id) DO NOTHING;

INSERT INTO payouts (
  payout_id, payout_number, sales_id, period_label, scheduled_date, paid_at,
  status, gross_amount, tax_deduction, admin_fee, net_amount,
  bank_name, account_number, account_holder, transfer_reference, failed_reason
) VALUES
  (
    'pay-1', 'PAY-202611-01', 'b2b2b2b2-0000-4000-8000-000000000002',
    'Periode Oktober 2026', '2026-11-10', now() - interval '16 days',
    'success', 5200000, 130000, 2500, 5067500,
    'Bank Mandiri', '1234567890', 'Rizky Ramadhan', 'TRX-MDR-8891029412', NULL
  ),
  (
    'pay-2', 'PAY-202611-02', 'b2b2b2b2-0000-4000-8000-000000000002',
    'Periode November 2026', '2026-11-28', NULL,
    'preparing', 48000, 1200, 2500, 44300,
    'Bank Mandiri', '1234567890', 'Rizky Ramadhan', NULL, NULL
  )
ON CONFLICT (payout_id) DO NOTHING;

INSERT INTO commission_disputes (
  dispute_id, ticket_number, sales_id, client_request_id, category,
  sale_reference, description, expected_amount, status, admin_note
) VALUES (
  'disp-1', 'DSP-202611-001', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-disp-1',
  'missing_commission', 'INV-2611-002',
  'Penjualan sudah tervalidasi namun belum muncul di rincian komisi.',
  24000, 'under_review', 'Sedang dicocokkan dengan laporan finance.'
)
ON CONFLICT (dispute_id) DO NOTHING;

INSERT INTO dispute_counters (period, last_seq) VALUES ('202611', 1)
ON CONFLICT (period) DO NOTHING;
