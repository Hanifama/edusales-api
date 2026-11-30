import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  createFollowUpSchema,
  followUpCreatedSchema,
  followUpSchema,
  listFollowUpsQuerySchema,
  updateFollowUpSchema,
} from './follow-ups.schemas.js';
import { type FollowUpService } from './follow-ups.service.js';

/** Dependensi rute follow-up yang disuntik dari aplikasi. */
export interface FollowUpRouteDeps {
  followUpService: FollowUpService;
}

/**
 * Membuat plugin rute follow-up (daftar, buat, detail, ubah). Cakupan
 * milik sendiri kecuali staf, seperti modul lapangan lain.
 */
export function createFollowUpRoutes(deps: FollowUpRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };
    const idParams = z.object({ id: z.string().min(1, 'id wajib diisi') });

    routes.get(
      '/',
      {
        ...auth,
        schema: {
          tags: ['follow-ups'],
          summary: 'Daftar jadwal follow-up',
          description:
            'Jadwal terdekat dulu; status overdue dihitung server. Dipakai ' +
            'di: FollowUpListScreen.',
          ...bearer,
          querystring: listFollowUpsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(followUpSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, pagination } = await deps.followUpService.listFollowUps(request.query, viewer);
        return successEnvelope('Daftar jadwal berhasil dimuat.', items, pagination);
      },
    );

    routes.post(
      '/',
      {
        ...auth,
        schema: {
          tags: ['follow-ups'],
          summary: 'Buat jadwal follow-up',
          description:
            'clientRequestId opsional (dibuatkan server bila absen). Dipakai ' +
            'di: FollowUpFormScreen (mode tambah).',
          ...bearer,
          body: createFollowUpSchema,
          response: {
            201: successEnvelopeSchema(followUpCreatedSchema),
            200: successEnvelopeSchema(followUpCreatedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const result = await deps.followUpService.createFollowUp(
          request.user.sub,
          viewer,
          request.body,
        );
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Jadwal berhasil dibuat.', result));
      },
    );

    routes.get(
      '/:id',
      {
        ...auth,
        schema: {
          tags: ['follow-ups'],
          summary: 'Detail satu jadwal',
          description:
            'Satu jadwal untuk prefill form ubah. Dipakai di: ' +
            'FollowUpFormScreen (mode ubah).',
          ...bearer,
          params: idParams,
          response: {
            200: successEnvelopeSchema(followUpSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const item = await deps.followUpService.getFollowUpDetail(request.params.id, viewer);
        return successEnvelope('Detail jadwal berhasil dimuat.', item);
      },
    );

    routes.patch(
      '/:id',
      {
        ...auth,
        schema: {
          tags: ['follow-ups'],
          summary: 'Ubah jadwal (jadwal ulang/selesai/batal)',
          description:
            'Ubah parsial: waktu, catatan, pengingat, atau status selesai/' +
            'batal. Dipakai di: FollowUpFormScreen.',
          ...bearer,
          params: idParams,
          body: updateFollowUpSchema,
          response: {
            200: successEnvelopeSchema(followUpSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const item = await deps.followUpService.updateFollowUp(
          request.params.id,
          viewer,
          request.body,
        );
        return successEnvelope('Jadwal berhasil diubah.', item);
      },
    );
  };
}
