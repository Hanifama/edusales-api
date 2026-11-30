-- 007_sales.sql — 3 penjualan contoh milik Rizky (id stabil j1-j3).
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- URL bukti berbentuk URL upload asli; file fisiknya menyusul lewat
-- POST /api/v1/uploads (lihat README > Upload File).

INSERT INTO sales (
  sale_id, store_id, sales_id, client_request_id, at, reference,
  customer_name, source, activity_id, total, status, revision_of,
  reason, note, version
) VALUES
  (
    'j1', 's1', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-j1',
    now() - interval '5 hours', 'INV-2611-001', 'Toko Sejahtera',
    'field', 'v1', 480000, 'submitted', NULL, NULL, '', 1
  ),
  (
    'j2', 's2', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-j2',
    now() - interval '30 hours', 'INV-2611-002', 'Mitra Makmur',
    'field', NULL, 480000, 'validated', NULL, NULL, '', 1
  ),
  (
    'j3', 's3', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-j3',
    now() - interval '60 hours', 'NOTA-0457', 'Sumber Rejeki',
    'field', NULL, 392000, 'needs_revision', NULL,
    'Foto nota tidak terbaca, mohon unggah ulang.', '', 1
  )
ON CONFLICT (sale_id) DO NOTHING;

INSERT INTO sale_items (
  sale_item_id, sale_id, product_id, name, unit, quantity, price, discount, sort_order
) VALUES
  ('ji1', 'j1', 'p1', 'Serum Herbal 30 ml', 'botol', 3, 125000, 25000, 1),
  ('ji2', 'j1', 'p5', 'Toner Alami 100 ml', 'botol', 2, 65000, 0, 2),
  ('ji3', 'j2', 'p3', 'Sabun Herbal (karton isi 12)', 'karton', 2, 240000, 0, 1),
  ('ji4', 'j3', 'p2', 'Krim Wajah Malam', 'pcs', 4, 98000, 0, 1)
ON CONFLICT (sale_item_id) DO NOTHING;

INSERT INTO sale_evidence (sale_evidence_id, sale_id, file_url, sort_order) VALUES
  ('je1', 'j1', 'http://localhost:3000/uploads/sales/seed-j1-1.jpg', 1),
  ('je2', 'j2', 'http://localhost:3000/uploads/sales/seed-j2-1.jpg', 1),
  ('je3', 'j2', 'http://localhost:3000/uploads/sales/seed-j2-2.jpg', 2),
  ('je4', 'j3', 'http://localhost:3000/uploads/sales/seed-j3-1.jpg', 1)
ON CONFLICT (sale_evidence_id) DO NOTHING;

INSERT INTO sale_status_events (
  sale_event_id, sale_id, status, at, actor_name, reason
) VALUES
  ('jv1', 'j1', 'submitted', now() - interval '5 hours', 'Rizky Ramadhan', NULL),
  ('jv2', 'j2', 'submitted', now() - interval '30 hours', 'Rizky Ramadhan', NULL),
  ('jv3', 'j2', 'validated', now() - interval '27 hours', 'Validator', NULL),
  ('jv4', 'j3', 'submitted', now() - interval '60 hours', 'Rizky Ramadhan', NULL),
  ('jv5', 'j3', 'needs_revision', now() - interval '57 hours', 'Validator',
    'Foto nota tidak terbaca, mohon unggah ulang.')
ON CONFLICT (sale_event_id) DO NOTHING;
