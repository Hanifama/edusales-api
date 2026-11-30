-- 016_store_edit_requests.sql — pengajuan perubahan data toko.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- Form edit aplikasi mengirim nilai lengkap + alasan; berlaku setelah
-- direview (modul review menyusul). Satu pending per toko.

CREATE TABLE IF NOT EXISTS store_edit_requests (
  request_id VARCHAR(36) PRIMARY KEY,
  store_id VARCHAR(36),
  sales_id VARCHAR(36),
  client_request_id VARCHAR(100) UNIQUE,
  name TEXT,
  address TEXT,
  pic TEXT,
  phone TEXT,
  region TEXT,
  photo_url TEXT,
  reason TEXT,
  status VARCHAR(20),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Banner pending di detail + antrean review per toko.
CREATE INDEX IF NOT EXISTS store_edit_requests_store ON store_edit_requests (store_id, status);
