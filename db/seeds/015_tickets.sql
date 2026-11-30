-- 015_tickets.sql — 2 tiket contoh milik Rizky.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).

INSERT INTO tickets (
  ticket_id, ticket_number, sales_id, client_request_id, category,
  subject, description, status, attachment_url, attachment_name
) VALUES
  (
    'tkt-1', 'TKT-202611-001', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-tkt-1',
    'app_technical',
    'Foto kunjungan gagal terunggah di area sinyal lemah',
    'Saat mencatat kunjungan, foto bukti sudah diambil tapi tombol kirim terus berputar dan muncul pesan gagal unggah.',
    'in_progress',
    'http://localhost:3000/uploads/tickets/seed-error-upload.jpg',
    'screenshot-error-upload.jpg'
  ),
  (
    'tkt-2', 'TKT-202611-002', 'b2b2b2b2-0000-4000-8000-000000000002', 'seed-tkt-2',
    'account_kyc',
    'Konfirmasi verifikasi perubahan rekening',
    'Sudah mengajukan ubah rekening bank 3 hari lalu melalui menu Profil Saya, namun statusnya masih menunggu verifikasi.',
    'waiting_reply', NULL, NULL
  )
ON CONFLICT (ticket_id) DO NOTHING;

INSERT INTO ticket_messages (message_id, ticket_id, sender, sender_name, message) VALUES
  (
    'msg-1', 'tkt-1', 'support', 'Tim Support EPMS',
    'Draf kunjungan Anda tetap aman tersimpan lokal. Tim teknis sedang memeriksa log unggahan pada jam tersebut.'
  ),
  (
    'msg-2', 'tkt-1', 'sales', 'Rizky Ramadhan',
    'Baik terima kasih, saya sudah coba kirim ulang saat dapat WiFi dan berhasil masuk antrean review.'
  ),
  (
    'msg-3', 'tkt-2', 'support', 'Tim Support HRD',
    'Pengajuan rekening baru Anda sedang dalam antrean verifikasi Finance. Mohon konfirmasi apakah nama di buku tabungan sama persis dengan KTP?'
  )
ON CONFLICT (message_id) DO NOTHING;

INSERT INTO ticket_counters (period, last_seq) VALUES ('202611', 2)
ON CONFLICT (period) DO NOTHING;
