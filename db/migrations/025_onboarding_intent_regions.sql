-- 025_onboarding_intent_regions.sql — pilihan channel/wilayah calon sales,
-- master wilayah, kunci idempotency KYC, review pengajuan profil, dan
-- counter kode sales. Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.

-- Pilihan channel + wilayah dari ChannelScreen (tahap draft sebelum KYC).
CREATE TABLE IF NOT EXISTS onboarding_intent (
  user_id VARCHAR(36) PRIMARY KEY,
  channel CHAR(2),
  region_slug VARCHAR(60),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Master wilayah untuk onboarding dan operasional (pengganti
-- sampleRegions di aplikasi; slug nilai kanonis, name label tampil).
CREATE TABLE IF NOT EXISTS regions (
  slug VARCHAR(60) PRIMARY KEY,
  name VARCHAR(100),
  sort_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS regions_sort ON regions (sort_order);

-- Counter kode sales per prefix (EDU-, D-OL-) untuk aktivasi HRD.
CREATE TABLE IF NOT EXISTS sales_code_counters (
  prefix VARCHAR(10) PRIMARY KEY,
  last_seq INTEGER
);

-- Kunci idempotency pengajuan KYC: cegah double-submit balapan.
CREATE UNIQUE INDEX IF NOT EXISTS kyc_applications_client_request
  ON kyc_applications (client_request_id);

-- Kolom hasil review HRD pada pengajuan perubahan profil (M45).
ALTER TABLE profile_change_requests ADD COLUMN IF NOT EXISTS reviewer_note TEXT;
ALTER TABLE profile_change_requests ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE profile_change_requests ADD COLUMN IF NOT EXISTS reviewed_by VARCHAR(36);

-- Antrean review pengajuan profil HRD.
CREATE INDEX IF NOT EXISTS profile_change_requests_status
  ON profile_change_requests (status, requested_at);
