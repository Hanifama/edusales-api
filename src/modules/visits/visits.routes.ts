import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  createVisitSchema,
  listVisitsQuerySchema,
  visitCreatedSchema,
  visitDetailSchema,
  visitSummarySchema,
} from './visits.schemas.js';
import { type VisitService } from './visits.service.js';

/** Dependensi rute kunjungan yang disuntik dari aplikasi. */
export interface VisitRouteDeps {
  visitService: VisitService;
}

/**
 * Membuat plugin rute kunjungan (daftar, tambah, detail). Daftar dan
 * detail tercakup ke kunjungan milik sendiri kecuali untuk staf.
 */
export function createVisitRoutes(deps: VisitRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/',
      {
        ...auth,
        schema: {
          tags: ['visits'],
          summary: 'Riwayat kunjungan dalam cakupan',
          description:
            'Daftar kunjungan + filter status/periode/toko. Dipakai di: ' +
            'VisitHistoryScreen.',
          ...bearer,
          querystring: listVisitsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(visitSummarySchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, pagination } = await deps.visitService.listVisits(request.query, viewer);
        return successEnvelope('Riwayat kunjungan berhasil dimuat.', items, pagination);
      },
    );

    routes.post(
      '/',
      {
        ...auth,
        schema: {
          tags: ['visits'],
          summary: 'Kirim hasil kunjungan',
          description:
            'Idempotent per clientRequestId; GPS wajib; foto 1-5 URL hasil ' +
            'upload; revisionOf hanya bila induk needs_revision. Dipakai di: ' +
            'VisitFormScreen.',
          ...bearer,
          body: createVisitSchema,
          response: {
            201: successEnvelopeSchema(visitCreatedSchema),
            200: successEnvelopeSchema(visitCreatedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const result = await deps.visitService.createVisit(request.user.sub, viewer, request.body);
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Kunjungan berhasil dikirim.', result));
      },
    );

    routes.get(
      '/:id',
      {
        ...auth,
        schema: {
          tags: ['visits'],
          summary: 'Detail satu kunjungan',
          description:
            'Hasil, foto bukti, alasan revisi, dan riwayat versi. Dipakai ' +
            'di: VisitDetailScreen.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          response: {
            200: successEnvelopeSchema(visitDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const visit = await deps.visitService.getVisitDetail(request.params.id, viewer);
        return successEnvelope('Detail kunjungan berhasil dimuat.', visit);
      },
    );
  };
}
