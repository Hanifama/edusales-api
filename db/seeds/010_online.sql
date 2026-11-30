-- 010_online.sql — user OL contoh (Olivia) + 2 aktivitas digital.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- Akun: olivia.putri@example.com / password123 (hash sama dengan seed Rizky).
-- URL bukti berbentuk URL upload asli; file fisiknya menyusul lewat
-- POST /api/v1/uploads (lihat README > Upload File).

INSERT INTO users (user_id, name, email, username, password_hash, phone, phone_verified_at, address) VALUES
  (
    'd4d4d4d4-0000-4000-8000-000000000004',
    'Olivia Putri',
    'olivia.putri@example.com',
    'olivia_putri',
    '$2b$10$XE1wYaK.D5kQ/RDyhGInKes.Ppu8kNHlITV4Vx4qNQq4iZa8A1WWS',
    '081266677788',
    now(),
    'Jl. Anggrek No. 45, Bandung'
  )
ON CONFLICT (email) DO NOTHING;

INSERT INTO user_roles (user_role_id, user_id, role_code) VALUES
  ('c3c3c3c3-0000-4000-8000-000000000004', 'd4d4d4d4-0000-4000-8000-000000000004', 'sales_ol')
ON CONFLICT DO NOTHING;

INSERT INTO sales_profiles (
  user_id, sales_code, channel, channel_label, region,
  supervisor_name, supervisor_role, status, activated_at,
  bank_name, bank_account_number, bank_account_holder, bank_verification
) VALUES (
  'd4d4d4d4-0000-4000-8000-000000000004',
  'EDU-000124',
  'OL',
  'Sales Online (OL)',
  'Bandung',
  'Rina Wijaya',
  'Regional Manager',
  'active',
  '2026-11-14',
  'Bank BCA',
  '9876543210',
  'Olivia Putri',
  'verified'
)
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO online_activities (
  activity_id, sales_id, client_request_id, type, title, platform,
  product_id, product_name, product_sku, at, description, extra,
  schema_version, status, revision_of, reason, version
) VALUES
  (
    'o1', 'd4d4d4d4-0000-4000-8000-000000000004', 'seed-o1',
    'posting', 'Posting – Serum Herbal 30 ml', 'Instagram',
    'p1', 'Serum Herbal 30 ml', 'SRM-001',
    now() - interval '20 hours',
    'Posting konten edukasi manfaat serum herbal.',
    '{"link": "https://instagram.com/p/contoh"}',
    1, 'approved', NULL, NULL, 1
  ),
  (
    'o2', 'd4d4d4d4-0000-4000-8000-000000000004', 'seed-o2',
    'live', 'Live – Toner Alami 100 ml', 'TikTok Live',
    'p5', 'Toner Alami 100 ml', 'TNR-005',
    now() - interval '50 hours',
    'Siaran langsung demo produk dan tanya jawab.',
    '{"durationMinutes": "60", "peakViewers": "120"}',
    1, 'rm_review', NULL, NULL, 1
  )
ON CONFLICT (activity_id) DO NOTHING;

INSERT INTO online_evidence (evidence_id, activity_id, file_url, kind, name, size_bytes, sort_order) VALUES
  ('oe1', 'o1', 'http://localhost:3000/uploads/online/seed-o1-1.png', 'image', 'tangkapan-layar.png', 245000, 1),
  ('oe2', 'o2', 'http://localhost:3000/uploads/online/seed-o2-1.mp4', 'video', 'rekaman-live.mp4', 12500000, 1)
ON CONFLICT (evidence_id) DO NOTHING;

INSERT INTO online_review_events (event_id, activity_id, status, at, actor_name, note) VALUES
  ('ov1', 'o1', 'submitted', now() - interval '20 hours', 'Olivia Putri', NULL),
  ('ov2', 'o1', 'rm_review', now() - interval '18 hours', 'Regional Manager', NULL),
  ('ov3', 'o1', 'approved', now() - interval '14 hours', 'Regional Manager', 'Aktivitas sesuai dengan bukti.'),
  ('ov4', 'o2', 'submitted', now() - interval '50 hours', 'Olivia Putri', NULL),
  ('ov5', 'o2', 'rm_review', now() - interval '48 hours', 'Regional Manager', NULL)
ON CONFLICT (event_id) DO NOTHING;
