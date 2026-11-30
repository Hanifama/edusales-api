-- 005_stores.sql — 3 toko contoh milik Rizky (id stabil s1-s3).
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).

INSERT INTO stores (
  store_id, owner_user_id, client_request_id, name, address, pic, phone,
  region, status, visit_count, sales_total, last_visit_on
) VALUES
  (
    's1', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-s1',
    'Toko Sejahtera', 'Jl. Melati No. 12, Jakarta Selatan', 'Hendra Gunawan',
    '081234567890', 'Jakarta Selatan', 'active', 3, 4250000, '2026-11-12'
  ),
  (
    's2', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-s2',
    'Mitra Makmur', 'Jl. Contoh No. 10, Bandung', 'Yuni Astuti',
    '082198765432', 'Bandung', 'followup', 1, 750000, '2026-11-10'
  ),
  (
    's3', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-s3',
    'Sumber Rejeki', 'Jl. Contoh No. 10, Depok', 'Dedi Supriadi',
    '085711223344', 'Depok', 'active', 5, 6800000, '2026-11-08'
  )
ON CONFLICT (store_id) DO NOTHING;
