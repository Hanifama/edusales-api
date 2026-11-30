-- 018_regions.sql — master wilayah cerminan sampleRegions aplikasi.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- slug = nilai kanonis yang dikirim klien (channel, toko);
-- name = label tampil Indonesia.

INSERT INTO regions (slug, name, sort_order, is_active) VALUES
  ('jakarta', 'Jakarta', 1, true),
  ('bogor-depok', 'Bogor dan Depok', 2, true),
  ('tangerang', 'Tangerang', 3, true),
  ('bekasi', 'Bekasi', 4, true),
  ('bandung', 'Bandung', 5, true),
  ('semarang', 'Semarang', 6, true),
  ('yogyakarta', 'Yogyakarta', 7, true),
  ('surabaya', 'Surabaya', 8, true),
  ('malang', 'Malang', 9, true),
  ('medan', 'Medan', 10, true),
  ('makassar', 'Makassar', 11, true)
ON CONFLICT (slug) DO NOTHING;
