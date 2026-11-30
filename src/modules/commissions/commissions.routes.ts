import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  commissionItemSchema,
  commissionSummaryQuerySchema,
  commissionSummarySchema,
  createDisputeSchema,
  disputeCreatedSchema,
  disputeSchema,
  listCommissionItemsQuerySchema,
  listDisputesQuerySchema,
  listPayoutsQuerySchema,
  payoutDetailQuerySchema,
  payoutDetailSchema,
  payoutSchema,
} from './commissions.schemas.js';
import { type CommissionService } from './commissions.service.js';

/** Dependensi rute komisi yang disuntik dari aplikasi. */
export interface CommissionRouteDeps {
  commissionService: CommissionService;
}

/**
 * Membuat plugin rute komisi (ringkasan, rincian, payout, sengketa).
 * Cakupan milik sendiri kecuali staf.
 */
export function createCommissionRoutes(deps: CommissionRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/summary',
      {
        ...auth,
        schema: {
          tags: ['commissions'],
          summary: 'Ringkasan kartu komisi satu periode',
          description:
            'Estimasi + disetujui + telah cair per periode (paidTotal bukan ' +
            'kumulatif). OL manual_admin: estimasi 0 = Menunggu Penetapan. ' +
            'Dipakai di: CommissionDashboardScreen.',
          ...bearer,
          querystring: commissionSummaryQuerySchema,
          response: {
            200: successEnvelopeSchema(commissionSummarySchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const summary = await deps.commissionService.getSummary(
          viewer,
          request.query.period,
          request.query.salesId,
        );
        return successEnvelope('Ringkasan komisi berhasil dimuat.', summary);
      },
    );

    routes.get(
      '/items',
      {
        ...auth,
        schema: {
          tags: ['commissions'],
          summary: 'Rincian komisi',
          description:
            'Daftar transaksi penyusun komisi per periode + status. Dipakai ' +
            'di: CommissionDashboardScreen.',
          ...bearer,
          querystring: listCommissionItemsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(commissionItemSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, pagination } = await deps.commissionService.listItems(request.query, viewer);
        return successEnvelope('Rincian komisi berhasil dimuat.', items, pagination);
      },
    );

    routes.get(
      '/payouts',
      {
        ...auth,
        schema: {
          tags: ['commissions'],
          summary: 'Riwayat pencairan batch',
          description:
            'Batch payout finance (bruto-pajak-admin-netto) per periode. ' +
            'Dipakai di: CommissionDashboardScreen.',
          ...bearer,
          querystring: listPayoutsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(payoutSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, pagination } = await deps.commissionService.listPayouts(request.query, viewer);
        return successEnvelope('Riwayat pencairan berhasil dimuat.', items, pagination);
      },
    );

    routes.get(
      '/payouts/:id',
      {
        ...auth,
        schema: {
          tags: ['commissions'],
          summary: 'Detail satu pencairan',
          description:
            'Rincian batch + item transaksi + rekening tujuan tersamar. ' +
            'Dipakai di: PayoutDetailScreen.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          querystring: payoutDetailQuerySchema,
          response: {
            200: successEnvelopeSchema(payoutDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const payout = await deps.commissionService.getPayoutDetail(
          request.params.id,
          viewer,
          request.query,
        );
        return successEnvelope('Detail pencairan berhasil dimuat.', payout);
      },
    );

    routes.get(
      '/disputes',
      {
        ...auth,
        schema: {
          tags: ['commissions'],
          summary: 'Daftar sengketa komisi',
          description:
            'Sengketa milik sales + status penanganan admin. Dipakai di: ' +
            'CommissionDashboardScreen.',
          ...bearer,
          querystring: listDisputesQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(disputeSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, pagination } = await deps.commissionService.listDisputes(request.query, viewer);
        return successEnvelope('Daftar sengketa berhasil dimuat.', items, pagination);
      },
    );

    routes.post(
      '/disputes',
      {
        ...auth,
        schema: {
          tags: ['commissions'],
          summary: 'Ajukan sengketa komisi',
          description:
            'Idempotent per clientRequestId; nomor tiket DSP- berurutan. ' +
            'Dipakai di: CommissionDisputeScreen.',
          ...bearer,
          body: createDisputeSchema,
          response: {
            201: successEnvelopeSchema(disputeCreatedSchema),
            200: successEnvelopeSchema(disputeCreatedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.commissionService.createDispute(request.user.sub, request.body);
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Sengketa berhasil diajukan.', result));
      },
    );
  };
}
