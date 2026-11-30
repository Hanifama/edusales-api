-- 015_online_activities.sql — aktivitas digital sales online + bukti + timeline.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- extra JSONB menampung isian khusus jenis (skema formConfig aplikasi);
-- revision_of menunjuk activity_id versi sebelumnya (B03).

CREATE TABLE IF NOT EXISTS online_activities (
  activity_id VARCHAR(36) PRIMARY KEY,
  sales_id VARCHAR(36),
  client_request_id VARCHAR(100) UNIQUE,
  type VARCHAR(20),
  title TEXT,
  platform TEXT,
  product_id VARCHAR(36),
  product_name TEXT,
  product_sku TEXT,
  at TIMESTAMPTZ,
  description VARCHAR(200),
  extra JSONB,
  schema_version INTEGER,
  status VARCHAR(20),
  revision_of VARCHAR(36),
  reason TEXT,
  version INTEGER,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Riwayat milik sales diurut waktu: filter utama daftar aktivitas.
CREATE INDEX IF NOT EXISTS online_sales_at ON online_activities (sales_id, at DESC);
-- Filter jenis + status (beranda OL, target per jenis promosi).
CREATE INDEX IF NOT EXISTS online_type_status ON online_activities (type, status);

CREATE TABLE IF NOT EXISTS online_evidence (
  evidence_id VARCHAR(36) PRIMARY KEY,
  activity_id VARCHAR(36),
  file_url TEXT,
  kind VARCHAR(10),
  name TEXT,
  size_bytes BIGINT,
  sort_order INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Bukti selalu diambil per aktivitas (detail).
CREATE INDEX IF NOT EXISTS online_evidence_activity ON online_evidence (activity_id);

CREATE TABLE IF NOT EXISTS online_review_events (
  event_id VARCHAR(36) PRIMARY KEY,
  activity_id VARCHAR(36),
  status VARCHAR(20),
  at TIMESTAMPTZ,
  actor_name TEXT,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Timeline selalu diambil per aktivitas (detail).
CREATE INDEX IF NOT EXISTS online_events_activity ON online_review_events (activity_id);
