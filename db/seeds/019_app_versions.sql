-- 019_app_versions.sql — kebijakan versi awal android + ios.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- Baseline pra-rilis: minimum = terbaru = 1.0.0, tanpa paksa update.
-- Ubah lewat PUT /api/v1/app-versions/:platform (khusus mis_admin).

INSERT INTO app_versions (
  platform, min_supported_version, latest_version, force_update,
  message, store_url
) VALUES
  (
    'android', '1.0.0', '1.0.0', false,
    'Versi baru tersedia dengan perbaikan dan fitur terbaru.',
    'https://play.google.com/store/apps/details?id=id.edusales.app'
  ),
  (
    'ios', '1.0.0', '1.0.0', false,
    'Versi baru tersedia dengan perbaikan dan fitur terbaru.',
    'https://apps.apple.com/app/id000000000'
  )
ON CONFLICT (platform) DO NOTHING;
