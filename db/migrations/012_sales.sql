-- 012_sales.sql — penjualan lapangan + item + bukti + timeline + request.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- reference TIDAK unique: nota ganda hanya peringatan (duplicateReference),
-- bukan blokir. revision_of menunjuk sale_id versi sebelumnya; baris lama
-- dikunci, perbaikan menjadi baris baru.

CREATE TABLE IF NOT EXISTS sales (
  sale_id VARCHAR(36) PRIMARY KEY,
  store_id VARCHAR(36),
  sales_id VARCHAR(36),
  client_request_id VARCHAR(100) UNIQUE,
  at TIMESTAMPTZ,
  reference VARCHAR(100),
  customer_name TEXT,
  source VARCHAR(20),
  activity_id VARCHAR(36),
  total NUMERIC,
  status VARCHAR(20),
  revision_of VARCHAR(36),
  reason TEXT,
  note VARCHAR(300),
  version INTEGER,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Riwayat milik sales diurut waktu: filter utama daftar penjualan.
CREATE INDEX IF NOT EXISTS sales_sales_at ON sales (sales_id, at DESC);
-- Agregasi per toko (sales_total, aktivitas toko).
CREATE INDEX IF NOT EXISTS sales_store_at ON sales (store_id, at DESC);
-- Antrean validasi + kartu total tervalidasi.
CREATE INDEX IF NOT EXISTS sales_status_at ON sales (status, at DESC);
-- Pencarian referensi + deteksi nota ganda.
CREATE INDEX IF NOT EXISTS sales_reference ON sales (reference);

CREATE TABLE IF NOT EXISTS sale_items (
  sale_item_id VARCHAR(36) PRIMARY KEY,
  sale_id VARCHAR(36),
  product_id VARCHAR(36),
  name TEXT,
  unit TEXT,
  quantity INTEGER,
  price NUMERIC,
  discount NUMERIC,
  sort_order INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Item selalu diambil per penjualan (detail).
CREATE INDEX IF NOT EXISTS sale_items_sale ON sale_items (sale_id);

CREATE TABLE IF NOT EXISTS sale_evidence (
  sale_evidence_id VARCHAR(36) PRIMARY KEY,
  sale_id VARCHAR(36),
  file_url TEXT,
  sort_order INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Bukti selalu diambil per penjualan (detail + hitungan daftar).
CREATE INDEX IF NOT EXISTS sale_evidence_sale ON sale_evidence (sale_id);

-- Timeline status: BRD mewajibkan tiap perubahan menyimpan aktor,
-- waktu, dan alasan (bila relevan).
CREATE TABLE IF NOT EXISTS sale_status_events (
  sale_event_id VARCHAR(36) PRIMARY KEY,
  sale_id VARCHAR(36),
  status VARCHAR(20),
  at TIMESTAMPTZ,
  actor_name TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Timeline selalu diambil per penjualan (detail).
CREATE INDEX IF NOT EXISTS sale_events_sale ON sale_status_events (sale_id);

-- Pengajuan koreksi/pembatalan atas penjualan tervalidasi (M32);
-- baru berlaku setelah direview.
CREATE TABLE IF NOT EXISTS sale_requests (
  request_id VARCHAR(36) PRIMARY KEY,
  sale_id VARCHAR(36),
  sales_id VARCHAR(36),
  client_request_id VARCHAR(100) UNIQUE,
  kind VARCHAR(20),
  sections TEXT[],
  proposed TEXT,
  reason TEXT,
  evidence_urls TEXT[],
  status VARCHAR(20),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Banner pending di detail + antrean review per penjualan.
CREATE INDEX IF NOT EXISTS sale_requests_sale ON sale_requests (sale_id, status);
