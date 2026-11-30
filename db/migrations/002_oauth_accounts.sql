-- 002_oauth_accounts.sql — tautan akun OAuth (misal Google) ke user.

CREATE TABLE IF NOT EXISTS oauth_accounts (
  oauth_account_id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36),
  provider TEXT,
  provider_user_id VARCHAR(255),
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Login OAuth: cari by (provider, provider_user_id); satu akun
-- provider hanya tertaut ke satu user.
CREATE UNIQUE INDEX IF NOT EXISTS oauth_accounts_provider_user_unique
  ON oauth_accounts (provider, provider_user_id);

-- Join/lookup tautan milik satu user.
CREATE INDEX IF NOT EXISTS oauth_accounts_user_id_idx ON oauth_accounts (user_id);
