import { z } from 'zod';

/** Kategori modul training cerminan aplikasi. */
export const trainingCategorySchema = z.enum(['product', 'sop', 'compliance']);

/** Status progres modul cerminan aplikasi. */
export const trainingStatusSchema = z.enum(['not_started', 'in_progress', 'completed']);

/** Query daftar modul: filter kategori. */
export const listModulesQuerySchema = z.object({
  category: z.enum([...trainingCategorySchema.options, 'all']).default('all'),
});

/** Body kirim jawaban kuis: satu indeks per soal. */
export const quizAttemptSchema = z.object({
  answers: z.array(z.number().int().min(0)).min(1, 'Jawaban wajib diisi'),
});

/** Body setujui perjanjian kemitraan. */
export const acceptAgreementSchema = z.object({
  version: z.string().trim().min(1, 'Versi wajib diisi').max(20),
});

/** Bentuk satu section materi. */
export const trainingSectionSchema = z.object({
  heading: z.string(),
  body: z.string(),
  bullets: z.array(z.string()).optional(),
});

/** Bentuk satu soal kuis tanpa kunci jawaban. */
export const quizQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  options: z.array(z.string()),
});

/** Bentuk satu hasil attempt kuis. */
export const quizAttemptResultSchema = z.object({
  score: z.number(),
  correctCount: z.number(),
  totalCount: z.number(),
  passed: z.boolean(),
  completedAt: z.string(),
  answers: z.array(z.number()),
});

/** Bentuk progres satu modul. */
export const moduleProgressSchema = z.object({
  moduleId: z.string(),
  status: trainingStatusSchema,
  materialRead: z.boolean(),
  bestAttempt: quizAttemptResultSchema.nullable(),
  lastAttempt: quizAttemptResultSchema.nullable(),
});

/** Bentuk ringkas modul untuk daftar + progres. */
export const trainingModuleSchema = z.object({
  module_id: z.string(),
  title: z.string(),
  category: trainingCategorySchema,
  durationMinutes: z.number(),
  summary: z.string(),
  passingScore: z.number(),
  questionCount: z.number(),
  progress: moduleProgressSchema,
});

/** Bentuk detail modul: materi + soal + progres. */
export const trainingModuleDetailSchema = trainingModuleSchema.extend({
  sections: z.array(trainingSectionSchema),
  quiz: z.array(quizQuestionSchema),
});

/** Bentuk satu pembahasan soal hasil attempt. */
export const quizReviewSchema = z.object({
  questionId: z.string(),
  correct: z.boolean(),
  correctIndex: z.number(),
  explanation: z.string().nullable(),
});

/** Bentuk hasil kirim attempt: nilai + pembahasan. */
export const quizAttemptResponseSchema = quizAttemptResultSchema.extend({
  results: z.array(quizReviewSchema),
});

/** Bentuk satu klausul perjanjian. */
export const agreementClauseSchema = z.object({
  title: z.string(),
  content: z.string(),
});

/** Bentuk perjanjian aktif + penerimaan milik sendiri. */
export const agreementResponseSchema = z.object({
  version: z.string(),
  title: z.string(),
  effectiveDate: z.string(),
  firstParty: z.string(),
  secondPartyRole: z.string(),
  summary: z.string(),
  clauses: z.array(agreementClauseSchema),
  acceptance: z
    .object({
      version: z.string(),
      acceptedAt: z.string(),
      receiptCode: z.string(),
      salesName: z.string(),
      salesCode: z.string(),
    })
    .nullable(),
});

export type ListModulesQuery = z.infer<typeof listModulesQuerySchema>;
export type QuizAttemptInput = z.infer<typeof quizAttemptSchema>;
export type AcceptAgreementInput = z.infer<typeof acceptAgreementSchema>;
export type TrainingModuleBody = z.infer<typeof trainingModuleSchema>;
export type TrainingModuleDetailBody = z.infer<typeof trainingModuleDetailSchema>;
