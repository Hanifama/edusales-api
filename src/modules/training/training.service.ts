import { randomInt } from 'node:crypto';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors.js';
import type { AccountRepository } from '../account/account.repository.js';
import type {
  AcceptAgreementInput,
  QuizAttemptInput,
  TrainingModuleBody,
  TrainingModuleDetailBody,
} from './training.schemas.js';
import type {
  AgreementAcceptance,
  ModuleProgress,
  StoredAttempt,
  TrainingRepository,
} from './training.repository.js';

/** Hasil kirim attempt: nilai + pembahasan per soal. */
export interface GradedAttemptResult {
  score: number;
  correctCount: number;
  totalCount: number;
  passed: boolean;
  completedAt: string;
  answers: number[];
  results: { questionId: string; correct: boolean; correctIndex: number; explanation: string | null }[];
}

/** Progres kosong untuk modul yang belum mulai. */
function emptyProgress(moduleId: string): ModuleProgress {
  return { moduleId, materialRead: false, status: 'not_started', bestAttempt: null, lastAttempt: null };
}

/** Menilai jawaban terhadap kunci soal menjadi hasil per soal + pembahasan. */
function gradeAnswers(
  questions: { id: string; correctIndex: number; explanation: string | null }[],
  answers: number[],
): GradedAttemptResult['results'] {
  return questions.map((question, index) => ({
    questionId: question.id,
    correct: answers[index] === question.correctIndex,
    correctIndex: question.correctIndex,
    explanation: question.explanation,
  }));
}

/** Mengubah attempt tersimpan menjadi respons. */
function toAttemptBody(attempt: StoredAttempt): {
  score: number;
  correctCount: number;
  totalCount: number;
  passed: boolean;
  completedAt: string;
  answers: number[];
} {
  return {
    score: attempt.score,
    correctCount: attempt.correctCount,
    totalCount: attempt.totalCount,
    passed: attempt.passed,
    completedAt: attempt.at.toISOString(),
    answers: attempt.answers,
  };
}

/** Logika bisnis training: modul, kuis, progres, perjanjian. */
export class TrainingService {
  constructor(
    private readonly training: TrainingRepository,
    private readonly accounts: AccountRepository,
  ) {}

  /** Mengambil daftar modul aktif beserta progres milik sales. */
  async listModules(category: string | undefined, salesId: string): Promise<TrainingModuleBody[]> {
    const rows = await this.training.listModules(category);
    const items: TrainingModuleBody[] = [];
    for (const row of rows) {
      const progress = (await this.training.findProgress(salesId, row.module.id)) ?? emptyProgress(row.module.id);
      items.push(toModuleBody(row.module, row.questionCount, progress));
    }
    return items;
  }

  /** Mengambil detail modul: materi + soal (tanpa kunci) + progres. */
  async getModuleDetail(moduleId: string, salesId: string): Promise<TrainingModuleDetailBody> {
    const module = await this.training.findModuleById(moduleId);
    if (!module) {
      throw new NotFoundError('Modul tidak ditemukan');
    }
    const [sections, questions, progress] = await Promise.all([
      this.training.listSections(moduleId),
      this.training.listQuestions(moduleId),
      this.training.findProgress(salesId, moduleId),
    ]);
    const resolved = progress ?? emptyProgress(moduleId);
    return {
      ...toModuleBody(module, questions.length, resolved),
      sections: sections.map((section) => ({
        heading: section.heading,
        body: section.body,
        ...(section.bullets ? { bullets: section.bullets } : {}),
      })),
      quiz: questions.map((question) => ({
        id: question.id,
        question: question.question,
        options: question.options,
      })),
    };
  }

  /** Menandai materi selesai dibaca (idempotent). */
  async markMaterialRead(moduleId: string, salesId: string): Promise<TrainingModuleBody['progress']> {
    const module = await this.training.findModuleById(moduleId);
    if (!module) {
      throw new NotFoundError('Modul tidak ditemukan');
    }
    const progress = await this.training.markMaterialRead(salesId, moduleId);
    return toProgressBody(progress);
  }

  /**
   * Menilai jawaban kuis di server: jumlah jawaban harus pas dengan
   * jumlah soal; best terbaru menang saat seri (cerminan aplikasi).
   */
  async submitQuizAttempt(
    moduleId: string,
    salesId: string,
    input: QuizAttemptInput,
  ): Promise<GradedAttemptResult> {
    const module = await this.training.findModuleById(moduleId);
    if (!module) {
      throw new NotFoundError('Modul tidak ditemukan');
    }
    const questions = await this.training.listQuestions(moduleId);
    if (input.answers.length !== questions.length) {
      throw new BadRequestError(`Jawaban harus ${questions.length} sesuai jumlah soal`);
    }
    for (const [index, question] of questions.entries()) {
      const answer = input.answers[index] ?? -1;
      if (answer < 0 || answer >= question.options.length) {
        throw new BadRequestError(`Jawaban soal ${index + 1} di luar pilihan`);
      }
    }
    const results = gradeAnswers(questions, input.answers);
    const correctCount = results.filter((result) => result.correct).length;
    const totalCount = questions.length;
    const score = totalCount === 0 ? 0 : Math.round((correctCount / totalCount) * 100);
    const { attempt } = await this.training.recordAttempt({
      salesId,
      moduleId,
      answers: input.answers,
      score,
      correctCount,
      totalCount,
      passed: score >= module.passingScore,
    });
    return { ...toAttemptBody(attempt), results };
  }

