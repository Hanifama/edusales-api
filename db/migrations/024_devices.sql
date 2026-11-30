-- 024_devices.sql — token push perangkat untuk Expo Push Notification (M39).
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- Satu token push unik global; bila didaftarkan user lain (ganti akun
-- di HP yang sama), kepemilikan berpindah ke pendaftar terakhir.

CREATE TABLE IF NOT EXISTS devices (
  device_id VARCHAR(36) PRIMARY KEY,
  sales_id VARCHAR(36),
  push_token TEXT UNIQUE,
  platform VARCHAR(20),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Perangkat milik sales.
CREATE INDEX IF NOT EXISTS devices_sales ON devices (sales_id);
