import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  appPlatformSchema,
  appVersionPolicySchema,
  checkVersionQuerySchema,
  checkVersionResultSchema,
  upsertPolicySchema,
} from './app-versions.schemas.js';
import { type AppVersionService } from './app-versions.service.js';

/** Dependensi rute versi aplikasi yang disuntik dari aplikasi. */
export interface AppVersionRouteDeps {
  appVersionService: AppVersionService;
}

/** Membuat plugin rute versi aplikasi (cek publik + kelola admin). */
export function createAppVersionRoutes(deps: AppVersionRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const adminOnly = { onRequest: [app.requireRoles('mis_admin')] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/check',
      {
        schema: {
          tags: ['app-versions'],
          summary: 'Cek dukungan versi terpasang',
          description:
            'Publik tanpa login: didukung / wajib update / tersedia update + ' +
            'pesan dan tautan toko. Dipakai di: SplashScreen saat aplikasi dibuka.',
          querystring: checkVersionQuerySchema,
          response: {
            200: successEnvelopeSchema(checkVersionResultSchema),
            400: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const result = await deps.appVersionService.checkVersion(request.query);
        return successEnvelope('Pemeriksaan versi berhasil.', result);
      },
    );

    routes.get(
      '/',
      {
        ...adminOnly,
        schema: {
          tags: ['app-versions'],
          summary: 'Daftar kebijakan versi semua platform',
          description:
            'Manajemen versi per platform (android/ios). Dipakai di: konsol ' +
            'Admin/MIS web, bukan aplikasi mobile.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(z.array(appVersionPolicySchema)),
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async () => {
        const policies = await deps.appVersionService.listPolicies();
        return successEnvelope('Daftar kebijakan versi berhasil dimuat.', policies);
      },
    );

    routes.get(
      '/:platform',
      {
        ...adminOnly,
        schema: {
          tags: ['app-versions'],
          summary: 'Detail kebijakan versi satu platform',
          description:
            'Manajemen versi per platform (android/ios). Dipakai di: konsol ' +
            'Admin/MIS web, bukan aplikasi mobile.',
          ...bearer,
          params: z.object({ platform: appPlatformSchema }),
          response: {
            200: successEnvelopeSchema(appVersionPolicySchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const policy = await deps.appVersionService.getPolicy(request.params.platform);
        return successEnvelope('Kebijakan versi berhasil dimuat.', policy);
      },
    );

    routes.put(
      '/:platform',
      {
        ...adminOnly,
        schema: {
          tags: ['app-versions'],
          summary: 'Buat atau ubah kebijakan versi',
          description:
            'Menetapkan versi minimum, versi terbaru, paksa update, pesan, ' +
            'dan tautan toko. Minimum tidak boleh lebih baru dari terbaru. ' +
            'Dipakai di: konsol Admin/MIS web, bukan aplikasi mobile.',
          ...bearer,
          params: z.object({ platform: appPlatformSchema }),
          body: upsertPolicySchema,
          response: {
            200: successEnvelopeSchema(appVersionPolicySchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const policy = await deps.appVersionService.upsertPolicy(
          request.params.platform,
          request.body,
        );
        return successEnvelope('Kebijakan versi tersimpan.', policy);
      },
    );
  };
}
