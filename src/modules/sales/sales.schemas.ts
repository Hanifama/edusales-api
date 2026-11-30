import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Status penjualan cerminan aplikasi. */
export const saleStatusSchema = z.enum([
  'draft',
  'submitted',
  'needs_revision',
  'validated',
  'rejected',
  'cancelled',
]);

/** Sumber penjualan: lapangan atau online. */
export const saleSourceSchema = z.enum(['field', 'online']);

/** Periode tanggal daftar penjualan cerminan aplikasi. */
export const salePeriodSchema = z.enum(['all', '7d', '30d']).default('all');

/** Query daftar penjualan: cari, filter, halaman. */
export const listSalesQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum([...saleStatusSchema.options, 'all']).default('all'),
  period: salePeriodSchema,
  storeId: z.string().trim().min(1).max(36).optional(),
  /** Filter sales; hanya berlaku untuk staf. */
  salesId: z.string().trim().min(1).max(36).optional(),
});

/** Satu baris produk penjualan. Diskon untuk seluruh baris (Rp). */
export const saleItemInputSchema = z
  .object({
    productId: z.string().trim().min(1, 'Produk belum dipilih').max(36),
    quantity: z.number().int('Jumlah harus bilangan bulat').min(1, 'Jumlah minimal 1'),
    price: z.number().min(1, 'Harga harus lebih dari 0'),
    discount: z.number().min(0).default(0),
  })
  .refine((v) => v.discount <= v.quantity * v.price, {
    message: 'Diskon melebihi nilai baris',
    path: ['discount'],
  });

/** Toleransi waktu futuro: jam HP boleh 60 detik lebih maju. */
const FUTURE_TOLERANCE_MS = 60 * 1000;

/** Body catat penjualan, cerminan skema aplikasi. */
export const createSaleSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    storeId: z.string().trim().min(1, 'Pilih pelanggan (toko)').max(36),
    at: z
      .string()
      .refine((v) => !Number.isNaN(new Date(v).getTime()), { message: 'Tanggal tidak valid' })
      .refine((v) => new Date(v).getTime() <= Date.now() + FUTURE_TOLERANCE_MS, {
        message: 'Tanggal penjualan tidak boleh di masa depan',
      }),
    reference: z
      .string()
      .trim()
      .min(3, 'Isi nomor referensi (mis. nomor nota atau invoice)')
      .max(100),
    source: saleSourceSchema.default('field'),
    /** Id kunjungan yang terkait, bila ada (M30). */
    activityId: z.string().trim().min(1).max(36).optional(),
    items: z
      .array(saleItemInputSchema)
      .min(1, 'Tambahkan minimal 1 produk')
      .max(20, 'Maksimal 20 produk'),
    /** URL hasil POST /api/v1/uploads, 1-5 bukti. */
    evidence: z
      .array(z.string().trim().url('Bukti harus URL hasil upload').max(2000))
      .min(1, 'Tambahkan minimal 1 bukti penjualan')
      .max(5, 'Maksimal 5 bukti'),
    note: z.string().max(300, 'Catatan maksimal 300 karakter').default(''),
    /** Id penjualan yang diperbaiki; kiriman menjadi versi barunya. */
    revisionOf: z.string().trim().min(1).max(36).optional(),
  })
  .meta({
    examples: [
      {
        clientRequestId: 'b1b2c3d4-1111-4222-8333-0123456789ab',
        storeId: 's1',
        at: '2026-11-26T10:00:00+07:00',
        reference: 'INV-2611-003',
        source: 'field',
        items: [{ productId: 'p1', quantity: 3, price: 125000, discount: 25000 }],
        evidence: ['http://localhost:3000/uploads/sales/contoh-1.jpg'],
        note: '',
      },
    ],
  });

/** Bagian penjualan yang bisa dikoreksi. */
export const correctionSectionSchema = z.enum(['items', 'price', 'reference', 'date', 'customer']);

