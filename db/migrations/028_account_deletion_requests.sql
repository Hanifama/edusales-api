-- 028_account_deletion_requests.sql — pengajuan hapus akun
-- yang menunggu keputusan HRD.

CREATE TABLE IF NOT EXISTS account_deletion_requests (
  request_id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36),
  client_request_id VARCHAR(100),
  reason VARCHAR(30),
  note VARCHAR(300),
  status VARCHAR(20) DEFAULT 'pending',
  reviewer_note TEXT,
  reviewed_at TIMESTAMPTZ,
  reviewed_by VARCHAR(36),
  requested_at TIMESTAMPTZ DEFAULT now()
);

-- Idempotency: satu client_request_id hanya tercatat sekali.
CREATE UNIQUE INDEX IF NOT EXISTS account_deletion_requests_client_request_id_unique
  ON account_deletion_requests (client_request_id);

-- Aturan satu pengajuan pending per user (partial index).
CREATE UNIQUE INDEX IF NOT EXISTS account_deletion_requests_pending_unique
  ON account_deletion_requests (user_id) WHERE status = 'pending';

-- Antrean review pengajuan hapus akun HRD.
CREATE INDEX IF NOT EXISTS account_deletion_requests_status
  ON account_deletion_requests (status, requested_at);
