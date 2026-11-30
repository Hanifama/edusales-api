import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

/** Modul training apa adanya dari database. */
export interface TrainingModule {
  id: string;
  title: string;
  category: string;
  durationMinutes: number;
  summary: string;
  passingScore: number;
  sortOrder: number;
  isActive: boolean;
}

/** Satu section materi. */
export interface TrainingSection {
  heading: string;
  body: string;
  bullets: string[] | null;
  sortOrder: number;
}

/** Satu soal kuis beserta kuncinya (kunci hanya untuk server). */
export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  sortOrder: number;
}

/** Satu hasil attempt tersimpan. */
export interface StoredAttempt {
  score: number;
  correctCount: number;
  totalCount: number;
  passed: boolean;
  answers: number[];
  at: Date;
}

/** Progres satu modul milik sales. */
export interface ModuleProgress {
  moduleId: string;
  materialRead: boolean;
  status: string;
  bestAttempt: StoredAttempt | null;
  lastAttempt: StoredAttempt | null;
}

/** Perjanjian kemitraan aktif. */
export interface Agreement {
  version: string;
  title: string;
  effectiveDate: string;
  firstParty: string;
  secondPartyRole: string;
  summary: string;
  clauses: { title: string; content: string }[];
}

/** Bukti penerimaan perjanjian milik sales. */
export interface AgreementAcceptance {
  version: string;
  acceptedAt: Date;
  receiptCode: string;
  salesName: string;
  salesCode: string;
}

/** Data untuk menyimpan attempt yang sudah dinilai. */
export interface RecordAttemptInput {
  salesId: string;
  moduleId: string;
  answers: number[];
  score: number;
  correctCount: number;
  totalCount: number;
  passed: boolean;
}

/** Kontrak penyimpanan training. */
export interface TrainingRepository {
  /** Mengambil modul aktif (filter kategori opsional) terurut. */
  listModules(category: string | undefined): Promise<{ module: TrainingModule; questionCount: number }[]>;
  /** Mengambil satu modul aktif, null bila tidak ada. */
  findModuleById(id: string): Promise<TrainingModule | null>;
  /** Mengambil section satu modul terurut. */
  listSections(moduleId: string): Promise<TrainingSection[]>;
  /** Mengambil soal satu modul terurut (beserta kunci, untuk server). */
  listQuestions(moduleId: string): Promise<QuizQuestion[]>;
  /** Mengambil progres satu modul milik sales, null bila belum mulai. */
  findProgress(salesId: string, moduleId: string): Promise<ModuleProgress | null>;
  /** Menandai materi dibaca (idempotent), mengembalikan progres. */
  markMaterialRead(salesId: string, moduleId: string): Promise<ModuleProgress>;
  /** Menyimpan attempt + memperbarui best/last dan status. */
  recordAttempt(input: RecordAttemptInput): Promise<{ attempt: StoredAttempt; progress: ModuleProgress }>;
  /** Mengambil riwayat attempt milik sales, terbaru dulu. */
  listAttempts(salesId: string, moduleId: string, limit: number): Promise<StoredAttempt[]>;
  /** Mengambil perjanjian aktif beserta klausulnya. */
  findActiveAgreement(): Promise<Agreement | null>;
  /** Mengambil penerimaan milik sales untuk satu versi. */
  findAcceptance(salesId: string, version: string): Promise<AgreementAcceptance | null>;
  /** Menyimpan penerimaan perjanjian (idempotent per sales+versi). */
  acceptAgreement(
    salesId: string,
    version: string,
    receiptCode: string,
    salesName: string,
    salesCode: string,
  ): Promise<AgreementAcceptance>;
}

