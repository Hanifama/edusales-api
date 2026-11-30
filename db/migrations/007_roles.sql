-- 007_roles.sql — master role dan relasi user-role (BRD W02/S01).
-- Channel (FL/OL/HY) tetap atribut operasional terpisah, bukan role.

CREATE TABLE IF NOT EXISTS roles (
  role_code VARCHAR(32) PRIMARY KEY,
  name VARCHAR(100),
  description TEXT
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_role_id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36),
  role_code VARCHAR(32),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_roles_user_role_unique ON user_roles (user_id, role_code);
CREATE INDEX IF NOT EXISTS user_roles_role_code_idx ON user_roles (role_code);
