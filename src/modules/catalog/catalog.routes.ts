import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  listProductsQuerySchema,
  productDetailSchema,
  productSummarySchema,
} from './catalog.schemas.js';
import { type CatalogService } from './catalog.service.js';

/** Dependensi rute katalog yang disuntik dari aplikasi. */
export interface CatalogRouteDeps {
  catalogService: CatalogService;
}

/**
 * Membuat plugin rute katalog (daftar, brand, detail).
 * Semua rute perlu login karena memuat harga Partner internal.
 */
export function createCatalogRoutes(deps: CatalogRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/products',
      {
        ...auth,
        schema: {
          tags: ['catalog'],
          summary: 'Daftar produk aktif',
          description:
            'Kartu produk (nama, harga Partner/konsumen, ringkasan) + cari/' +
            'filter kategori/brand/urut. Dipakai di: CatalogScreen.',
          ...bearer,
          querystring: listProductsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(productSummarySchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const { items, pagination } = await deps.catalogService.listProducts(request.query);
        return successEnvelope('Daftar produk berhasil dimuat.', items, pagination);
      },
    );

    routes.get(
      '/products/brands',
      {
        ...auth,
        schema: {
          tags: ['catalog'],
          summary: 'Daftar brand unik',
          description:
            'Opsi filter brand untuk dropdown katalog. Dipakai di: CatalogScreen.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(z.array(z.string())),
            401: errorEnvelopeSchema,
          },
        },
      },
      async () => {
        const brands = await deps.catalogService.listBrands();
        return successEnvelope('Daftar brand berhasil dimuat.', brands);
      },
    );

    routes.get(
      '/products/:id',
      {
        ...auth,
        schema: {
          tags: ['catalog'],
          summary: 'Detail satu produk',
          description:
            'Deskripsi, manfaat, spesifikasi, dan ketentuan penjualan. ' +
            'Dipakai di: ProductDetailScreen.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          response: {
            200: successEnvelopeSchema(productDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const product = await deps.catalogService.getProductDetail(request.params.id);
        return successEnvelope('Detail produk berhasil dimuat.', product);
      },
    );
  };
}
