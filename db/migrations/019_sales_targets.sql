-- 019_sales_targets.sql — target KPI bulanan per channel.
-- Dijalankan via: npm run db:migrate
--
-- breakdown JSONB menampung target per jenis (aktivitas online).
-- Satu baris per channel+metrik+periode.

CREATE TABLE IF NOT EXISTS sales_targets (
  target_id VARCHAR(36) PRIMARY KEY,
  channel CHAR(2),
  metric VARCHAR(20),
  period CHAR(7),
  target_value NUMERIC,
  breakdown JSONB,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS sales_targets_unique ON sales_targets (channel, metric, period);
