-- 014_follow_ups.sql — jadwal tindak lanjut kunjungan toko.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- Status tersimpan hanya scheduled|completed|cancelled; overdue
-- DIHITUNG (scheduled_at < now) seperti aplikasi, bukan disimpan.

CREATE TABLE IF NOT EXISTS follow_ups (
  follow_up_id VARCHAR(36) PRIMARY KEY,
  store_id VARCHAR(36),
  sales_id VARCHAR(36),
  client_request_id VARCHAR(100) UNIQUE,
  scheduled_at TIMESTAMPTZ,
  remind_before_minutes INTEGER,
  note VARCHAR(500),
  status VARCHAR(20),
  visit_id VARCHAR(36),
  notification_id VARCHAR(200),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Daftar milik sales diurut jadwal: filter utama + badge pending.
CREATE INDEX IF NOT EXISTS follow_ups_sales_scheduled ON follow_ups (sales_id, scheduled_at ASC);
-- Jadwal per toko (kartu follow-up di beranda/detail toko).
CREATE INDEX IF NOT EXISTS follow_ups_store_scheduled ON follow_ups (store_id, scheduled_at ASC);
