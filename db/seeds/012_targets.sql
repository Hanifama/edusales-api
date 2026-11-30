-- 012_targets.sql — target KPI November 2026 per channel.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).

INSERT INTO sales_targets (target_id, channel, metric, period, target_value, breakdown) VALUES
  ('t-fl-visits', 'FL', 'visits', '2026-11', 40, NULL),
  ('t-fl-sales', 'FL', 'sales', '2026-11', 50000000, NULL),
  ('t-fl-stores', 'FL', 'stores', '2026-11', 25, NULL),
  (
    't-ol-activities', 'OL', 'activities', '2026-11', 40,
    '{"posting": 15, "live": 8, "ads": 5, "chat": 6, "marketplace": 6}'
  )
ON CONFLICT (target_id) DO NOTHING;
