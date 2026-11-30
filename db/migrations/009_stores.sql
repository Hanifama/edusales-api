-- 009_stores.sql — master toko sales.
-- Counter kunjungan/penjualan didenormalisasi; diisi modul visits/sales.

CREATE TABLE IF NOT EXISTS stores (
  store_id VARCHAR(36) PRIMARY KEY,
  owner_user_id VARCHAR(36),
  client_request_id VARCHAR(100),
  name VARCHAR(200),
  address TEXT,
  pic VARCHAR(100),
  phone VARCHAR(20),
  region VARCHAR(100),
  photo_url TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  accuracy DOUBLE PRECISION,
  status VARCHAR(20) DEFAULT 'active',
  visit_count INTEGER DEFAULT 0,
  sales_total BIGINT DEFAULT 0,
  last_visit_on DATE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Idempotency pembuatan toko.
CREATE UNIQUE INDEX IF NOT EXISTS stores_client_request_id_unique ON stores (client_request_id);

-- Cakupan toko milik satu sales.
CREATE INDEX IF NOT EXISTS stores_owner_user_id_idx ON stores (owner_user_id);

-- Filter wilayah dan status.
CREATE INDEX IF NOT EXISTS stores_region_idx ON stores (region);
CREATE INDEX IF NOT EXISTS stores_status_idx ON stores (status);

-- Pencarian duplikat by nomor ternormalisasi.
CREATE INDEX IF NOT EXISTS stores_phone_digits_idx ON stores ((regexp_replace(phone, '\D', '', 'g')));
