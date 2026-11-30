-- 021_training.sql — modul training, kuis, progres, dan perjanjian.
-- Dijalankan via: npm run db:migrate
--
-- Skema longgar: tanpa FOREIGN KEY, API yang menegakkan relasi.
-- Kunci jawaban (correct_index) hanya dibaca server saat menilai;
-- tidak pernah dikirim ke klien sebelum attempt dinilai.

CREATE TABLE IF NOT EXISTS training_modules (
  module_id VARCHAR(36) PRIMARY KEY,
  title TEXT,
  category VARCHAR(20),
  duration_minutes INTEGER,
  summary TEXT,
  passing_score INTEGER,
  sort_order INTEGER,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Daftar modul aktif per kategori terurut.
CREATE INDEX IF NOT EXISTS training_modules_category ON training_modules (category, sort_order);

CREATE TABLE IF NOT EXISTS training_sections (
  section_id VARCHAR(36) PRIMARY KEY,
  module_id VARCHAR(36),
  heading TEXT,
  body TEXT,
  bullets TEXT[],
  sort_order INTEGER
);

-- Section selalu diambil per modul terurut.
CREATE INDEX IF NOT EXISTS training_sections_module ON training_sections (module_id, sort_order);

CREATE TABLE IF NOT EXISTS training_quiz (
  question_id VARCHAR(36) PRIMARY KEY,
  module_id VARCHAR(36),
  question TEXT,
  options TEXT[],
  correct_index INTEGER,
  explanation TEXT,
  sort_order INTEGER
);

-- Soal selalu diambil per modul terurut.
CREATE INDEX IF NOT EXISTS training_quiz_module ON training_quiz (module_id, sort_order);

CREATE TABLE IF NOT EXISTS training_progress (
  progress_id VARCHAR(36) PRIMARY KEY,
  sales_id VARCHAR(36),
  module_id VARCHAR(36),
  material_read BOOLEAN DEFAULT false,
  status VARCHAR(20),
  best_score INTEGER,
  best_correct INTEGER,
  best_total INTEGER,
  best_passed BOOLEAN,
  best_answers INTEGER[],
  best_at TIMESTAMPTZ,
  last_score INTEGER,
  last_correct INTEGER,
  last_total INTEGER,
  last_passed BOOLEAN,
  last_answers INTEGER[],
  last_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Satu progres per sales per modul.
CREATE UNIQUE INDEX IF NOT EXISTS training_progress_unique ON training_progress (sales_id, module_id);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  attempt_id VARCHAR(36) PRIMARY KEY,
  sales_id VARCHAR(36),
  module_id VARCHAR(36),
  answers INTEGER[],
  score INTEGER,
  correct_count INTEGER,
  total_count INTEGER,
  passed BOOLEAN,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Riwayat attempt per sales per modul.
CREATE INDEX IF NOT EXISTS quiz_attempts_sales ON quiz_attempts (sales_id, module_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agreements (
  version VARCHAR(20) PRIMARY KEY,
  title TEXT,
  effective_date TEXT,
  first_party TEXT,
  second_party_role TEXT,
  summary TEXT,
  is_active BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS agreement_clauses (
  clause_id VARCHAR(36) PRIMARY KEY,
  version VARCHAR(20),
  title TEXT,
  content TEXT,
  sort_order INTEGER
);

-- Klausul selalu diambil per versi terurut.
CREATE INDEX IF NOT EXISTS agreement_clauses_version ON agreement_clauses (version, sort_order);

CREATE TABLE IF NOT EXISTS agreement_acceptances (
  acceptance_id VARCHAR(36) PRIMARY KEY,
  sales_id VARCHAR(36),
  version VARCHAR(20),
  receipt_code VARCHAR(64) UNIQUE,
  sales_name TEXT,
  sales_code VARCHAR(30),
  accepted_at TIMESTAMPTZ DEFAULT now()
);

-- Satu penerimaan per sales per versi.
CREATE UNIQUE INDEX IF NOT EXISTS agreement_accept_unique ON agreement_acceptances (sales_id, version);
