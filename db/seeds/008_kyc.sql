-- 008_kyc.sql — pengajuan KYC Rizky yang sudah disetujui.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- URL dokumen berbentuk URL upload asli; file fisiknya menyusul lewat
-- POST /api/v1/uploads (lihat README > Upload File).

INSERT INTO kyc_applications (
  user_id, full_name, nik, address, bank_name, account_number,
  account_holder, status, reviewer_note, fix_sections, section_notes,
  version, submitted_at
) VALUES (
  'b2b2b2b2-0000-4000-8000-000000000002',
  'Rizky Ramadhan', '3174010101900001', 'Jl. Merdeka No. 123, Jakarta',
  'Bank Mandiri', '1234567890', 'Rizky Ramadhan',
  'approved', NULL, ARRAY[]::TEXT[], '{}', 1, now() - interval '30 days'
)
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO kyc_documents (kyc_document_id, user_id, kind, file_url, version) VALUES
  ('kd1', 'b2b2b2b2-0000-4000-8000-000000000002', 'ktp',
    'http://localhost:3000/uploads/kyc/seed-ktp-rizky.jpg', 1),
  ('kd2', 'b2b2b2b2-0000-4000-8000-000000000002', 'selfie',
    'http://localhost:3000/uploads/kyc/seed-selfie-rizky.jpg', 1)
ON CONFLICT (kyc_document_id) DO NOTHING;

INSERT INTO kyc_versions (kyc_version_id, user_id, version, submitted_at, result_label, snapshot) VALUES
  (
    'kv1', 'b2b2b2b2-0000-4000-8000-000000000002', 1, now() - interval '30 days', 'Disetujui',
    '{"fullName": "Rizky Ramadhan", "nik": "3174010101900001", "address": "Jl. Merdeka No. 123, Jakarta", "bankName": "Bank Mandiri", "accountNumber": "1234567890", "accountHolder": "Rizky Ramadhan"}'
  )
ON CONFLICT (kyc_version_id) DO NOTHING;
