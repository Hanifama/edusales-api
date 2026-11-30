import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import { regionSchema } from './regions.schemas.js';
import { type RegionService } from './regions.service.js';

/** Dependensi rute wilayah yang disuntik dari aplikasi. */
export interface RegionRouteDeps {
  regionService: RegionService;
}

/** Membuat plugin rute master wilayah publik (untuk onboarding). */
export function createRegionRoutes(deps: RegionRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();

    routes.get(
      '/',
      {
        schema: {
          tags: ['regions'],
          summary: 'Daftar master wilayah',
          description:
            'Publik tanpa login: 11 wilayah slug + label untuk dropdown. ' +
            'Dipakai di: ChannelScreen.',
          response: {
            200: successEnvelopeSchema(z.array(regionSchema)),
            400: errorEnvelopeSchema,
          },
        },
      },
      async () => {
        const regions = await deps.regionService.listRegions();
        return successEnvelope('Daftar wilayah berhasil dimuat.', regions);
      },
    );
  };
}
