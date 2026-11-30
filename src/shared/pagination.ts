import { z } from 'zod';
import type { Pagination } from './envelope.js';

/** Query pagination standar: halaman mulai 1, maksimal 100 baris. */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  per_page: z.coerce.number().int().min(1).max(100).default(20),
});

/** Bentuk query pagination yang sudah divalidasi. */
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

/**
 * Menghitung metadata pagination plus offset SQL dari total baris.
 * Halaman yang diminta di luar jangkauan dijepit ke halaman terakhir.
 */
export function paginate(
  totalItems: number,
  page: number,
  perPage: number,
): { pagination: Pagination; offset: number } {
  const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
  const currentPage = Math.min(page, totalPages);
  return {
    pagination: {
      current_page: currentPage,
      per_page: perPage,
      total_items: totalItems,
      total_pages: totalPages,
      has_next_page: currentPage < totalPages,
      has_previous_page: currentPage > 1,
    },
    offset: (currentPage - 1) * perPage,
  };
}
