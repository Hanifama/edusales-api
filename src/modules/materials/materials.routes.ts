import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  listMaterialsQuerySchema,
  materialDownloadSchema,
  materialSchema,
} from './materials.schemas.js';
import { type MaterialService } from './materials.service.js';

/** Dependensi rute materi yang disuntik dari aplikasi. */
export interface MaterialRouteDeps {
  materialService: MaterialService;
}

/** Membuat plugin rute materi promosi (daftar + filter). */
export function createMaterialRoutes(deps: MaterialRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/',
      {
        ...auth,
        schema: {
          tags: ['materials'],
          summary: 'Daftar materi promosi',
          description:
            'Brosur/foto/video/sosmed + filter + izin unduh/bagi + penanda ' +
            'kedaluwarsa/baru. Dipakai di: SalesMaterialScreen.',
          ...bearer,
          querystring: listMaterialsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(materialSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const { items, pagination } = await deps.materialService.listMaterials(request.query);
        return successEnvelope('Daftar materi berhasil dimuat.', items, pagination);
      },
    );

    routes.get(
      '/:id/download',
      {
        ...auth,
        schema: {
          tags: ['materials'],
          summary: 'Tautan unduh satu materi',
          description:
            'Menegakkan canDownload dan kedaluwarsa sebelum memberi tautan. ' +
            'Dipakai di: SalesMaterialScreen (tombol unduh).',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          response: {
            200: successEnvelopeSchema(materialDownloadSchema),
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const download = await deps.materialService.resolveDownload(request.params.id);
        return successEnvelope('Tautan unduh berhasil dibuat.', download);
      },
    );
  };
}
