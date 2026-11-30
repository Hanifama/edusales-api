import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { successEnvelope, successEnvelopeSchema } from '../../shared/envelope.js';

const healthResponseSchema = z.object({
  status: z.string(),
  timestamp: z.string(),
  version: z.string(),
});

/** Rute GET /health untuk cek status dan versi API. */
export const healthRoutes: FastifyPluginAsync = async (app) => {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.get(
    '/',
    {
      schema: {
        tags: ['health'],
        summary: 'Cek status API',
        description:
          'Health check untuk monitoring/ops. Dipakai di: infrastruktur, ' +
          'bukan aplikasi mobile.',
        response: { 200: successEnvelopeSchema(healthResponseSchema) },
      },
    },
    async () =>
      successEnvelope('API berjalan dengan baik.', {
        status: 'ok',
        timestamp: new Date().toISOString(),
        version: '0.1.0',
      }),
  );
};
