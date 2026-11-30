import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  createTicketSchema,
  listTicketsQuerySchema,
  ticketCreatedSchema,
  ticketDetailSchema,
  ticketMessageSchema,
  ticketReplySchema,
  ticketSummarySchema,
} from './tickets.schemas.js';
import { type TicketService } from './tickets.service.js';

/** Dependensi rute tiket yang disuntik dari aplikasi. */
export interface TicketRouteDeps {
  ticketService: TicketService;
}

/**
 * Membuat plugin rute tiket (daftar, buat, detail, balas). Cakupan
 * milik sendiri kecuali staf; pencarian menerima id atau nomor tiket.
 */
export function createTicketRoutes(deps: TicketRouteDeps): FastifyPluginAsync {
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
          tags: ['tickets'],
          summary: 'Daftar tiket bantuan',
          description:
            'Tiket milik sales + hitungan balasan + filter status/cari. ' +
            'Dipakai di: TicketListScreen.',
          ...bearer,
          querystring: listTicketsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(ticketSummarySchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, pagination } = await deps.ticketService.listTickets(request.query, viewer);
        return successEnvelope('Daftar tiket berhasil dimuat.', items, pagination);
      },
    );

    routes.post(
      '/',
      {
        ...auth,
        schema: {
          tags: ['tickets'],
          summary: 'Buat tiket bantuan',
          description:
            'Idempotent per clientRequestId; nomor TKT- berurutan; lampiran ' +
            'satu foto via upload. Dipakai di: TicketCreateScreen.',
          ...bearer,
          body: createTicketSchema,
          response: {
            201: successEnvelopeSchema(ticketCreatedSchema),
            200: successEnvelopeSchema(ticketCreatedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.ticketService.createTicket(request.user.sub, request.body);
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Tiket berhasil dibuat.', result));
      },
    );

    routes.get(
      '/:id',
      {
        ...auth,
        schema: {
          tags: ['tickets'],
          summary: 'Detail tiket + pesan (id atau nomor)',
          description:
            'Naskah tiket + riwayat pesan dua arah. Dipakai di: ' +
            'TicketDetailScreen.',
          ...bearer,
          params: idParams,
          response: {
            200: successEnvelopeSchema(ticketDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const ticket = await deps.ticketService.getTicketDetail(request.params.id, viewer);
        return successEnvelope('Detail tiket berhasil dimuat.', ticket);
      },
    );

    routes.post(
      '/:id/replies',
      {
        ...auth,
        schema: {
          tags: ['tickets'],
          summary: 'Balas tiket (sales/support ikut role)',
          description:
            'Balasan sales membuka ulang tiket resolved; tiket closed ' +
            'menolak balasan. Dipakai di: TicketDetailScreen.',
          ...bearer,
          params: idParams,
          body: ticketReplySchema,
          response: {
            201: successEnvelopeSchema(ticketMessageSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const message = await deps.ticketService.replyToTicket(
          request.user.sub,
          viewer,
          request.params.id,
          request.body,
        );
        return reply.code(201).send(successEnvelope('Balasan berhasil dikirim.', message));
      },
    );
  };
}
