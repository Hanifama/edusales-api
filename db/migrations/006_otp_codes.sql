-- 006_otp_codes.sql — kode OTP sekali pakai.

CREATE TABLE IF NOT EXISTS otp_codes (
  otp_id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36),
  purpose VARCHAR(30),
  code_hash TEXT,
  expires_at TIMESTAMPTZ,
  attempts INT DEFAULT 0,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Verifikasi/resend: cari kode aktif terbaru per user + purpose.
CREATE INDEX IF NOT EXISTS otp_codes_user_purpose_idx ON otp_codes (user_id, purpose);
