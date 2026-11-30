-- 003_roles.sql — master 8 role BRD + role user seed.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).

INSERT INTO roles (role_code, name, description) VALUES
  ('sales_fl', 'Sales FL', 'Sales lapangan: toko, kunjungan, penjualan.'),
  ('sales_ol', 'Sales OL', 'Sales online: aktivitas digital, bukti, penjualan.'),
  ('sales_hy', 'Sales HY', 'Sales hybrid: akses lapangan dan online.'),
  ('regional_manager', 'Regional Manager', 'Review dan monitoring tim wilayah.'),
  ('sales_head', 'Sales Head', 'Approval dan monitoring lintas wilayah.'),
  ('hrd', 'HRD', 'KYC, kelengkapan, training, dan aktivasi.'),
  ('mis_admin', 'MIS / Admin', 'Master data, role, dan konfigurasi.'),
  ('finance', 'Finance', 'Verifikasi komisi dan pencatatan payout.')
ON CONFLICT DO NOTHING;

INSERT INTO user_roles (user_role_id, user_id, role_code) VALUES
  ('c3c3c3c3-0000-4000-8000-000000000001', 'a1a1a1a1-0000-4000-8000-000000000001', 'mis_admin'),
  ('c3c3c3c3-0000-4000-8000-000000000002', 'b2b2b2b2-0000-4000-8000-000000000002', 'sales_fl')
ON CONFLICT DO NOTHING;
