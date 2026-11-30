-- 018_commissions.sql — rincian komisi, payout batch, dan sengketa.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- Item komisi snapshot nilai transaksi agar tetap benar walau data
-- penjualan berubah. Payout dibuat finance sebagai batch (bukan
-- withdraw manual); nomor tiket sengketa dari counter per periode.

CREATE TABLE IF NOT EXISTS commission_items (
  item_id VARCHAR(36) PRIMARY KEY,
  sales_id VARCHAR(36),
  sale_id VARCHAR(36),
  activity_id VARCHAR(36),
  period CHAR(7),
  reference_number TEXT,
  transaction_type VARCHAR(20),
  source_label TEXT,
  product_name TEXT,
  sale_amount NUMERIC,
  rate_percent NUMERIC,
  commission_amount NUMERIC,
  rule_version TEXT,
  at TIMESTAMPTZ,
  status VARCHAR(20),
  note TEXT,
  payout_id VARCHAR(36),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Rincian + ringkasan milik sales per periode dan status.
CREATE INDEX IF NOT EXISTS commission_sales_period ON commission_items (sales_id, period, status);
-- Daftar transaksi dalam satu payout.
CREATE INDEX IF NOT EXISTS commission_payout ON commission_items (payout_id);

CREATE TABLE IF NOT EXISTS payouts (
  payout_id VARCHAR(36) PRIMARY KEY,
  payout_number VARCHAR(64) UNIQUE,
  sales_id VARCHAR(36),
  period_label TEXT,
  scheduled_date DATE,
  paid_at TIMESTAMPTZ,
  status VARCHAR(20),
  gross_amount NUMERIC,
  tax_deduction NUMERIC,
  admin_fee NUMERIC,
  net_amount NUMERIC,
  bank_name TEXT,
  account_number TEXT,
  account_holder TEXT,
  transfer_reference TEXT,
  failed_reason TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Riwayat pencairan milik sales diurut jadwal.
CREATE INDEX IF NOT EXISTS payouts_sales_scheduled ON payouts (sales_id, scheduled_date DESC);

CREATE TABLE IF NOT EXISTS commission_disputes (
  dispute_id VARCHAR(36) PRIMARY KEY,
  ticket_number VARCHAR(64) UNIQUE,
  sales_id VARCHAR(36),
  client_request_id VARCHAR(100) UNIQUE,
  category VARCHAR(30),
  sale_reference TEXT,
  description TEXT,
  expected_amount NUMERIC,
  status VARCHAR(20),
  admin_note TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Daftar sengketa milik sales diurut terbaru.
CREATE INDEX IF NOT EXISTS disputes_sales_created ON commission_disputes (sales_id, created_at DESC);

-- Counter nomor tiket per periode YYYYMM (atomic via upsert).
CREATE TABLE IF NOT EXISTS dispute_counters (
  period CHAR(6) PRIMARY KEY,
  last_seq INTEGER
);
