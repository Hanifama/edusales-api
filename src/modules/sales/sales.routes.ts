import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  cancellationRequestSchema,
  correctionRequestSchema,
  createSaleSchema,
  listSalesQuerySchema,
  saleCreatedSchema,
  saleDetailSchema,
  saleListSchema,
  saleRequestSchema,
} from './sales.schemas.js';
import { type SaleService } from './sales.service.js';

/** Dependensi rute penjualan yang disuntik dari aplikasi. */
export interface SaleRouteDeps {
  saleService: SaleService;
}

/**
 * Membuat plugin rute penjualan (daftar, catat, detail, koreksi,
 * batal). Daftar dan detail tercakup ke milik sendiri kecuali staf;
 * koreksi dan batal hanya pemilik.
 */
export function createSaleRoutes(deps: SaleRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/',
      {
        ...auth,
        schema: {
          tags: ['sales'],
          summary: 'Riwayat penjualan dalam cakupan',
          description:
            'Daftar penjualan + total tervalidasi; filter q/status/periode. ' +
            'Dipakai di: SalesListScreen.',
          ...bearer,
          querystring: listSalesQuerySchema,
          response: {
            200: successEnvelopeSchema(saleListSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, validatedTotal, pagination } = await deps.saleService.listSales(
          request.query,
          viewer,
        );
        return successEnvelope(
          'Riwayat penjualan berhasil dimuat.',
          { items, validatedTotal },
          pagination,
        );
      },
    );

    routes.post(
      '/',
      {
        ...auth,
        schema: {
          tags: ['sales'],
          summary: 'Catat penjualan baru',
          description:
            'Idempotent per clientRequestId; total dihitung server; nota ganda ' +
            'hanya peringatan; revisionOf hanya bila induk needs_revision. ' +
            'Dipakai di: SaleFormScreen.',
          ...bearer,
          body: createSaleSchema,
          response: {
            201: successEnvelopeSchema(saleCreatedSchema),
            200: successEnvelopeSchema(saleCreatedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const result = await deps.saleService.createSale(request.user.sub, viewer, request.body);
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Penjualan berhasil dicatat.', result));
      },
    );

    routes.get(
      '/:id',
      {
        ...auth,
        schema: {
          tags: ['sales'],
          summary: 'Detail satu penjualan',
          description:
            'Item + diskon, bukti, timeline, dan pengajuan pending. Dipakai ' +
            'di: SaleDetailScreen.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          response: {
            200: successEnvelopeSchema(saleDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const sale = await deps.saleService.getSaleDetail(request.params.id, viewer);
        return successEnvelope('Detail penjualan berhasil dimuat.', sale);
      },
    );

    routes.post(
      '/:id/correction',
      {
        ...auth,
        schema: {
          tags: ['sales'],
          summary: 'Ajukan koreksi penjualan tervalidasi',
          description:
            'Koreksi bagian item/harga/referensi/tanggal/pelanggan milik ' +
            'sendiri; berlaku setelah review. Dipakai di: SaleRequestScreen.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          body: correctionRequestSchema,
          response: {
            201: successEnvelopeSchema(saleRequestSchema),
            200: successEnvelopeSchema(saleRequestSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.saleService.createCorrection(
          request.user.sub,
          request.params.id,
          request.body,
        );
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Koreksi berhasil diajukan.', result.request));
      },
    );

    routes.post(
      '/:id/cancellation',
      {
        ...auth,
        schema: {
          tags: ['sales'],
          summary: 'Ajukan pembatalan penjualan tervalidasi',
          description:
            'Pembatalan penjualan tervalidasi milik sendiri + alasan; berlaku ' +
            'setelah review. Dipakai di: SaleRequestScreen.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          body: cancellationRequestSchema,
          response: {
            201: successEnvelopeSchema(saleRequestSchema),
            200: successEnvelopeSchema(saleRequestSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.saleService.createCancellation(
          request.user.sub,
          request.params.id,
          request.body,
        );
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Pembatalan berhasil diajukan.', result.request));
      },
    );
  };
}
