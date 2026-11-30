-- 023_help_materials.sql — entri bantuan + materi promosi.
-- Dijalankan via: npm run db:migrate
--
-- Konten dikelola admin tanpa rilis aplikasi (BRD M47/M27);
-- channels menentukan channel yang boleh melihat entri bantuan.

CREATE TABLE IF NOT EXISTS help_entries (
  entry_id VARCHAR(36) PRIMARY KEY,
  channels TEXT[],
  category VARCHAR(20),
  type VARCHAR(20),
  question TEXT,
  answer TEXT,
  steps TEXT[],
  sort_order INTEGER,
  is_active BOOLEAN DEFAULT true
);

-- Daftar bantuan per channel + kategori terurut.
CREATE INDEX IF NOT EXISTS help_channel_category ON help_entries (category, sort_order);

CREATE TABLE IF NOT EXISTS materials (
  material_id VARCHAR(36) PRIMARY KEY,
  title TEXT,
  kind VARCHAR(20),
  category VARCHAR(20),
  format VARCHAR(20),
  spec TEXT,
  size_bytes BIGINT,
  duration_label TEXT,
  published_at DATE,
  expires_at DATE,
  can_download BOOLEAN,
  can_share BOOLEAN,
  file_url TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Daftar materi: filter jenis/kategori/format + urut.
CREATE INDEX IF NOT EXISTS materials_kind_category ON materials (kind, category, format);
CREATE INDEX IF NOT EXISTS materials_published ON materials (published_at DESC);
