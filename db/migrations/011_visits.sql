-- 011_visits.sql — kunjungan sales ke toko + foto bukti.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- revision_of menunjuk visit_id versi sebelumnya (rantai revisi B03);
-- versi baru dibuat sebagai baris baru, baris lama dikunci.

CREATE TABLE IF NOT EXISTS visits (
  visit_id VARCHAR(36) PRIMARY KEY,
  store_id VARCHAR(36),
  sales_id VARCHAR(36),
  client_request_id VARCHAR(100) UNIQUE,
  at TIMESTAMPTZ,
  result VARCHAR(20),
  note VARCHAR(300),
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  accuracy DOUBLE PRECISION,
  status VARCHAR(20),
  revision_of VARCHAR(36),
  revision_reason TEXT,
  version INTEGER,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Riwayat milik sales diurut waktu: filter utama daftar kunjungan.
CREATE INDEX IF NOT EXISTS visits_sales_at ON visits (sales_id, at DESC);
-- Agregasi per toko (visit_count, aktivitas toko).
CREATE INDEX IF NOT EXISTS visits_store_at ON visits (store_id, at DESC);
-- Antrean review (RM/SH memfilter status).
CREATE INDEX IF NOT EXISTS visits_status_at ON visits (status, at DESC);

CREATE TABLE IF NOT EXISTS visit_photos (
  visit_photo_id VARCHAR(36) PRIMARY KEY,
  visit_id VARCHAR(36),
  photo_url TEXT,
  sort_order INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Foto selalu diambil per kunjungan (detail + hitungan daftar).
CREATE INDEX IF NOT EXISTS visit_photos_visit ON visit_photos (visit_id);
