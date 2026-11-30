-- 020_notifications.sql — notifikasi aplikasi + status baca siaran.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- sales_id NULL = siaran (channel FL/OL/HY/ALL); is_read di baris hanya
-- untuk personal, status baca siaran per user di notification_reads.

CREATE TABLE IF NOT EXISTS notifications (
  notification_id VARCHAR(36) PRIMARY KEY,
  sales_id VARCHAR(36),
  category VARCHAR(20),
  title TEXT,
  message TEXT,
  target_route TEXT,
  ref_id VARCHAR(100),
  channel CHAR(3),
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Kotak masuk personal terbaru dulu.
CREATE INDEX IF NOT EXISTS notifications_sales_created ON notifications (sales_id, created_at DESC);
-- Siaran per channel terbaru dulu.
CREATE INDEX IF NOT EXISTS notifications_channel_created ON notifications (channel, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_reads (
  read_id VARCHAR(36) PRIMARY KEY,
  notification_id VARCHAR(36),
  sales_id VARCHAR(36),
  read_at TIMESTAMPTZ DEFAULT now()
);

-- Satu baris baca per user per siaran.
CREATE UNIQUE INDEX IF NOT EXISTS notification_reads_unique ON notification_reads (notification_id, sales_id);
CREATE INDEX IF NOT EXISTS notification_reads_sales ON notification_reads (sales_id);
