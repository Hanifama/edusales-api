import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Hasil kunjungan cerminan aplikasi. */
export const visitResultSchema = z.enum(['visited', 'interested', 'not_interested', 'follow_up']);

/** Status review kunjungan cerminan aplikasi. */
export const visitStatusSchema = z.enum([
  'submitted',
  'rm_review',
  'awaiting_sh',
  'needs_revision',
  'approved',
  'rejected',
]);

/** Periode tanggal daftar kunjungan cerminan aplikasi. */
export const visitPeriodSchema = z.enum(['all', '7d', '30d']).default('all');

/** Query daftar kunjungan: filter status, periode, toko, sales, halaman. */
export const listVisitsQuerySchema = paginationQuerySchema.extend({
  status: z.enum([...visitStatusSchema.options, 'all']).default('all'),
  period: visitPeriodSchema,
  storeId: z.string().trim().min(1).max(36).optional(),
  /** Filter sales; hanya berlaku untuk staf. */
  salesId: z.string().trim().min(1).max(36).optional(),
});

/** Titik GPS bukti lokasi kunjungan. */
export const visitLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().nullable(),
});

/** Toleransi waktu futuro: jam HP boleh 60 detik lebih maju. */
const FUTURE_TOLERANCE_MS = 60 * 1000;

/** Body kirim kunjungan, cerminan skema aplikasi. */
export const createVisitSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    storeId: z.string().trim().min(1, 'Pilih toko yang dikunjungi').max(36),
    at: z
      .string()
      .refine((v) => !Number.isNaN(new Date(v).getTime()), {
        message: 'Tanggal dan waktu tidak valid',
      })
      .refine((v) => new Date(v).getTime() <= Date.now() + FUTURE_TOLERANCE_MS, {
        message: 'Waktu kunjungan tidak boleh di masa depan',
      }),
    location: visitLocationSchema,
    result: visitResultSchema,
    note: z.string().max(300, 'Catatan maksimal 300 karakter').default(''),
    /** URL hasil POST /api/v1/uploads, 1-5 foto. */
    photos: z
      .array(z.string().trim().url('Foto harus URL hasil upload').max(2000))
      .min(1, 'Tambahkan minimal 1 foto bukti')
      .max(5, 'Maksimal 5 foto'),
    /** Id kunjungan yang diperbaiki; kiriman menjadi versi barunya. */
    revisionOf: z.string().trim().min(1).max(36).optional(),
  })
  .meta({
    examples: [
      {
        clientRequestId: 'a1b2c3d4-1111-4222-8333-0123456789ab',
        storeId: 's1',
        at: '2026-11-26T10:00:00+07:00',
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'interested',
        note: 'Tertarik paket baru.',
        photos: ['http://localhost:3000/uploads/visits/contoh-1.jpg'],
      },
    ],
  });

/** Bentuk ringkas kunjungan untuk kartu riwayat. */
export const visitSummarySchema = z.object({
  visit_id: z.string(),
  storeId: z.string(),
  storeName: z.string(),
  region: z.string(),
  at: z.string(),
  result: visitResultSchema,
  status: visitStatusSchema,
  note: z.string(),
  photoCount: z.number(),
  location: visitLocationSchema,
  version: z.number(),
  revisionReason: z.string().nullable(),
});

/** Bentuk satu entri riwayat versi kunjungan. */
export const visitVersionSchema = z.object({
  version: z.number(),
  at: z.string(),
  status: visitStatusSchema,
  reason: z.string().optional(),
});

/** Bentuk detail kunjungan. */
export const visitDetailSchema = visitSummarySchema.extend({
  photos: z.array(z.string()),
  history: z.array(visitVersionSchema),
});

/** Bentuk hasil kirim kunjungan: detail plus flag baru. */
export const visitCreatedSchema = z.object({
  visit: visitDetailSchema,
  created: z.boolean(),
});

export type ListVisitsQuery = z.infer<typeof listVisitsQuerySchema>;
export type CreateVisitInput = z.infer<typeof createVisitSchema>;
export type VisitSummaryBody = z.infer<typeof visitSummarySchema>;
export type VisitDetailBody = z.infer<typeof visitDetailSchema>;
