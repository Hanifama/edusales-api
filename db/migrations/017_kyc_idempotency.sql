-- 017_kyc_idempotency.sql — kunci idempotency pengajuan dan revisi KYC.
-- Dijalankan via: npm run db:migrate

ALTER TABLE kyc_applications ADD COLUMN IF NOT EXISTS client_request_id VARCHAR(100);
ALTER TABLE kyc_versions ADD COLUMN IF NOT EXISTS client_request_id VARCHAR(100);
CREATE UNIQUE INDEX IF NOT EXISTS kyc_versions_client_request ON kyc_versions (client_request_id);
