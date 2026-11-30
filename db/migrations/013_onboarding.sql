-- 013_onboarding.sql — pengajuan KYC, dokumen, dan riwayat versi.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- Satu user satu pengajuan aktif (PK user_id); foto KTP/selfie disimpan
-- per versi agar revisi tidak menimpa bukti lama.

CREATE TABLE IF NOT EXISTS kyc_applications (
  user_id VARCHAR(36) PRIMARY KEY,
  full_name TEXT,
  nik CHAR(16) UNIQUE,
  address TEXT,
  bank_name TEXT,
  account_number VARCHAR(20),
  account_holder TEXT,
  status VARCHAR(20),
  reviewer_note TEXT,
  fix_sections TEXT[],
  section_notes JSONB,
  version INTEGER,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Antrean review HRD: filter status diurut waktu pengajuan.
CREATE INDEX IF NOT EXISTS kyc_status_submitted ON kyc_applications (status, submitted_at);

CREATE TABLE IF NOT EXISTS kyc_documents (
  kyc_document_id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36),
  kind VARCHAR(10),
  file_url TEXT,
  version INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Dokumen selalu diambil per user (status + revisi).
CREATE INDEX IF NOT EXISTS kyc_docs_user ON kyc_documents (user_id, kind);

CREATE TABLE IF NOT EXISTS kyc_versions (
  kyc_version_id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36),
  version INTEGER,
  submitted_at TIMESTAMPTZ,
  result_label TEXT,
  snapshot JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Riwayat pengajuan per user terurut versi.
CREATE INDEX IF NOT EXISTS kyc_versions_user ON kyc_versions (user_id, version);