  /**
   * Mengambil riwayat attempt milik sales beserta pembahasan per soal
   * agar layar hasil kuis bisa ditampilkan ulang, terbaru dulu.
   */
  async listQuizAttempts(moduleId: string, salesId: string): Promise<GradedAttemptResult[]> {
    const module = await this.training.findModuleById(moduleId);
    if (!module) {
      throw new NotFoundError('Modul tidak ditemukan');
    }
    const [questions, attempts] = await Promise.all([
      this.training.listQuestions(moduleId),
      this.training.listAttempts(salesId, moduleId, 20),
    ]);
    return attempts.map((attempt) => ({
      ...toAttemptBody(attempt),
      results: gradeAnswers(questions, attempt.answers),
    }));
  }

  /** Mengambil perjanjian aktif + status penerimaan milik sales. */
  async getAgreement(salesId: string): Promise<{
    version: string;
    title: string;
    effectiveDate: string;
    firstParty: string;
    secondPartyRole: string;
    summary: string;
    clauses: { title: string; content: string }[];
    acceptance: {
      version: string;
      acceptedAt: string;
      receiptCode: string;
      salesName: string;
      salesCode: string;
    } | null;
  }> {
    const agreement = await this.training.findActiveAgreement();
    if (!agreement) {
      throw new NotFoundError('Perjanjian tidak ditemukan');
    }
    const acceptance = await this.training.findAcceptance(salesId, agreement.version);
    return {
      ...agreement,
      acceptance: acceptance
        ? {
            version: acceptance.version,
            acceptedAt: acceptance.acceptedAt.toISOString(),
            receiptCode: acceptance.receiptCode,
            salesName: acceptance.salesName,
            salesCode: acceptance.salesCode,
          }
        : null,
    };
  }

  /**
   * Menyetujui perjanjian aktif: idempotent per sales+versi, kode bukti
   * unik AGR-YYYY-XXXX. Nama dan kode sales dari profil.
   */
  async acceptAgreement(salesId: string, input: AcceptAgreementInput): Promise<{
    version: string;
    acceptedAt: string;
    receiptCode: string;
    salesName: string;
    salesCode: string;
    created: boolean;
  }> {
    const agreement = await this.training.findActiveAgreement();
    if (!agreement || agreement.version !== input.version) {
      throw new NotFoundError('Versi perjanjian tidak ditemukan');
    }
    const existing = await this.training.findAcceptance(salesId, input.version);
    if (existing) {
      return {
        version: existing.version,
        acceptedAt: existing.acceptedAt.toISOString(),
        receiptCode: existing.receiptCode,
        salesName: existing.salesName,
        salesCode: existing.salesCode,
        created: false,
      };
    }
    const profile = await this.accounts.findSalesProfileByUserId(salesId);
    if (!profile) {
      throw new ConflictError('Profil sales belum ada. Hubungi HRD.');
    }
    const year = new Date().getFullYear();
    let acceptance: AgreementAcceptance | null = null;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 5 && !acceptance; attempt += 1) {
      const receiptCode = `AGR-${year}-${String(randomInt(0, 10000)).padStart(4, '0')}`;
      try {
        acceptance = await this.training.acceptAgreement(
          salesId,
          input.version,
          receiptCode,
          profile.name,
          profile.salesCode,
        );
      } catch (err) {
        // 23505 = tabrakan receipt_code antar sales: coba kode baru.
        if ((err as { code?: string }).code === '23505') {
          lastError = err;
          continue;
        }
        throw err;
      }
    }
    if (!acceptance) {
      throw lastError instanceof Error ? lastError : new Error('Gagal menerbitkan kode bukti');
    }
    return {
      version: acceptance.version,
      acceptedAt: acceptance.acceptedAt.toISOString(),
      receiptCode: acceptance.receiptCode,
      salesName: acceptance.salesName,
      salesCode: acceptance.salesCode,
      created: true,
    };
  }
}

/** Mengubah progres database menjadi respons. */
function toProgressBody(progress: ModuleProgress): TrainingModuleBody['progress'] {
  return {
    moduleId: progress.moduleId,
    status: progress.status as TrainingModuleBody['progress']['status'],
    materialRead: progress.materialRead,
    bestAttempt: progress.bestAttempt ? toAttemptBody(progress.bestAttempt) : null,
    lastAttempt: progress.lastAttempt ? toAttemptBody(progress.lastAttempt) : null,
  };
}

/** Mengubah modul database menjadi respons daftar. */
function toModuleBody(
  module: { id: string; title: string; category: string; durationMinutes: number; summary: string; passingScore: number },
  questionCount: number,
  progress: ModuleProgress,
): TrainingModuleBody {
  return {
    module_id: module.id,
    title: module.title,
    category: module.category as TrainingModuleBody['category'],
    durationMinutes: module.durationMinutes,
    summary: module.summary,
    passingScore: module.passingScore,
    questionCount,
    progress: toProgressBody(progress),
  };
}
