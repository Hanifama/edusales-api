-- 013_notifications.sql — notifikasi contoh untuk Rizky + siaran umum.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).

INSERT INTO notifications (
  notification_id, sales_id, category, title, message,
  target_route, ref_id, channel, is_read, created_at
) VALUES
  (
    'n-1', 'b2b2b2b2-0000-4000-8000-000000000002', 'review',
    'Kunjungan Telah Disetujui',
    'Kunjungan Anda ke Mitra Makmur telah disetujui oleh Regional Manager.',
    '/fl/visits/v2', 'v2', 'FL', false, now() - interval '2 hours'
  ),
  (
    'n-2', 'b2b2b2b2-0000-4000-8000-000000000002', 'revision',
    'Permintaan Perbaikan Kunjungan',
    'Kunjungan ke Sumber Rejeki memerlukan revisi foto bukti yang kurang jelas.',
    '/fl/visits/v3', 'v3', 'FL', false, now() - interval '5 hours'
  ),
  (
    'n-3', NULL, 'announcement',
    'Program Insentif Akhir Tahun 2026',
    'Dapatkan bonus ekstra komisi 15% untuk pencapaian target di atas 120% sepanjang periode November-Desember.',
    NULL, NULL, 'ALL', false, now() - interval '1 day'
  )
ON CONFLICT (notification_id) DO NOTHING;
