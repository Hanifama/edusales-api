-- 006_visits.sql — 4 kunjungan contoh milik Rizky (id stabil v1-v4).
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- URL foto berbentuk URL upload asli; file fisiknya menyusul lewat
-- POST /api/v1/uploads (lihat README > Upload File).

INSERT INTO visits (
  visit_id, store_id, sales_id, client_request_id, at, result, note,
  latitude, longitude, accuracy, status, revision_of, revision_reason, version
) VALUES
  (
    'v1', 's1', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-v1',
    now() - interval '3 hours', 'interested', 'Tertarik paket baru.',
    -6.2607, 106.8104, 8, 'submitted', NULL, NULL, 1
  ),
  (
    'v2', 's2', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-v2',
    now() - interval '26 hours', 'follow_up', 'Follow-up minggu depan.',
    -6.872, 107.542, 15, 'approved', NULL, NULL, 1
  ),
  (
    'v3', 's3', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-v3',
    now() - interval '50 hours', 'visited', '',
    -6.39, 106.82, 15, 'needs_revision', NULL,
    'Foto bukti kurang jelas, mohon ambil ulang di depan toko.', 1
  ),
  (
    'v4', 's3', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-v4',
    now() - interval '2 hours', 'visited', 'Foto sudah diambil ulang.',
    -6.39, 106.82, 10, 'rm_review', 'v3', NULL, 2
  )
ON CONFLICT (visit_id) DO NOTHING;

INSERT INTO visit_photos (visit_photo_id, visit_id, photo_url, sort_order) VALUES
  ('vp1', 'v1', 'http://localhost:3000/uploads/visits/seed-v1-1.jpg', 1),
  ('vp2', 'v1', 'http://localhost:3000/uploads/visits/seed-v1-2.jpg', 2),
  ('vp3', 'v2', 'http://localhost:3000/uploads/visits/seed-v2-1.jpg', 1),
  ('vp4', 'v3', 'http://localhost:3000/uploads/visits/seed-v3-1.jpg', 1),
  ('vp5', 'v4', 'http://localhost:3000/uploads/visits/seed-v4-1.jpg', 1)
ON CONFLICT (visit_photo_id) DO NOTHING;
