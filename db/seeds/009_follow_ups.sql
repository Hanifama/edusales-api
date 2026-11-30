-- 009_follow_ups.sql — 2 jadwal contoh milik Rizky (id stabil fu-1, fu-2).
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).

INSERT INTO follow_ups (
  follow_up_id, store_id, sales_id, client_request_id, scheduled_at,
  remind_before_minutes, note, status, visit_id, notification_id, completed_at
) VALUES
  (
    'fu-1', 's2', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-fu-1',
    now() + interval '2 hours', 15,
    'Konfirmasi ulang penawaran paket produk ke PIC toko.',
    'scheduled', NULL, NULL, NULL
  ),
  (
    'fu-2', 's1', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-fu-2',
    now() - interval '48 hours', 15,
    'Follow up pengiriman brosur harga terbaru.',
    'completed', NULL, NULL, now() - interval '46 hours'
  )
ON CONFLICT (follow_up_id) DO NOTHING;
