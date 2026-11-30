import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';
import { phoneSchema } from '../../shared/phone.js';

// Aturan validasi disalin dari aplikasi agar server selaras.
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Validasi email kontak seperti di aplikasi. */
export const contactEmailSchema = z
  .string()
  .trim()
  .max(255)
  .refine((v) => emailPattern.test(v), 'Masukkan email yang valid');

/** Bagian kontak pada pengajuan perubahan: email dan HP wajib sepasang. */
export const contactChangeSchema = z.object({
  email: contactEmailSchema,
  phone: phoneSchema,
});

/** Bagian rekening pada pengajuan perubahan, cerminan skema aplikasi. */
export const bankChangeSchema = z.object({
  bankName: z.string().trim().min(1, 'Nama bank wajib diisi').max(100),
  accountNumber: z.string().regex(/^\d{6,20}$/, 'Nomor rekening harus 6 sampai 20 digit angka'),
  accountHolder: z.string().trim().min(1, 'Nama pemilik rekening wajib diisi').max(100),
});

/** Body PATCH /profile: idempotency key plus minimal salah satu perubahan. */
export const submitProfileChangeSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    contact: contactChangeSchema.optional(),
    bank: bankChangeSchema.optional(),
    address: z.string().trim().min(1, 'Alamat wajib diisi').max(500).optional(),
  })
  .refine(
    (v) => v.contact !== undefined || v.bank !== undefined || v.address !== undefined,
    { message: 'Minimal ubah kontak, rekening, atau alamat' },
  )
  .meta({
    examples: [
      {
        clientRequestId: 'c9b1d8e0-7a6b-4c5d-9e8f-0123456789ab',
        contact: { email: 'rizky.baru@example.com', phone: '0812-3456-7890' },
        bank: {
          bankName: 'Bank Central Asia',
          accountNumber: '1234567890',
          accountHolder: 'Rizky Ramadhan',
        },
        address: 'Jl. Merdeka No. 123, Jakarta',
      },
    ],
  })
  .meta({
    examples: [
      {
        clientRequestId: 'c9b1d8e0-7a6b-4c5d-9e8f-0123456789ab',
        contact: { email: 'rizky.baru@example.com', phone: '0812-3456-7890' },
        bank: {
          bankName: 'Bank Central Asia',
          accountNumber: '1234567890',
          accountHolder: 'Rizky Ramadhan',
        },
      },
    ],
  });

/** Body ubah password: password baru min 8 dan harus berbeda (alias current/password ala aplikasi). */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Password saat ini wajib diisi').optional(),
    current: z.string().min(1, 'Password saat ini wajib diisi').optional(),
    newPassword: z.string().min(8, 'Password baru minimal 8 karakter').max(100).optional(),
    password: z.string().min(8, 'Password baru minimal 8 karakter').max(100).optional(),
  })
  .refine((v) => v.currentPassword !== undefined || v.current !== undefined, {
    message: 'Sertakan password saat ini',
  })
  .refine((v) => v.newPassword !== undefined || v.password !== undefined, {
    message: 'Sertakan password baru',
  })
  .refine(
    (v) => (v.newPassword ?? v.password) !== (v.currentPassword ?? v.current),
    {
      path: ['newPassword'],
      message: 'Password baru harus berbeda dari yang lama',
    },
  )
  .meta({
    examples: [{ currentPassword: 'password123', newPassword: 'password-baru-123' }],
  });

/** Preferensi notifikasi: tiga saklar boolean. */
export const notificationPrefsSchema = z
  .object({
    review: z.boolean(),
    revision: z.boolean(),
    announcement: z.boolean(),
  })
  .meta({
    examples: [{ review: true, revision: true, announcement: false }],
  });

