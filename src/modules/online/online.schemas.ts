import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Jenis aktivitas digital cerminan aplikasi. */
export const onlineTypeSchema = z.enum(['posting', 'live', 'ads', 'chat', 'marketplace']);

/** Status aktivitas cerminan aplikasi (draft hanya lokal, tak dikirim). */
export const onlineStatusSchema = z.enum([
  'submitted',
  'rm_review',
  'awaiting_sh',
  'needs_revision',
  'approved',
  'rejected',
]);

/** Periode tanggal daftar aktivitas cerminan aplikasi. */
export const onlinePeriodSchema = z.enum(['all', '7d', '30d']).default('all');

/** Label pendek jenis untuk judul dan pencarian. */
export const ONLINE_TYPE_LABELS: Record<string, string> = {
  posting: 'Posting',
  live: 'Live',
  ads: 'Ads',
  chat: 'Chat',
  marketplace: 'Marketplace',
};

/** Label lengkap jenis untuk layar detail. */
export const ONLINE_TYPE_FULL_LABELS: Record<string, string> = {
  posting: 'Posting Media Sosial',
  live: 'Live Streaming',
  ads: 'Iklan Berbayar',
  chat: 'Tindak Lanjut Chat',
  marketplace: 'Promosi Marketplace',
};

/**
 * Platform per jenis — cerminan platformsByType aplikasi (formConfig.ts).
 * Ubah bersama bila master platform berubah.
 */
export const PLATFORMS_BY_TYPE: Record<string, string[]> = {
  posting: ['Instagram', 'TikTok', 'Facebook', 'YouTube'],
  live: ['TikTok Live', 'Instagram Live', 'Facebook Live', 'YouTube Live'],
  ads: ['Facebook Ads', 'Instagram Ads', 'TikTok Ads', 'Google Ads'],
  chat: ['WhatsApp', 'Telegram', 'Instagram DM', 'Messenger'],
  marketplace: ['Shopee', 'Tokopedia', 'TikTok Shop', 'Lazada'],
};

/** Aturan satu isian khusus jenis: wajib dan formatnya. */
export interface ExtraFieldRule {
  key: string;
  required: boolean;
  kind: 'text' | 'number' | 'money' | 'multiline' | 'select';
  options?: string[];
}

/**
 * Isian khusus per jenis — cerminan extraFieldsByType aplikasi.
 * Validasi mengikuti validateActivity.ts (M22).
 */
export const EXTRA_FIELDS_BY_TYPE: Record<string, ExtraFieldRule[]> = {
  posting: [{ key: 'link', required: false, kind: 'text' }],
  live: [
    { key: 'durationMinutes', required: true, kind: 'number' },
    { key: 'peakViewers', required: false, kind: 'number' },
  ],
  ads: [
    { key: 'cost', required: true, kind: 'money' },
    { key: 'results', required: true, kind: 'number' },
  ],
  chat: [
    { key: 'customers', required: true, kind: 'number' },
    { key: 'followUp', required: true, kind: 'multiline' },
  ],
  marketplace: [
    { key: 'shopName', required: true, kind: 'text' },
    { key: 'link', required: false, kind: 'text' },
    {
      key: 'promoType',
      required: true,
      kind: 'select',
      options: ['Flash Sale', 'Voucher Toko', 'Iklan Marketplace', 'Update Etalase'],
    },
  ],
};

/** Batas bukti: 5 berkas, total 50 MB. */
export const MAX_EVIDENCE_FILES = 5;
export const MAX_EVIDENCE_TOTAL_BYTES = 50 * 1024 * 1024;

/** Query daftar aktivitas: cari, filter, halaman. */
export const listOnlineQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  type: z.enum([...onlineTypeSchema.options, 'all']).default('all'),
  status: z.enum([...onlineStatusSchema.options, 'all']).default('all'),
  period: onlinePeriodSchema,
  /** Filter sales; hanya berlaku untuk staf. */
  salesId: z.string().trim().min(1).max(36).optional(),
});

/** Satu berkas bukti: URL hasil upload + jenis + nama + ukuran. */
export const onlineEvidenceInputSchema = z.object({
  url: z.string().trim().url('Bukti harus URL hasil upload').max(2000),
  kind: z.enum(['image', 'video']),
  name: z.string().trim().max(200).optional(),
  /** Ukuran byte dari pemilih berkas; kosong bila tak diketahui. */
  sizeBytes: z.number().int().min(0).optional(),
});

/** Toleransi waktu futuro: jam HP boleh 60 detik lebih maju. */
const FUTURE_TOLERANCE_MS = 60 * 1000;

