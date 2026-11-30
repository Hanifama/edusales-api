import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Jenis materi cerminan aplikasi. */
export const materialKindSchema = z.enum(['brochure', 'photo', 'video', 'social']);

/** Format berkas materi cerminan aplikasi. */
export const materialFormatSchema = z.enum(['JPG', 'PNG', 'PDF', 'MP4', 'PSD']);

/** Kategori produk materi cerminan aplikasi. */
export const materialCategorySchema = z.enum(['herbal', 'kosmetik', 'suplemen', 'kesehatan']);

/** Urutan daftar materi cerminan aplikasi. */
export const materialSortSchema = z.enum(['recent', 'name', 'size_asc', 'size_desc']).default('recent');

/** Query daftar materi: cari, filter, urut, halaman. */
export const listMaterialsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  kind: z.enum([...materialKindSchema.options, 'all']).default('all'),
  category: z.enum([...materialCategorySchema.options, 'all']).default('all'),
  format: z.enum([...materialFormatSchema.options, 'all']).default('all'),
  hideExpired: z.coerce.boolean().default(false),
  sort: materialSortSchema,
});

/** Bentuk satu materi promosi. */
export const materialSchema = z.object({
  material_id: z.string(),
  title: z.string(),
  kind: materialKindSchema,
  category: materialCategorySchema,
  format: materialFormatSchema,
  spec: z.string(),
  sizeBytes: z.number(),
  durationLabel: z.string().optional(),
  publishedAt: z.string(),
  expiresAt: z.string().nullable(),
  canDownload: z.boolean(),
  canShare: z.boolean(),
  fileUrl: z.string(),
  isExpired: z.boolean(),
  isNew: z.boolean(),
});

/** Bentuk tautan unduh materi yang lolos aturan. */
export const materialDownloadSchema = z.object({
  fileUrl: z.string(),
  filename: z.string(),
});

export type ListMaterialsQuery = z.infer<typeof listMaterialsQuerySchema>;
export type MaterialBody = z.infer<typeof materialSchema>;
