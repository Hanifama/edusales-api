-- 003_sales_profiles.sql — data resmi sales (dibuat HRD/backoffice).
-- PK user_id sekaligus melayani lookup profil per user.

CREATE TABLE IF NOT EXISTS sales_profiles (
  user_id VARCHAR(36) PRIMARY KEY,
  sales_code VARCHAR(30),
  channel VARCHAR(10),
  channel_label VARCHAR(50),
  region VARCHAR(100),
  supervisor_name VARCHAR(100),
  supervisor_role VARCHAR(100),
  status VARCHAR(20) DEFAULT 'active',
  activated_at DATE,
  bank_name VARCHAR(100),
  bank_account_number VARCHAR(50),
  bank_account_holder VARCHAR(100),
  bank_verification VARCHAR(20) DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Kode sales unik antar semua sales.
CREATE UNIQUE INDEX IF NOT EXISTS sales_profiles_sales_code_unique ON sales_profiles (sales_code);