/** Body ajukan koreksi penjualan tervalidasi. */
export const correctionRequestSchema = z.object({
  clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
  sections: correctionSectionSchema
    .array()
    .min(1, 'Pilih bagian yang perlu dikoreksi'),
  proposed: z.string().trim().min(3, 'Tulis nilai yang benar'),
  reason: z.string().trim().min(10, 'Tulis alasan dengan jelas (minimal 10 karakter)'),
  evidence: z
    .array(z.string().trim().url('Bukti harus URL hasil upload').max(2000))
    .min(1, 'Tambahkan minimal 1 bukti pendukung')
    .max(5, 'Maksimal 5 bukti'),
});

/** Body ajukan pembatalan penjualan tervalidasi. */
export const cancellationRequestSchema = z.object({
  clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
  reason: z.string().trim().min(10, 'Tulis alasan dengan jelas (minimal 10 karakter)'),
  evidence: z
    .array(z.string().trim().url('Bukti harus URL hasil upload').max(2000))
    .min(1, 'Tambahkan minimal 1 bukti pendukung')
    .max(5, 'Maksimal 5 bukti'),
});

/** Bentuk ringkas penjualan untuk kartu riwayat. */
export const saleSummarySchema = z.object({
  sale_id: z.string(),
  reference: z.string(),
  storeId: z.string(),
  customerName: z.string(),
  at: z.string(),
  total: z.number(),
  status: saleStatusSchema,
  source: saleSourceSchema,
  activityId: z.string().nullable(),
  evidenceCount: z.number(),
  version: z.number(),
  // Dipakai kartu list + feed aktivitas agar tak perlu N+1 detail.
  itemCount: z.number(),
  reason: z.string().nullable(),
});

/** Bentuk satu baris produk di detail penjualan. */
export const saleItemSchema = z.object({
  productId: z.string(),
  name: z.string(),
  unit: z.string(),
  quantity: z.number(),
  price: z.number(),
  discount: z.number(),
  lineTotal: z.number(),
});

/** Bentuk satu peristiwa timeline status penjualan. */
export const saleEventSchema = z.object({
  status: saleStatusSchema,
  at: z.string(),
  actor: z.string(),
  reason: z.string().optional(),
});

/** Bentuk pengajuan koreksi/pembatalan yang menunggu review. */
export const saleRequestSchema = z.object({
  request_id: z.string(),
  saleId: z.string(),
  kind: z.enum(['correction', 'cancellation']),
  type: z.enum(['correction', 'cancellation']),
  sections: z.array(z.string()),
  proposed: z.string().nullable(),
  reason: z.string(),
  evidence: z.array(z.string()),
  status: z.string(),
  requestedAt: z.string(),
});

/** Bentuk detail penjualan. */
export const saleDetailSchema = saleSummarySchema.extend({
  items: z.array(saleItemSchema),
  evidence: z.array(z.string()),
  timeline: z.array(saleEventSchema),
  note: z.string(),
  pendingRequest: saleRequestSchema.nullable(),
});

/** Bentuk hasil catat penjualan: detail, flag baru, peringatan nota ganda. */
export const saleCreatedSchema = z.object({
  sale: saleDetailSchema,
  created: z.boolean(),
  duplicateReference: z.boolean(),
});

/** Bentuk daftar penjualan: item plus total tervalidasi sesuai filter. */
export const saleListSchema = z.object({
  items: z.array(saleSummarySchema),
  validatedTotal: z.number(),
});

export type ListSalesQuery = z.infer<typeof listSalesQuerySchema>;
export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type CorrectionRequestInput = z.infer<typeof correctionRequestSchema>;
export type CancellationRequestInput = z.infer<typeof cancellationRequestSchema>;
export type SaleSummaryBody = z.infer<typeof saleSummarySchema>;
export type SaleDetailBody = z.infer<typeof saleDetailSchema>;
