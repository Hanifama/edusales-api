import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Status pendaftaran cerminan aplikasi. */
export const registrationStatusSchema = z.enum([
  'submitted',
  'under_review',
  'needs_revision',
  'awaiting_completion',
  'approved',
  'rejected',
]);

/** Bagian KYC yang bisa diminta perbaikannya. */
export const fixSectionSchema = z.enum(['identity', 'ktp', 'selfie', 'bank']);

/** Channel sales cerminan aplikasi. */
export const channelSchema = z.enum(['FL', 'OL', 'HY']);

/** Body simpan pilihan channel + wilayah (ChannelScreen). */
export const channelSubmissionSchema = z
  .object({
    channel: channelSchema,
    region: z.string().trim().min(1, 'Wilayah wajib dipilih').max(60),
  })
  .meta({
    examples: [{ channel: 'FL', region: 'jakarta' }],
  });

/** Bentuk pilihan channel + wilayah tersimpan. */
export const channelBodySchema = z.object({
  channel: channelSchema,
  channelLabel: z.string(),
  region: z.string(),
  regionLabel: z.string().nullable(),
});

/** Body ajukan verifikasi KYC, cerminan skema aplikasi. */
export const kycSubmissionSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    fullName: z.string().trim().min(3, 'Nama lengkap wajib diisi').max(100),
    nik: z.string().regex(/^\d{16}$/, 'NIK harus 16 digit angka'),
    address: z.string().trim().min(1, 'Alamat domisili wajib diisi').max(500),
    ktpPhoto: z.string().trim().url('Foto KTP harus URL hasil upload').max(2000),
    selfiePhoto: z.string().trim().url('Foto diri harus URL hasil upload').max(2000),
    bankName: z.string().trim().min(1, 'Nama bank wajib diisi').max(100),
    accountNumber: z.string().regex(/^\d{6,20}$/, 'Nomor rekening harus 6 sampai 20 digit angka'),
    accountHolder: z.string().trim().min(1, 'Nama pemilik rekening wajib diisi').max(100),
  })
  .meta({
    examples: [
      {
        clientRequestId: 'c1d2e3f4-1111-4222-8333-0123456789ab',
        fullName: 'Rizky Ramadhan',
        nik: '3174010101900001',
        address: 'Jl. Merdeka No. 123, Jakarta',
        ktpPhoto: 'http://localhost:3000/uploads/kyc/contoh-ktp.jpg',
        selfiePhoto: 'http://localhost:3000/uploads/kyc/contoh-selfie.jpg',
        bankName: 'Bank Mandiri',
        accountNumber: '1234567890',
        accountHolder: 'Rizky Ramadhan',
      },
    ],
  });

/** Nilai revisi parsial; wajib per bagian yang diminta. */
const revisionValuesSchema = z.object({
  fullName: z.string().trim().min(3, 'Nama lengkap wajib diisi').max(100).optional(),
  nik: z.string().regex(/^\d{16}$/, 'NIK harus 16 digit angka').optional(),
  address: z.string().trim().min(1, 'Alamat domisili wajib diisi').max(500).optional(),
  ktpPhoto: z.string().trim().url('Foto KTP harus URL hasil upload').max(2000).optional(),
  selfiePhoto: z.string().trim().url('Foto diri harus URL hasil upload').max(2000).optional(),
  bankName: z.string().trim().min(1, 'Nama bank wajib diisi').max(100).optional(),
  accountNumber: z
    .string()
    .regex(/^\d{6,20}$/, 'Nomor rekening harus 6 sampai 20 digit angka')
    .optional(),
  accountHolder: z.string().trim().min(1, 'Nama pemilik rekening wajib diisi').max(100).optional(),
});

/** Body kirim ulang perbaikan KYC per bagian yang diminta HRD. */
export const revisionSubmissionSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    sections: fixSectionSchema.array().min(1, 'Pilih bagian yang diperbaiki'),
    values: revisionValuesSchema,
  })
  .superRefine((input, ctx) => {
    const need = (section: string, present: boolean) => {
      if (input.sections.includes(section as 'identity') && !present) {
        ctx.addIssue({ code: 'custom', path: ['values'], message: `Bagian ${section} wajib diisi` });
      }
    };
    need('identity', !!input.values.fullName && !!input.values.nik && !!input.values.address);
    need('ktp', !!input.values.ktpPhoto);
    need('selfie', !!input.values.selfiePhoto);
    need(
      'bank',
      !!input.values.bankName && !!input.values.accountNumber && !!input.values.accountHolder,
    );
  });

