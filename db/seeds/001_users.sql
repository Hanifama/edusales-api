-- 001_users.sql — data awal tabel users.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- Akun seed (development saja):
--   admin@edusales.id  / Admin12345
--   rizky.ramadhan@example.com / password123
--   dewi.anggraini@example.com / password123  (sales_ol, lihat 017_ol_sales.sql)

INSERT INTO users (user_id, name, email, username, password_hash) VALUES
  (
    'a1a1a1a1-0000-4000-8000-000000000001',
    'Admin Edusales',
    'admin@edusales.id',
    'admin',
    '$2b$10$B65bcyUDC664BFUAmRhIN.O4eX631jyDXscVxmLk4YtXXRPwgslrW'
  ),
  (
    'b2b2b2b2-0000-4000-8000-000000000002',
    'Rizky Ramadhan',
    'rizky.ramadhan@example.com',
    'rizky_ramadhan',
    '$2b$10$XE1wYaK.D5kQ/RDyhGInKes.Ppu8kNHlITV4Vx4qNQq4iZa8A1WWS'
  )
ON CONFLICT (email) DO NOTHING;
