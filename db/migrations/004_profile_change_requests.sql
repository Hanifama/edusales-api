-- 004_profile_change_requests.sql — pengajuan perubahan profil
-- yang menunggu verifikasi HRD.

CREATE TABLE IF NOT EXISTS profile_change_requests (
  request_id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36),
  client_request_id VARCHAR(100),
  contact_email VARCHAR(255),
  contact_phone VARCHAR(20),
  bank_name VARCHAR(100),
  bank_account_number VARCHAR(50),
  bank_account_holder VARCHAR(100),
  address TEXT,
  status VARCHAR(20) DEFAULT 'pending',
  requested_at TIMESTAMPTZ DEFAULT now()
);

-- Idempotency: satu client_request_id hanya tercatat sekali.
CREATE UNIQUE INDEX IF NOT EXISTS profile_change_requests_client_request_id_unique
  ON profile_change_requests (client_request_id);

-- Aturan satu pengajuan pending per user (partial index).
CREATE UNIQUE INDEX IF NOT EXISTS profile_change_requests_pending_unique
  ON profile_change_requests (user_id) WHERE status = 'pending';
