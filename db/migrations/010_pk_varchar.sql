-- 010_pk_varchar.sql — PK TEXT menjadi VARCHAR sesuai konvensi proyek.
-- Dijalankan via: npm run db:migrate
--
-- CATATAN: definisi 001-009 kini langsung VARCHAR, sehingga ALTER di
-- bawah ini no-op untuk database baru. File dipertahankan sebagai jaring
-- pengaman bagi database lama yang dibuat sebelum definisi diubah.
-- UUID 36 karakter muat di VARCHAR(36); kode role terpanjang
-- ('regional_manager', 16 karakter) muat di VARCHAR(32). Skema longgar
-- tanpa FOREIGN KEY membuat ALTER ini aman tanpa urutan khusus.
-- Rollback: ALTER ... TYPE TEXT (selalu aman karena lebih longgar).

ALTER TABLE users ALTER COLUMN user_id TYPE VARCHAR(36);
ALTER TABLE oauth_accounts ALTER COLUMN oauth_account_id TYPE VARCHAR(36);
ALTER TABLE sales_profiles ALTER COLUMN user_id TYPE VARCHAR(36);
ALTER TABLE profile_change_requests ALTER COLUMN request_id TYPE VARCHAR(36);
ALTER TABLE notification_prefs ALTER COLUMN user_id TYPE VARCHAR(36);
ALTER TABLE otp_codes ALTER COLUMN otp_id TYPE VARCHAR(36);
ALTER TABLE roles ALTER COLUMN role_code TYPE VARCHAR(32);
ALTER TABLE user_roles ALTER COLUMN user_role_id TYPE VARCHAR(36);
ALTER TABLE products ALTER COLUMN product_id TYPE VARCHAR(36);
ALTER TABLE stores ALTER COLUMN store_id TYPE VARCHAR(36);
