import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** ID kategori produk tetap sesuai aplikasi. */
export const categoryIdSchema = z.enum(['herbal', 'kosmetik', 'suplemen', 'kesehatan']);

/** Urutan daftar produk cerminan aplikasi. */
export const catalogSortSchema = z
  .enum(['recent', 'name', 'price_asc', 'price_desc'])
  .default('recent');

/** Query daftar produk: cari, filter, urut, dan halaman. */
export const listProductsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  category: categoryIdSchema.optional(),
  brand: z.string().trim().max(100).optional(),
  sort: catalogSortSchema,
});

/** Bentuk ringkas produk untuk kartu daftar. */
export const productSummarySchema = z.object({
  product_id: z.string(),
  sku: z.string(),
  name: z.string(),
  tagline: z.string(),
  brand: z.string(),
  categories: z.array(z.string()),
  unit: z.string(),
  price: z.number(),
  rrp: z.number(),
  featured: z.boolean(),
  summary: z.string(),
  imageUrl: z.string().nullable(),
});

/** Bentuk detail produk untuk halaman detail. */
export const productDetailSchema = productSummarySchema.extend({
  description: z.string(),
  benefits: z.array(z.string()),
  specs: z.array(z.object({ label: z.string(), value: z.string() })),
  terms: z.string().nullable(),
  createdAt: z.string(),
});

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
export type ProductSummaryBody = z.infer<typeof productSummarySchema>;
export type ProductDetailBody = z.infer<typeof productDetailSchema>;
