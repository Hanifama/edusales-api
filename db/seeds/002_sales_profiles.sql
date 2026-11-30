-- 002_sales_profiles.sql — profil sales contoh untuk user seed Rizky.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).

INSERT INTO sales_profiles (
  user_id, sales_code, channel, channel_label, region,
  supervisor_name, supervisor_role, status, activated_at,
  bank_name, bank_account_number, bank_account_holder, bank_verification
) VALUES (
  'b2b2b2b2-0000-4000-8000-000000000002',
  'EDU-000123',
  'FL',
  'Sales Lapangan (FL)',
  'Jakarta',
  'Rina Wijaya',
  'Regional Manager',
  'active',
  '2026-11-14',
  'Bank Mandiri',
  '1234567890',
  'Rizky Ramadhan',
  'verified'
)
ON CONFLICT (user_id) DO NOTHING;

UPDATE users
SET phone = '081234567890', phone_verified_at = now()
WHERE user_id = 'b2b2b2b2-0000-4000-8000-000000000002' AND phone IS NULL;

UPDATE users
SET address = 'Jl. Merdeka No. 123, Jakarta'
WHERE user_id = 'b2b2b2b2-0000-4000-8000-000000000002' AND address IS NULL;
