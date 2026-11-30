-- 027_audit_logs.sql — jejak audit semua hit API + aksi bisnis penting.
-- Dijalankan via: npm run db:migrate
--
-- Dua lapis pencatatan, dua-duanya tidak pernah menggagalkan request:
-- 1. HTTP hit otomatis (hook onResponse): method, path template, modul,
--    status, user, latensi, request id, ip, user agent.
-- 2. Aksi bisnis eksplisit (dari service): modul, aksi, aktor, target,
--    dan meta ringkas (misal hrd mereview KYC user X).
-- Skema longgar: tanpa FOREIGN KEY, retensi/pembersihan via job terpisah.

CREATE TABLE IF NOT EXISTS audit_logs (
  audit_id VARCHAR(36) PRIMARY KEY,
  at TIMESTAMPTZ DEFAULT now(),
  user_id VARCHAR(36),
  roles TEXT[],
  method VARCHAR(10),
  path TEXT,
  module VARCHAR(30),
  action VARCHAR(200),
  status_code INTEGER,
  outcome VARCHAR(20),
  target_type VARCHAR(30),
  target_id VARCHAR(100),
  meta JSONB,
  error_code VARCHAR(50),
  request_id VARCHAR(100),
  ip VARCHAR(64),
  user_agent TEXT,
  latency_ms INTEGER
);

-- Telusur per user terbaru dulu.
CREATE INDEX IF NOT EXISTS audit_logs_user_at ON audit_logs (user_id, at DESC);
-- Telusur per modul terbaru dulu.
CREATE INDEX IF NOT EXISTS audit_logs_module_at ON audit_logs (module, at DESC);
-- Daftar global terbaru dulu + rentang waktu.
CREATE INDEX IF NOT EXISTS audit_logs_at ON audit_logs (at DESC);
-- Korelasi satu request.
CREATE INDEX IF NOT EXISTS audit_logs_request ON audit_logs (request_id);