/** Penyimpanan training di memori untuk tests. */
export class InMemoryTrainingRepository implements TrainingRepository {
  private readonly modulesById = new Map<string, TrainingModule>();
  private readonly sectionsByModuleId = new Map<string, TrainingSection[]>();
  private readonly questionsByModuleId = new Map<string, QuizQuestion[]>();
  private readonly progressByKey = new Map<string, ModuleProgress>();
  private readonly attemptsByKey = new Map<string, StoredAttempt[]>();
  private agreement: Agreement | null = null;
  private readonly acceptancesByKey = new Map<string, AgreementAcceptance>();

  /** Menanam modul untuk kebutuhan tests. */
  seedModule(
    module: TrainingModule,
    children: { sections?: TrainingSection[]; questions?: QuizQuestion[] } = {},
  ): void {
    this.modulesById.set(module.id, module);
    this.sectionsByModuleId.set(module.id, children.sections ?? []);
    this.questionsByModuleId.set(module.id, children.questions ?? []);
  }

  /** Menanam progres untuk kebutuhan tests. */
  seedProgress(salesId: string, progress: ModuleProgress): void {
    this.progressByKey.set(`${salesId}:${progress.moduleId}`, progress);
  }

  /** Menanam perjanjian untuk kebutuhan tests. */
  seedAgreement(agreement: Agreement): void {
    this.agreement = agreement;
  }

  /** Menanam penerimaan untuk kebutuhan tests. */
  seedAcceptance(salesId: string, acceptance: AgreementAcceptance): void {
    this.acceptancesByKey.set(`${salesId}:${acceptance.version}`, acceptance);
  }

  /** Mengambil modul aktif dari Map. */
  async listModules(
    category: string | undefined,
  ): Promise<{ module: TrainingModule; questionCount: number }[]> {
    return [...this.modulesById.values()]
      .filter((module) => module.isActive && (!category || category === 'all' || module.category === category))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((module) => ({
        module,
        questionCount: (this.questionsByModuleId.get(module.id) ?? []).length,
      }));
  }

  /** Mengambil satu modul aktif dari Map. */
  async findModuleById(id: string): Promise<TrainingModule | null> {
    const module = this.modulesById.get(id);
    return module && module.isActive ? module : null;
  }

