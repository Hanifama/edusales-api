-- 022_tickets.sql — tiket bantuan + pesan + counter nomor tiket.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- Nomor tiket TKT-YYYYMM-XXX dari counter per periode (atomic upsert).

CREATE TABLE IF NOT EXISTS tickets (
  ticket_id VARCHAR(36) PRIMARY KEY,
  ticket_number VARCHAR(64) UNIQUE,
  sales_id VARCHAR(36),
  client_request_id VARCHAR(100) UNIQUE,
  category VARCHAR(30),
  subject TEXT,
  description TEXT,
  status VARCHAR(20),
  attachment_url TEXT,
  attachment_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Daftar tiket milik sales diurut terbaru + filter status.
CREATE INDEX IF NOT EXISTS tickets_sales_created ON tickets (sales_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ticket_messages (
  message_id VARCHAR(36) PRIMARY KEY,
  ticket_id VARCHAR(36),
  sender VARCHAR(20),
  sender_name TEXT,
  message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Pesan selalu diambil per tiket terurut menaik.
CREATE INDEX IF NOT EXISTS ticket_messages_ticket ON ticket_messages (ticket_id, created_at ASC);

-- Counter nomor tiket per periode YYYYMM (atomic via upsert).
CREATE TABLE IF NOT EXISTS ticket_counters (
  period CHAR(6) PRIMARY KEY,
  last_seq INTEGER
);
