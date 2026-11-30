-- 005_notification_prefs.sql — saklar notifikasi per user.
-- PK user_id sudah cukup (akses selalu per user); tanpa index tambahan.

CREATE TABLE IF NOT EXISTS notification_prefs (
  user_id VARCHAR(36) PRIMARY KEY,
  review BOOLEAN DEFAULT true,
  revision BOOLEAN DEFAULT true,
  announcement BOOLEAN DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT now()
);