  /** Mengambil section dari Map terurut. */
  async listSections(moduleId: string): Promise<TrainingSection[]> {
    return [...(this.sectionsByModuleId.get(moduleId) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  /** Mengambil soal dari Map terurut. */
  async listQuestions(moduleId: string): Promise<QuizQuestion[]> {
    return [...(this.questionsByModuleId.get(moduleId) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  /** Mengambil progres dari Map. */
  async findProgress(salesId: string, moduleId: string): Promise<ModuleProgress | null> {
    return this.progressByKey.get(`${salesId}:${moduleId}`) ?? null;
  }

  /** Menandai dibaca di Map (cerminan storage aplikasi). */
  async markMaterialRead(salesId: string, moduleId: string): Promise<ModuleProgress> {
    const key = `${salesId}:${moduleId}`;
    const prev = this.progressByKey.get(key);
    const next: ModuleProgress = {
      moduleId,
      materialRead: true,
      status: prev?.bestAttempt?.passed ? 'completed' : 'in_progress',
      bestAttempt: prev?.bestAttempt ?? null,
      lastAttempt: prev?.lastAttempt ?? null,
    };
    this.progressByKey.set(key, next);
    return next;
  }

  /** Menyimpan attempt di Map (best terbaru menang saat seri). */
  async recordAttempt(input: RecordAttemptInput): Promise<{ attempt: StoredAttempt; progress: ModuleProgress }> {
    const key = `${input.salesId}:${input.moduleId}`;
    const prev = this.progressByKey.get(key);
    const attempt: StoredAttempt = {
      score: input.score,
      correctCount: input.correctCount,
      totalCount: input.totalCount,
      passed: input.passed,
      answers: [...input.answers],
      at: new Date(),
    };
    const bestAttempt =
      !prev?.bestAttempt || attempt.score >= prev.bestAttempt.score ? attempt : prev.bestAttempt;
    const progress: ModuleProgress = {
      moduleId: input.moduleId,
      materialRead: prev?.materialRead ?? true,
      status: bestAttempt.passed ? 'completed' : 'in_progress',
      bestAttempt,
      lastAttempt: attempt,
    };
    this.progressByKey.set(key, progress);
    const attempts = this.attemptsByKey.get(key) ?? [];
    attempts.unshift(attempt);
    this.attemptsByKey.set(key, attempts);
    return { attempt, progress };
  }

  /** Mengambil riwayat attempt dari Map, terbaru dulu. */
  async listAttempts(salesId: string, moduleId: string, limit: number): Promise<StoredAttempt[]> {
    return (this.attemptsByKey.get(`${salesId}:${moduleId}`) ?? []).slice(0, limit);
  }

  /** Mengambil perjanjian dari Map. */
  async findActiveAgreement(): Promise<Agreement | null> {
    return this.agreement;
  }

  /** Mengambil penerimaan dari Map. */
  async findAcceptance(salesId: string, version: string): Promise<AgreementAcceptance | null> {
    return this.acceptancesByKey.get(`${salesId}:${version}`) ?? null;
  }

  /** Menyimpan penerimaan ke Map. */
  async acceptAgreement(
    salesId: string,
    version: string,
    receiptCode: string,
    salesName: string,
    salesCode: string,
  ): Promise<AgreementAcceptance> {
    const key = `${salesId}:${version}`;
    const existing = this.acceptancesByKey.get(key);
    if (existing) {
      return existing;
    }
    const acceptance: AgreementAcceptance = {
      version,
      acceptedAt: new Date(),
      receiptCode,
      salesName,
      salesCode,
    };
    this.acceptancesByKey.set(key, acceptance);
    return acceptance;
  }
}

/** Baris mentah tabel training_modules dari driver pg. */
interface TrainingModuleRow {
  module_id: string;
  title: string;
  category: string;
  duration_minutes: number;
  summary: string;
  passing_score: number;
  sort_order: number;
  is_active: boolean;
}

/** Memetakan baris database menjadi TrainingModule. */
function toModule(row: TrainingModuleRow): TrainingModule {
  return {
    id: row.module_id,
    title: row.title,
    category: row.category,
    durationMinutes: Number(row.duration_minutes),
    summary: row.summary,
    passingScore: Number(row.passing_score),
    sortOrder: Number(row.sort_order),
    isActive: row.is_active,
  };
}

/** Baris mentah progres + attempt dari driver pg. */
interface ProgressRow {
  module_id: string;
  material_read: boolean;
  status: string;
  best_score: number | null;
  best_correct: number | null;
  best_total: number | null;
  best_passed: boolean | null;
  best_answers: number[] | null;
  best_at: Date | null;
  last_score: number | null;
  last_correct: number | null;
  last_total: number | null;
  last_passed: boolean | null;
  last_answers: number[] | null;
  last_at: Date | null;
}

/** Memetakan kolom attempt menjadi StoredAttempt. */
function toStoredAttempt(prefix: 'best' | 'last', row: ProgressRow): StoredAttempt | null {
  const score = row[`${prefix}_score`];
  const at = row[`${prefix}_at`];
  if (score === null || at === null) {
    return null;
  }
  return {
    score: Number(score),
    correctCount: Number(row[`${prefix}_correct`] ?? 0),
    totalCount: Number(row[`${prefix}_total`] ?? 0),
    passed: row[`${prefix}_passed`] ?? false,
    answers: row[`${prefix}_answers`] ?? [],
    at,
  };
}

/** Memetakan baris database menjadi ModuleProgress. */
function toProgress(row: ProgressRow): ModuleProgress {
  return {
    moduleId: row.module_id,
    materialRead: row.material_read,
    status: row.status,
    bestAttempt: toStoredAttempt('best', row),
    lastAttempt: toStoredAttempt('last', row),
  };
}

/** Kolom standar tabel training_progress. */
const SELECT_PROGRESS = `SELECT module_id, material_read, status, best_score,
  best_correct, best_total, best_passed, best_answers, best_at, last_score,
  last_correct, last_total, last_passed, last_answers, last_at
  FROM training_progress`;

/** Penyimpanan training di PostgreSQL memakai pool pg. */
export class PgTrainingRepository implements TrainingRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil modul aktif di Postgres beserta hitungan soalnya. */
  async listModules(
    category: string | undefined,
  ): Promise<{ module: TrainingModule; questionCount: number }[]> {
    const where = category && category !== 'all' ? 'AND m.category = $1' : '';
    const values = category && category !== 'all' ? [category] : [];
    const { rows } = await this.pool.query<TrainingModuleRow & { question_count: string }>(
      `SELECT m.module_id, m.title, m.category, m.duration_minutes, m.summary,
         m.passing_score, m.sort_order, m.is_active,
         (SELECT COUNT(*) FROM training_quiz q WHERE q.module_id = m.module_id) AS question_count
       FROM training_modules m WHERE m.is_active = true ${where}
       ORDER BY m.sort_order ASC`,
      values,
    );
    return rows.map((row) => ({ module: toModule(row), questionCount: Number(row.question_count) }));
  }

  /** Mengambil satu modul aktif di Postgres. */
  async findModuleById(id: string): Promise<TrainingModule | null> {
    const { rows } = await this.pool.query<TrainingModuleRow>(
      `SELECT module_id, title, category, duration_minutes, summary,
         passing_score, sort_order, is_active
       FROM training_modules WHERE module_id = $1 AND is_active = true`,
      [id],
    );
    const row = rows[0];
    return row ? toModule(row) : null;
  }

  /** Mengambil section di Postgres terurut. */
  async listSections(moduleId: string): Promise<TrainingSection[]> {
    const { rows } = await this.pool.query<{
      heading: string;
      body: string;
      bullets: string[] | null;
      sort_order: number;
    }>(
      `SELECT heading, body, bullets, sort_order FROM training_sections
       WHERE module_id = $1 ORDER BY sort_order ASC`,
      [moduleId],
    );
    return rows.map((row) => ({
      heading: row.heading,
      body: row.body,
      bullets: row.bullets,
      sortOrder: Number(row.sort_order),
    }));
  }

  /** Mengambil soal di Postgres terurut. */
  async listQuestions(moduleId: string): Promise<QuizQuestion[]> {
    const { rows } = await this.pool.query<{
      question_id: string;
      question: string;
      options: string[];
      correct_index: number;
      explanation: string | null;
      sort_order: number;
    }>(
      `SELECT question_id, question, options, correct_index, explanation, sort_order
       FROM training_quiz WHERE module_id = $1 ORDER BY sort_order ASC`,
      [moduleId],
    );
    return rows.map((row) => ({
      id: row.question_id,
      question: row.question,
      options: row.options ?? [],
      correctIndex: Number(row.correct_index),
      explanation: row.explanation,
      sortOrder: Number(row.sort_order),
    }));
  }

  /** Mengambil progres di Postgres. */
  async findProgress(salesId: string, moduleId: string): Promise<ModuleProgress | null> {
    const { rows } = await this.pool.query<ProgressRow>(
      `${SELECT_PROGRESS} WHERE sales_id = $1 AND module_id = $2`,
      [salesId, moduleId],
    );
    const row = rows[0];
    return row ? toProgress(row) : null;
  }

  /** Menandai dibaca di Postgres via upsert (cerminan storage aplikasi). */
  async markMaterialRead(salesId: string, moduleId: string): Promise<ModuleProgress> {
    const { rows } = await this.pool.query<ProgressRow>(
      `INSERT INTO training_progress (progress_id, sales_id, module_id, material_read, status)
       VALUES ($1, $2, $3, true, 'in_progress')
       ON CONFLICT (sales_id, module_id) DO UPDATE SET
         material_read = true,
         status = CASE WHEN training_progress.best_passed THEN 'completed' ELSE 'in_progress' END,
         updated_at = now()
       RETURNING module_id, material_read, status, best_score, best_correct,
         best_total, best_passed, best_answers, best_at, last_score, last_correct,
         last_total, last_passed, last_answers, last_at`,
      [randomUUID(), salesId, moduleId],
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan progres');
    }
    return toProgress(row);
  }

  /**
   * Menyimpan attempt + progres dalam satu transaksi: baris attempt
   * untuk riwayat, best/last di progres (best terbaru menang saat seri).
   */
  async recordAttempt(input: RecordAttemptInput): Promise<{ attempt: StoredAttempt; progress: ModuleProgress }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: attemptRows } = await client.query<{ created_at: Date }>(
        `INSERT INTO quiz_attempts (attempt_id, sales_id, module_id, answers,
           score, correct_count, total_count, passed)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING created_at`,
        [
          randomUUID(),
          input.salesId,
          input.moduleId,
          input.answers,
          input.score,
          input.correctCount,
          input.totalCount,
          input.passed,
        ],
      );
      const at = attemptRows[0]?.created_at ?? new Date();
      const attempt: StoredAttempt = {
        score: input.score,
        correctCount: input.correctCount,
        totalCount: input.totalCount,
        passed: input.passed,
        answers: [...input.answers],
        at,
      };
      const { rows } = await client.query<ProgressRow>(
        `INSERT INTO training_progress (progress_id, sales_id, module_id, material_read, status,
           best_score, best_correct, best_total, best_passed, best_answers, best_at,
           last_score, last_correct, last_total, last_passed, last_answers, last_at)
         VALUES ($1, $2, $3, true, $4, $5, $6, $7, $8, $9, $10, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (sales_id, module_id) DO UPDATE SET
           material_read = true,
           last_score = EXCLUDED.last_score,
           last_correct = EXCLUDED.last_correct,
           last_total = EXCLUDED.last_total,
           last_passed = EXCLUDED.last_passed,
           last_answers = EXCLUDED.last_answers,
           last_at = EXCLUDED.last_at,
           best_score = CASE WHEN EXCLUDED.best_score >= COALESCE(training_progress.best_score, -1) THEN EXCLUDED.best_score ELSE training_progress.best_score END,
           best_correct = CASE WHEN EXCLUDED.best_score >= COALESCE(training_progress.best_score, -1) THEN EXCLUDED.best_correct ELSE training_progress.best_correct END,
           best_total = CASE WHEN EXCLUDED.best_score >= COALESCE(training_progress.best_score, -1) THEN EXCLUDED.best_total ELSE training_progress.best_total END,
           best_passed = CASE WHEN EXCLUDED.best_score >= COALESCE(training_progress.best_score, -1) THEN EXCLUDED.best_passed ELSE training_progress.best_passed END,
           best_answers = CASE WHEN EXCLUDED.best_score >= COALESCE(training_progress.best_score, -1) THEN EXCLUDED.best_answers ELSE training_progress.best_answers END,
           best_at = CASE WHEN EXCLUDED.best_score >= COALESCE(training_progress.best_score, -1) THEN EXCLUDED.best_at ELSE training_progress.best_at END,
           status = CASE WHEN (CASE WHEN EXCLUDED.best_score >= COALESCE(training_progress.best_score, -1) THEN EXCLUDED.best_passed ELSE training_progress.best_passed END) THEN 'completed' ELSE 'in_progress' END,
           updated_at = now()
         RETURNING module_id, material_read, status, best_score, best_correct,
           best_total, best_passed, best_answers, best_at, last_score, last_correct,
           last_total, last_passed, last_answers, last_at`,
        [
          randomUUID(),
          input.salesId,
          input.moduleId,
          input.passed ? 'completed' : 'in_progress',
          input.score,
          input.correctCount,
          input.totalCount,
          input.passed,
          input.answers,
          at,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan attempt');
      }
      await client.query('COMMIT');
      return { attempt, progress: toProgress(row) };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /** Mengambil riwayat attempt di Postgres, terbaru dulu. */
  async listAttempts(salesId: string, moduleId: string, limit: number): Promise<StoredAttempt[]> {
    const { rows } = await this.pool.query<{
      score: number;
      correct_count: number;
      total_count: number;
      passed: boolean;
      answers: number[];
      created_at: Date;
    }>(
      `SELECT score, correct_count, total_count, passed, answers, created_at
       FROM quiz_attempts WHERE sales_id = $1 AND module_id = $2
       ORDER BY created_at DESC LIMIT $3`,
      [salesId, moduleId, limit],
    );
    return rows.map((row) => ({
      score: Number(row.score),
      correctCount: Number(row.correct_count),
      totalCount: Number(row.total_count),
      passed: row.passed,
      answers: (row.answers ?? []).map(Number),
      at: row.created_at,
    }));
  }

  /** Mengambil perjanjian aktif beserta klausulnya di Postgres. */
  async findActiveAgreement(): Promise<Agreement | null> {
    const { rows } = await this.pool.query<{
      version: string;
      title: string;
      effective_date: string;
      first_party: string;
      second_party_role: string;
      summary: string;
    }>(
      `SELECT version, title, effective_date, first_party, second_party_role, summary
       FROM agreements WHERE is_active = true ORDER BY version DESC LIMIT 1`,
    );
    const row = rows[0];
    if (!row) {
      return null;
    }
    const { rows: clauses } = await this.pool.query<{ title: string; content: string }>(
      'SELECT title, content FROM agreement_clauses WHERE version = $1 ORDER BY sort_order ASC',
      [row.version],
    );
    return {
      version: row.version,
      title: row.title,
      effectiveDate: row.effective_date,
      firstParty: row.first_party,
      secondPartyRole: row.second_party_role,
      summary: row.summary,
      clauses: clauses.map((clause) => ({ title: clause.title, content: clause.content })),
    };
  }

  /** Mengambil penerimaan di Postgres. */
  async findAcceptance(salesId: string, version: string): Promise<AgreementAcceptance | null> {
    const { rows } = await this.pool.query<{
      version: string;
      accepted_at: Date;
      receipt_code: string;
      sales_name: string;
      sales_code: string;
    }>(
      `SELECT version, accepted_at, receipt_code, sales_name, sales_code
       FROM agreement_acceptances WHERE sales_id = $1 AND version = $2`,
      [salesId, version],
    );
    const row = rows[0];
    return row
      ? {
          version: row.version,
          acceptedAt: row.accepted_at,
          receiptCode: row.receipt_code,
          salesName: row.sales_name,
          salesCode: row.sales_code,
        }
      : null;
  }

  /** Menyimpan penerimaan di Postgres (idempotent per sales+versi). */
  async acceptAgreement(
    salesId: string,
    version: string,
    receiptCode: string,
    salesName: string,
    salesCode: string,
  ): Promise<AgreementAcceptance> {
    const { rows } = await this.pool.query<{
      version: string;
      accepted_at: Date;
      receipt_code: string;
      sales_name: string;
      sales_code: string;
    }>(
      `INSERT INTO agreement_acceptances (acceptance_id, sales_id, version,
         receipt_code, sales_name, sales_code)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (sales_id, version) DO UPDATE SET sales_id = EXCLUDED.sales_id
       RETURNING version, accepted_at, receipt_code, sales_name, sales_code`,
      [randomUUID(), salesId, version, receiptCode, salesName, salesCode],
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan penerimaan');
    }
    return {
      version: row.version,
      acceptedAt: row.accepted_at,
      receiptCode: row.receipt_code,
      salesName: row.sales_name,
      salesCode: row.sales_code,
    };
  }
}