/** Body ajukan aktivitas digital. */
export const createOnlineSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    schemaVersion: z.number().int().min(1),
    type: onlineTypeSchema,
    platform: z.string().trim().min(1, 'Pilih platform atau channel').max(50),
    productId: z.string().trim().min(1, 'Produk belum dipilih').max(36),
    at: z
      .string()
      .refine((v) => !Number.isNaN(new Date(v).getTime()), {
        message: 'Tanggal dan waktu tidak valid',
      })
      .refine((v) => new Date(v).getTime() <= Date.now() + FUTURE_TOLERANCE_MS, {
        message: 'Waktu aktivitas tidak boleh di masa depan',
      }),
    description: z
      .string()
      .trim()
      .min(1, 'Deskripsi aktivitas wajib diisi')
      .max(200, 'Deskripsi maksimal 200 karakter'),
    extra: z.record(z.string(), z.string().max(2000)).default({}),
    evidence: z
      .array(onlineEvidenceInputSchema)
      .min(1, 'Tambahkan minimal 1 bukti aktivitas')
      .max(MAX_EVIDENCE_FILES, `Maksimal ${MAX_EVIDENCE_FILES} berkas bukti`),
    /** Id aktivitas yang diperbaiki; kiriman menjadi versi barunya. */
    revisionOf: z.string().trim().min(1).max(36).optional(),
  })
  .superRefine((input, ctx) => {
    const fail = (path: string[], message: string): void => {
      ctx.addIssue({ code: 'custom', path, message });
    };
    if (!PLATFORMS_BY_TYPE[input.type]?.includes(input.platform)) {
      fail(['platform'], 'Pilih platform atau channel');
    }
    for (const field of EXTRA_FIELDS_BY_TYPE[input.type] ?? []) {
      const value = (input.extra[field.key] ?? '').trim();
      if (value === '') {
        if (field.required) {
          fail(['extra', field.key], `${field.key} wajib diisi`);
        }
        continue;
      }
      if ((field.kind === 'number' || field.kind === 'money') && !/^\d+$/.test(value)) {
        fail(['extra', field.key], `${field.key} harus berupa angka`);
      } else if (field.key === 'link' && !/^https?:\/\/\S+\.\S+/i.test(value)) {
        fail(['extra', field.key], 'Tautan harus diawali http:// atau https://');
      } else if (field.kind === 'select' && field.options && !field.options.includes(value)) {
        fail(['extra', field.key], `${field.key} tidak dikenal`);
      }
    }
  })
  .meta({
    examples: [
      {
        clientRequestId: 'e1f2a3b4-1111-4222-8333-0123456789ab',
        schemaVersion: 1,
        type: 'posting',
        platform: 'Instagram',
        productId: 'p1',
        at: '2026-11-26T10:00:00+07:00',
        description: 'Posting konten edukasi manfaat serum herbal.',
        extra: { link: 'https://instagram.com/p/contoh' },
        evidence: [
          {
            url: 'http://localhost:3000/uploads/online/contoh-1.png',
            kind: 'image',
            name: 'tangkapan-layar.png',
            sizeBytes: 245000,
          },
        ],
      },
    ],
  });

/** Bentuk ringkas aktivitas untuk kartu daftar. */
export const onlineSummarySchema = z.object({
  activity_id: z.string(),
  type: onlineTypeSchema,
  title: z.string(),
  platform: z.string(),
  at: z.string(),
  status: onlineStatusSchema,
  reason: z.string().nullable(),
});

/** Bentuk satu baris info detail (label + nilai). */
export const onlineInfoRowSchema = z.object({ label: z.string(), value: z.string() });

/** Bentuk satu metrik detail (terisi bila BRD metrik diputuskan). */
export const onlineMetricSchema = z.object({
  label: z.string(),
  value: z.string(),
  icon: z.string(),
});

/** Bentuk satu bukti di detail aktivitas. */
export const onlineEvidenceSchema = z.object({
  id: z.string(),
  label: z.string(),
  url: z.string(),
  kind: z.enum(['image', 'video']),
  sizeBytes: z.number().nullable(),
});

/** Bentuk satu peristiwa timeline review. */
export const onlineEventSchema = z.object({
  status: onlineStatusSchema,
  at: z.string(),
  actor: z.string(),
  note: z.string().optional(),
});

/** Bentuk detail aktivitas. */
export const onlineDetailSchema = onlineSummarySchema.extend({
  typeLabel: z.string(),
  product: z.object({ name: z.string(), sku: z.string() }),
  description: z.string(),
  info: z.array(onlineInfoRowSchema),
  metrics: z.array(onlineMetricSchema),
  extra: z.record(z.string(), z.string()),
  evidence: z.array(onlineEvidenceSchema),
  timeline: z.array(onlineEventSchema),
  version: z.number(),
});

/** Bentuk hasil ajukan aktivitas: detail plus flag baru. */
export const onlineCreatedSchema = z.object({
  activity: onlineDetailSchema,
  created: z.boolean(),
});

export type ListOnlineQuery = z.infer<typeof listOnlineQuerySchema>;
export type CreateOnlineInput = z.infer<typeof createOnlineSchema>;
export type OnlineSummaryBody = z.infer<typeof onlineSummarySchema>;
export type OnlineDetailBody = z.infer<typeof onlineDetailSchema>;
