-- 001_users.sql — tabel identitas pengguna.
--
-- Filosofi skema: API yang menegakkan aturan. Satu-satunya constraint
-- adalah PRIMARY KEY (identitas baris) dan UNIQUE (anti duplikat);
-- tanpa FOREIGN KEY dan tanpa NOT NULL (kecuali bawaan PRIMARY KEY).
-- Index dicolokkan per tabel sesuai pola query-nya.

CREATE TABLE IF NOT EXISTS users (
  user_id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(100),
  email VARCHAR(255),
  username VARCHAR(30),
  password_hash TEXT,
  phone VARCHAR(20),
  phone_verified_at TIMESTAMPTZ,
  address TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Login/lookup by email, username, dan phone; sekalian anti duplikat.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (email);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique ON users (username);
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique ON users (phone);
