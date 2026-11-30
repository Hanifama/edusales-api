import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { errorEnvelopeSchema, successEnvelope, successEnvelopeSchema } from '../../shared/envelope.js';
import {
  homeQuerySchema,
  homeResponseSchema,
  onlineSummaryDataSchema,
  onlineSummaryQuerySchema,
  targetPeriodSchema,
  targetQuerySchema,
} from './dashboard.schemas.js';
import { type DashboardService } from './dashboard.service.js';

/** Dependensi rute dashboard yang disuntik dari aplikasi. */
export interface DashboardRouteDeps {
  dashboardService: DashboardService;
}

/** Membuat plugin rute dashboard (beranda, ringkasan online, target). */
export function createDashboardRoutes(deps: DashboardRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/home',
      {
        ...auth,
        schema: {
          tags: ['dashboard'],
          summary: 'Data beranda sesuai channel',
          description:
            'Metrik + aktivitas terbaru + estimasi komisi. Channel default ' +
            'ikut profil (HY memakai FL). Dipakai di: FlHomeScreen, ' +
            'OlHomeScreen, HyHomeScreen.',
          ...bearer,
          querystring: homeQuerySchema,
          response: {
            200: successEnvelopeSchema(homeResponseSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const home = await deps.dashboardService.getHome(request.user.sub, request.query.channel);
        return successEnvelope('Beranda berhasil dimuat.', home);
      },
    );

    routes.get(
      '/online-summary',
      {
        ...auth,
        schema: {
          tags: ['dashboard'],
          summary: 'Ringkasan performa online periode berjalan',
          description:
            'Total/disetujui/dalam-review/ditolak + sebaran jenis + tren. ' +
            'Draf dikecualikan. Dipakai di: OlHomeScreen.',
          ...bearer,
          querystring: onlineSummaryQuerySchema,
          response: {
            200: successEnvelopeSchema(onlineSummaryDataSchema),
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const summary = await deps.dashboardService.getOnlineSummary(request.user.sub);
        return successEnvelope('Ringkasan online berhasil dimuat.', summary);
      },
    );

    routes.get(
      '/target',
      {
        ...auth,
        schema: {
          tags: ['dashboard'],
          summary: 'Target KPI satu periode',
          description:
            'Target vs realisasi per metrik + breakdown per jenis (OL). ' +
            'Dipakai di: TargetKpiScreen.',
          ...bearer,
          querystring: targetQuerySchema,
          response: {
            200: successEnvelopeSchema(targetPeriodSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const target = await deps.dashboardService.getTarget(
          request.user.sub,
          request.query.channel,
          request.query.period,
        );
        return successEnvelope('Target berhasil dimuat.', target);
      },
    );
  };
}
