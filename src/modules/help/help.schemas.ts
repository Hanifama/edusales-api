import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Kategori bantuan cerminan aplikasi. */
export const helpCategorySchema = z.enum([
  'account',
  'visit',
  'sale',
  'store',
  'activity',
  'product',
  'general',
]);

/** Query daftar bantuan: cari, kategori, channel. */
export const listHelpQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  category: z.enum([...helpCategorySchema.options, 'all']).default('all'),
  /** Filter channel; kosong berarti semua channel. */
  channel: z.enum(['FL', 'OL', 'HY']).optional(),
});

/** Bentuk satu entri bantuan. */
export const helpEntrySchema = z.object({
  entry_id: z.string(),
  category: helpCategorySchema,
  type: z.enum(['faq', 'guide']),
  question: z.string(),
  answer: z.string().nullable(),
  steps: z.array(z.string()).optional(),
});

export type ListHelpQuery = z.infer<typeof listHelpQuerySchema>;
export type HelpEntryBody = z.infer<typeof helpEntrySchema>;
