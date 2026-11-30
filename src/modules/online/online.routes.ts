import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  createOnlineSchema,
  listOnlineQuerySchema,
  onlineCreatedSchema,
  onlineDetailSchema,
  onlineSummarySchema,
} from './online.schemas.js';
import { type OnlineService } from './online.service.js';

/** Dependensi rute aktivitas digital yang disuntik dari aplikasi. */
export interface OnlineRouteDeps {
  onlineService: OnlineService;
}

/**
 * Membuat plugin rute aktivitas digital (daftar, ajukan, detail).
 * Cakupan milik sendiri kecuali staf, seperti modul lapangan lain.
 */
export function createOnlineRoutes(deps: OnlineRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/',
      {
        ...auth,
        schema: {
          tags: ['online'],
          summary: 'Riwayat aktivitas digital',
          description:
            'Posting/live/ads/chat/marketplace + filter jenis/status/periode/' +
            'cari. Dipakai di: OnlineActivitiesScreen.',
          ...bearer,
          querystring: listOnlineQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(onlineSummarySchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, pagination } = await deps.onlineService.listActivities(request.query, viewer);
        return successEnvelope('Riwayat aktivitas berhasil dimuat.', items, pagination);
      },
    );

    routes.post(
      '/',
      {
        ...auth,
        schema: {
          tags: ['online'],
          summary: 'Ajukan aktivitas digital',
          description:
            'Idempotent per clientRequestId; bukti 1-5 berkas total 50 MB; ' +
            'revisionOf hanya bila induk needs_revision; judul dibuat server. ' +
            'Dipakai di: OnlineActivityFormScreen.',
          ...bearer,
          body: createOnlineSchema,
          response: {
            201: successEnvelopeSchema(onlineCreatedSchema),
            200: successEnvelopeSchema(onlineCreatedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const result = await deps.onlineService.createActivity(request.user.sub, viewer, request.body);
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Aktivitas berhasil diajukan.', result));
      },
    );

    routes.get(
      '/:id',
      {
        ...auth,
        schema: {
          tags: ['online'],
          summary: 'Detail satu aktivitas',
          description:
            'Info + isian khusus, metrik Performa dari isian sales, bukti, ' +
            'dan timeline. Dipakai di: OnlineActivityDetailScreen.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          response: {
            200: successEnvelopeSchema(onlineDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const activity = await deps.onlineService.getActivityDetail(request.params.id, viewer);
        return successEnvelope('Detail aktivitas berhasil dimuat.', activity);
      },
    );
  };
}
