-- 026_app_versions.sql — kebijakan versi aplikasi per platform.
-- Dijalankan via: npm run db:migrate
--
-- Satu baris per platform (android|ios): versi minimum yang masih
-- didukung, versi terbaru, flag paksa update, pesan, dan tautan toko.
-- Aplikasi memanggil endpoint check saat dibuka untuk menentukan
-- apakah APK masih didukung, disarankan update, atau wajib update.

CREATE TABLE IF NOT EXISTS app_versions (
  platform VARCHAR(20) PRIMARY KEY,
  min_supported_version VARCHAR(20),
  latest_version VARCHAR(20),
  force_update BOOLEAN DEFAULT false,
  message TEXT,
  store_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
