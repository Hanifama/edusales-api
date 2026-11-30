import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import { helpEntrySchema, listHelpQuerySchema } from './help.schemas.js';
import { type HelpService } from './help.service.js';

/** Dependensi rute bantuan yang disuntik dari aplikasi. */
export interface HelpRouteDeps {
  helpService: HelpService;
}

/**
 * Membuat plugin rute bantuan: daftar entri publik tanpa login
 * (cerminan halaman bantuan aplikasi yang terbuka).
 */
export function createHelpRoutes(deps: HelpRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();

    routes.get(
      '/',
      {
        schema: {
          tags: ['help'],
          summary: 'Daftar entri bantuan',
          description:
            'Publik tanpa login: FAQ + panduan per channel + pencarian. ' +
            'Dipakai di: HelpCenterScreen (termasuk pra-login).',
          querystring: listHelpQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(helpEntrySchema)),
            400: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const { items, pagination } = await deps.helpService.listHelpEntries(request.query);
        return successEnvelope('Daftar bantuan berhasil dimuat.', items, pagination);
      },
    );
  };
}
