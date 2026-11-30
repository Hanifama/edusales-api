import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Status rincian komisi cerminan aplikasi. */
export const commissionStatusSchema = z.enum([
  'estimated',
  'eligible',
  'approved',
  'scheduled',
  'paid',
  'adjusted',
]);

/** Status payout batch cerminan aplikasi. */
export const payoutStatusSchema = z.enum([
  'preparing',
  'pending_approval',
  'approved',
  'processing',
  'success',
  'failed',
]);

/** Kategori sengketa cerminan aplikasi. */
export const disputeCategorySchema = z.enum([
  'missing_commission',
  'wrong_amount',
  'late_payment',
  'other',
]);

/** Status sengketa cerminan aplikasi. */
export const disputeStatusSchema = z.enum(['submitted', 'under_review', 'approved', 'rejected']);

/** Periode YYYY-MM, default bulan berjalan. */
export const periodSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Periode harus YYYY-MM')
  .optional();

/** Query ringkasan komisi: periode opsional. */
export const commissionSummaryQuerySchema = z.object({
  period: periodSchema,
  /** Filter sales; hanya berlaku untuk staf. */
  salesId: z.string().trim().min(1).max(36).optional(),
});

/** Query rincian komisi: cari, filter status, halaman. */
export const listCommissionItemsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum([...commissionStatusSchema.options, 'all']).default('all'),
  period: periodSchema,
  /** Filter sales; hanya berlaku untuk staf. */
  salesId: z.string().trim().min(1).max(36).optional(),
});

/** Query daftar payout: filter status, halaman. */
export const listPayoutsQuerySchema = paginationQuerySchema.extend({
  status: z.enum([...payoutStatusSchema.options, 'all']).default('all'),
  /** Filter sales; hanya berlaku untuk staf. */
  salesId: z.string().trim().min(1).max(36).optional(),
});

/** Query detail payout: sertakan item atau tidak. */
export const payoutDetailQuerySchema = z.object({
  include: z.enum(['items', 'none']).default('items'),
});

/** Query daftar sengketa: halaman. */
export const listDisputesQuerySchema = paginationQuerySchema.extend({
  /** Filter sales; hanya berlaku untuk staf. */
  salesId: z.string().trim().min(1).max(36).optional(),
});

/** Body ajukan sengketa komisi. */
export const createDisputeSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    category: disputeCategorySchema,
    saleReference: z.string().trim().max(100).default(''),
    description: z
      .string()
      .trim()
      .min(10, 'Tulis penjelasan kendala komisi (minimal 10 karakter)')
      .max(2000),
    expectedAmount: z.number().min(0).optional(),
  })
  .meta({
    examples: [
      {
        clientRequestId: 'f1a2b3c4-1111-4222-8333-0123456789ab',
        category: 'missing_commission',
        saleReference: 'INV-2611-002',
        description: 'Penjualan sudah tervalidasi namun belum muncul di rincian komisi.',
        expectedAmount: 24000,
      },
    ],
  });

/** Bentuk satu rincian komisi. */
export const commissionItemSchema = z.object({
  commission_id: z.string(),
  referenceNumber: z.string(),
  transactionType: z.string(),
  sourceLabel: z.string(),
  productName: z.string(),
  saleAmount: z.number(),
  ratePercent: z.number(),
  commissionAmount: z.number(),
  ruleVersion: z.string(),
  date: z.string(),
  status: commissionStatusSchema,
  note: z.string().nullable(),
  payoutId: z.string().nullable(),
});

/** Bentuk ringkasan komisi satu periode. */
export const commissionSummarySchema = z.object({
  period: z.string(),
  periodLabel: z.string(),
  estimatedTotal: z.number(),
  approvedTotal: z.number(),
  paidTotal: z.number(),
  nextPayoutDate: z.string().nullable(),
});

/** Bentuk satu payout batch. */
export const payoutSchema = z.object({
  payout_id: z.string(),
  payoutNumber: z.string(),
  periodLabel: z.string(),
  paidAt: z.string().nullable(),
  status: payoutStatusSchema,
  grossAmount: z.number(),
  taxDeduction: z.number(),
  adminFee: z.number(),
  netAmount: z.number(),
  bankName: z.string(),
  maskedAccount: z.string(),
  accountHolder: z.string(),
  transferReference: z.string().nullable(),
  itemsCount: z.number(),
  failedReason: z.string().nullable(),
});

/** Bentuk detail payout beserta itemnya. */
export const payoutDetailSchema = payoutSchema.extend({
  items: z.array(commissionItemSchema),
});

/** Bentuk satu sengketa komisi. */
export const disputeSchema = z.object({
  dispute_id: z.string(),
  ticketNumber: z.string(),
  saleReference: z.string(),
  category: disputeCategorySchema,
  description: z.string(),
  expectedAmount: z.number().nullable(),
  status: disputeStatusSchema,
  createdAt: z.string(),
  adminNote: z.string().nullable(),
});

/** Bentuk hasil ajukan sengketa: tiket plus flag baru. */
export const disputeCreatedSchema = z.object({
  dispute: disputeSchema,
  created: z.boolean(),
});

export type CommissionSummaryQuery = z.infer<typeof commissionSummaryQuerySchema>;
export type ListCommissionItemsQuery = z.infer<typeof listCommissionItemsQuerySchema>;
export type ListPayoutsQuery = z.infer<typeof listPayoutsQuerySchema>;
export type PayoutDetailQuery = z.infer<typeof payoutDetailQuerySchema>;
export type ListDisputesQuery = z.infer<typeof listDisputesQuerySchema>;
export type CreateDisputeInput = z.infer<typeof createDisputeSchema>;
export type CommissionItemBody = z.infer<typeof commissionItemSchema>;
export type CommissionSummaryBody = z.infer<typeof commissionSummarySchema>;
export type PayoutBody = z.infer<typeof payoutSchema>;
export type DisputeBody = z.infer<typeof disputeSchema>;
