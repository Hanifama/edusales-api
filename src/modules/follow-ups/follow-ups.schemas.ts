import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Status follow-up cerminan aplikasi (overdue dihitung, bukan disimpan). */
export const followUpStatusSchema = z.enum(['scheduled', 'overdue', 'completed', 'cancelled']);

/** Status tersimpan di database. */
export const storedFollowUpStatusSchema = z.enum(['scheduled', 'completed', 'cancelled']);

/** Opsi pengingat cerminan aplikasi (menit sebelum jadwal). */
export const remindBeforeSchema = z.union([
  z.literal(0),
  z.literal(15),
  z.literal(60),
  z.literal(1440),
]);

/** Query daftar follow-up: cari, filter status, halaman. */
export const listFollowUpsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum([...followUpStatusSchema.options, 'all']).default('all'),
  storeId: z.string().trim().min(1).max(36).optional(),
  /** Filter sales; hanya berlaku untuk staf. */
  salesId: z.string().trim().min(1).max(36).optional(),
});

/** Body buat jadwal follow-up (clientRequestId opsional: dibuatkan server bila absen). */
export const createFollowUpSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100).optional(),
    storeId: z.string().trim().min(1, 'Pilih toko yang akan di-follow-up.').max(36),
    scheduledAt: z
      .string()
      .refine((v) => !Number.isNaN(new Date(v).getTime()), {
        message: 'Tanggal dan waktu tidak valid',
      }),
    remindBeforeMinutes: remindBeforeSchema.default(15),
    note: z.string().trim().max(500, 'Catatan maksimal 500 karakter').default(''),
    /** Id kunjungan asal jadwal, bila dibuat dari kunjungan. */
    visitId: z.string().trim().min(1).max(36).optional(),
    /** Id notifikasi lokal perangkat (untuk sinkron pengingat). */
    notificationId: z.string().trim().max(200).optional(),
  })
  .meta({
    examples: [
      {
        clientRequestId: 'd1e2f3a4-1111-4222-8333-0123456789ab',
        storeId: 's2',
        scheduledAt: '2026-11-27T10:00:00+07:00',
        remindBeforeMinutes: 15,
        note: 'Konfirmasi ulang penawaran paket produk.',
      },
    ],
  });

/** Body ubah jadwal: semua opsional, minimal satu perubahan. */
export const updateFollowUpSchema = z
  .object({
    storeId: z.string().trim().min(1).max(36).optional(),
    scheduledAt: z
      .string()
      .refine((v) => !Number.isNaN(new Date(v).getTime()), {
        message: 'Tanggal dan waktu tidak valid',
      })
      .optional(),
    remindBeforeMinutes: remindBeforeSchema.optional(),
    note: z.string().trim().max(500, 'Catatan maksimal 500 karakter').optional(),
    notificationId: z.string().trim().max(200).optional(),
    status: storedFollowUpStatusSchema.optional(),
  })
  .refine((v) => Object.values(v).some((field) => field !== undefined), {
    message: 'Minimal satu perubahan wajib diisi',
  });

/** Bentuk follow-up untuk daftar dan detail. */
export const followUpSchema = z.object({
  follow_up_id: z.string(),
  storeId: z.string(),
  storeName: z.string(),
  storeRegion: z.string(),
  scheduledAt: z.string(),
  remindBeforeMinutes: z.number(),
  note: z.string(),
  status: followUpStatusSchema,
  visitId: z.string().nullable(),
  notificationId: z.string().nullable(),
  completedAt: z.string().nullable(),
});

/** Bentuk hasil buat jadwal: item plus flag baru. */
export const followUpCreatedSchema = z.object({
  followUp: followUpSchema,
  created: z.boolean(),
});

export type ListFollowUpsQuery = z.infer<typeof listFollowUpsQuerySchema>;
export type CreateFollowUpInput = z.infer<typeof createFollowUpSchema>;
export type UpdateFollowUpInput = z.infer<typeof updateFollowUpSchema>;
export type FollowUpBody = z.infer<typeof followUpSchema>;