/** Bentuk profil sales di respons API, cerminan tipe aplikasi. */
export const salesProfileResponseSchema = z.object({
  userId: z.string(),
  name: z.string(),
  salesCode: z.string(),
  channel: z.string(),
  channelLabel: z.string(),
  region: z.string(),
  supervisor: z.object({ name: z.string(), role: z.string() }),
  email: z.string(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  status: z.string(),
  activatedAt: z.string().nullable(),
  bank: z.object({
    bankName: z.string().nullable(),
    accountNumber: z.string().nullable(),
    accountHolder: z.string().nullable(),
    verification: z.string(),
  }),
});

/** Bentuk pengajuan perubahan di respons API. */
export const changeRequestResponseSchema = z.object({
  requestId: z.string(),
  status: z.string(),
  requestedAt: z.string(),
  reviewerNote: z.string().nullable(),
  contact: z.object({ email: z.string(), phone: z.string() }).nullable(),
  bank: z.object({
    bankName: z.string(),
    accountNumber: z.string(),
    accountHolder: z.string(),
  }).nullable(),
  address: z.string().nullable(),
});

/** Query antrean pengajuan profil HRD: filter status + halaman. */
export const listChangeRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'),
});

/** Body review HRD atas satu pengajuan profil. */
export const reviewChangeRequestSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    reviewerNote: z.string().trim().max(1000).optional(),
  })
  .meta({
    examples: [{ decision: 'approved', reviewerNote: 'Rekening cocok dengan KTP.' }],
  });

/** Alasan hapus akun, cerminan daftar aplikasi (acknowledged + frasa tetap validasi klien). */
export const deletionReasonSchema = z.enum([
  'no_longer_partner',
  'switching_account',
  'app_issue',
  'other',
]);

/** Body POST /deletion-requests: idempotency key plus alasan/catatan opsional. */
export const submitDeletionRequestSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    reason: deletionReasonSchema.optional(),
    note: z.string().trim().max(300, 'Catatan maksimal 300 karakter').optional(),
  })
  .meta({
    examples: [
      {
        clientRequestId: 'e9c2e8f1-8b7c-4d6e-af9f-1234567890ab',
        reason: 'switching_account',
        note: 'Pindah ke akun kantor yang baru.',
      },
    ],
  });

/** Query antrean pengajuan hapus akun HRD: filter status + halaman. */
export const listDeletionRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'),
});

/** Bentuk pengajuan hapus akun di respons API. */
export const deletionRequestResponseSchema = z.object({
  requestId: z.string(),
  status: z.string(),
  requestedAt: z.string(),
  reviewerNote: z.string().nullable(),
  reason: deletionReasonSchema.nullable(),
  note: z.string().nullable(),
});

/** Bentuk respons POST /deletion-requests: pengajuan yang tersimpan. */
export const deletionRequestSubmittedSchema = z.object({
  request: deletionRequestResponseSchema,
});

/** Bentuk respons GET /profile: profil plus pengajuan pending bila ada. */
export const profileResponseSchema = z.object({
  profile: salesProfileResponseSchema,
  pendingRequest: changeRequestResponseSchema.nullable(),
});

/** Bentuk respons PATCH /profile: pengajuan yang tersimpan. */
export const changeRequestSubmittedSchema = z.object({
  request: changeRequestResponseSchema,
});

export type SubmitProfileChangeInput = z.infer<typeof submitProfileChangeSchema>;
export type ListChangeRequestsQuery = z.infer<typeof listChangeRequestsQuerySchema>;
export type ReviewChangeRequestInput = z.infer<typeof reviewChangeRequestSchema>;
export type SubmitDeletionRequestInput = z.infer<typeof submitDeletionRequestSchema>;
export type ListDeletionRequestsQuery = z.infer<typeof listDeletionRequestsQuerySchema>;
export type DeletionRequestResponseBody = z.infer<typeof deletionRequestResponseSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type NotificationPrefsInput = z.infer<typeof notificationPrefsSchema>;
export type ProfileResponseBody = z.infer<typeof profileResponseSchema>;
export type SalesProfileResponseBody = z.infer<typeof salesProfileResponseSchema>;
export type ChangeRequestResponseBody = z.infer<typeof changeRequestResponseSchema>;