/** Bentuk satu item checklist kelengkapan. */
export const checklistItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  state: z.enum(['done', 'pending', 'issue']),
  note: z.string().optional(),
});

/** Bentuk status pendaftaran. */
export const onboardingStatusSchema = z.object({
  status: registrationStatusSchema,
  submittedAt: z.string(),
  reviewerNote: z.string().nullable(),
  channel: channelSchema.nullable(),
  channelLabel: z.string().nullable(),
  region: z.string().nullable(),
  regionLabel: z.string().nullable(),
  checklist: z.array(checklistItemSchema),
});

/** Bentuk satu riwayat versi pengajuan. */
export const submissionVersionSchema = z.object({
  version: z.number(),
  submittedAt: z.string(),
  result: z.string(),
});

/** Nilai sebelumnya untuk prefill form revisi (tanpa foto). */
export const previousKycSchema = z.object({
  fullName: z.string(),
  nik: z.string(),
  address: z.string(),
  bankName: z.string(),
  accountNumber: z.string(),
  accountHolder: z.string(),
});

/** Bentuk info revisi untuk layar Perbaiki pengajuan. */
export const revisionInfoSchema = z.object({
  sections: z.array(fixSectionSchema),
  reviewerNote: z.string().nullable(),
  issues: z.array(checklistItemSchema),
  history: z.array(submissionVersionSchema),
  previous: previousKycSchema,
});

/** Bentuk hasil kirim KYC/revisi. */
export const kycSubmittedSchema = z.object({
  status: registrationStatusSchema,
  version: z.number(),
  submittedAt: z.string(),
  created: z.boolean(),
});

/** Keputusan review HRD atas satu pengajuan. */
export const reviewDecisionSchema = z.enum(['under_review', 'needs_revision', 'approved', 'rejected']);

/** Body review HRD: keputusan + bagian bermasalah + catatan. */
export const reviewApplicationSchema = z
  .object({
    decision: reviewDecisionSchema,
    fixSections: fixSectionSchema.array().default([]),
    sectionNotes: z.record(z.string(), z.string().trim().max(500)).default({}),
    reviewerNote: z.string().trim().max(1000).optional(),
  })
  .refine(
    (v) => v.decision !== 'needs_revision' || v.fixSections.length > 0,
    { message: 'fixSections wajib diisi saat needs_revision' },
  )
  .meta({
    examples: [
      {
        decision: 'needs_revision',
        fixSections: ['ktp'],
        sectionNotes: { ktp: 'Foto buram dan NIK tidak terbaca.' },
        reviewerNote: 'Mohon unggah ulang foto KTP yang jelas.',
      },
    ],
  });

/** Bentuk satu ringkasan pengajuan di antrean HRD. */
export const applicationSummarySchema = z.object({
  userId: z.string(),
  fullName: z.string(),
  channel: channelSchema.nullable(),
  region: z.string().nullable(),
  status: registrationStatusSchema,
  version: z.number(),
  submittedAt: z.string(),
});

/** Query antrean pengajuan HRD: filter status + halaman. */
export const listApplicationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum([...registrationStatusSchema.options, 'all']).default('all'),
});

/** Bentuk hasil review HRD (aktivasi membawa kode sales). */
export const reviewResultSchema = z.object({
  status: registrationStatusSchema,
  salesCode: z.string().nullable(),
  channel: channelSchema.nullable(),
  region: z.string().nullable(),
  activatedAt: z.string().nullable(),
});

export type ChannelSubmissionInput = z.infer<typeof channelSubmissionSchema>;
export type ChannelBody = z.infer<typeof channelBodySchema>;
export type ReviewDecisionInput = z.infer<typeof reviewApplicationSchema>;
export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;
export type ApplicationSummaryBody = z.infer<typeof applicationSummarySchema>;
export type ReviewResultBody = z.infer<typeof reviewResultSchema>;
export type KycSubmissionInput = z.infer<typeof kycSubmissionSchema>;
export type RevisionSubmissionInput = z.infer<typeof revisionSubmissionSchema>;
export type OnboardingStatusBody = z.infer<typeof onboardingStatusSchema>;
export type RevisionInfoBody = z.infer<typeof revisionInfoSchema>;
