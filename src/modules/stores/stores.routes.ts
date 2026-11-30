import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  createEditRequestSchema,
  createStoreSchema,
  editRequestCreatedSchema,
  listActivitiesQuerySchema,
  listStoresQuerySchema,
  storeActivitySchema,
  storeCreatedSchema,
  storeDetailSchema,
  storeDuplicatesQuerySchema,
  storeSummarySchema,
  updateStoreSchema,
} from './stores.schemas.js';
import { type StoreService } from './stores.service.js';

/** Dependensi rute toko yang disuntik dari aplikasi. */
export interface StoreRouteDeps {
  storeService: StoreService;
}

/**
 * Membuat plugin rute toko (daftar, wilayah, duplikat, tambah,
 * detail, ubah). Daftar dan pencarian tercakup ke toko milik
 * sendiri kecuali untuk staf.
 */
export function createStoreRoutes(deps: StoreRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/',
      {
        ...auth,
        schema: {
          tags: ['stores'],
          summary: 'Daftar toko dalam cakupan',
          description:
            'Toko milik sales (staf: semua) + cari/filter wilayah/status. ' +
            'Dipakai di: StoresListScreen.',
          ...bearer,
          querystring: listStoresQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(storeSummarySchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, pagination } = await deps.storeService.listStores(request.query, viewer);
        return successEnvelope('Daftar toko berhasil dimuat.', items, pagination);
      },
    );

    routes.get(
      '/regions',
      {
        ...auth,
        schema: {
          tags: ['stores'],
          summary: 'Daftar wilayah unik',
          description:
            'Opsi filter wilayah dari toko dalam cakupan. Dipakai di: ' +
            'StoresListScreen.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(z.array(z.string())),
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const regions = await deps.storeService.listRegions(viewer);
        return successEnvelope('Daftar wilayah berhasil dimuat.', regions);
      },
    );

    routes.get(
      '/duplicates',
      {
        ...auth,
        schema: {
          tags: ['stores'],
          summary: 'Cek kandidat duplikat toko',
          description:
            'Peringatan saja, tidak memblokir; cerminan aturan aplikasi. ' +
            'Dipakai di: StoreFormScreen (cek saat isi nama/nomor).',
          ...bearer,
          querystring: storeDuplicatesQuerySchema,
          response: {
            200: successEnvelopeSchema(
              z.array(
                z.object({
                  store: storeSummarySchema,
                  reason: z.enum(['phone', 'name']),
                }),
              ),
            ),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const matches = await deps.storeService.findDuplicates(viewer, request.query);
        return successEnvelope('Pengecekan duplikat selesai.', matches);
      },
    );

    routes.post(
      '/',
      {
        ...auth,
        schema: {
          tags: ['stores'],
          summary: 'Tambah toko baru',
          description:
            'Idempotent per clientRequestId; mengembalikan kandidat duplikat ' +
            'sebagai peringatan. Dipakai di: StoreFormScreen (mode tambah).',
          ...bearer,
          body: createStoreSchema,
          response: {
            201: successEnvelopeSchema(storeCreatedSchema),
            200: successEnvelopeSchema(storeCreatedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.storeService.createStore(request.user.sub, request.body);
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Toko berhasil disimpan.', result));
      },
    );

    routes.get(
      '/:id',
      {
        ...auth,
        schema: {
          tags: ['stores'],
          summary: 'Detail satu toko',
          description:
            'Profil toko, relasi sales, pengajuan pending, dan 5 aktivitas ' +
            'terbaru. Dipakai di: StoreDetailScreen.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          response: {
            200: successEnvelopeSchema(storeDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const store = await deps.storeService.getStoreDetail(request.params.id, viewer);
        return successEnvelope('Detail toko berhasil dimuat.', store);
      },
    );

    routes.get(
      '/:id/activities',
      {
        ...auth,
        schema: {
          tags: ['stores'],
          summary: 'Riwayat aktivitas toko',
          description:
            'Gabungan kunjungan + penjualan, terbaru dulu; filter kind/group/' +
            'periode/q. Dipakai di: StoreDetailScreen, ActivityHistoryScreen.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          querystring: listActivitiesQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(storeActivitySchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const { items, pagination } = await deps.storeService.listStoreActivities(
          request.params.id,
          viewer,
          request.query,
        );
        return successEnvelope('Riwayat aktivitas berhasil dimuat.', items, pagination);
      },
    );

    routes.post(
      '/:id/edit-request',
      {
        ...auth,
        schema: {
          tags: ['stores'],
          summary: 'Ajukan perubahan data toko',
          description:
            'Idempotent per clientRequestId; satu pending per toko; berlaku ' +
            'setelah direview. Dipakai di: StoreFormScreen (mode ubah).',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          body: createEditRequestSchema,
          response: {
            201: successEnvelopeSchema(editRequestCreatedSchema),
            200: successEnvelopeSchema(editRequestCreatedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const result = await deps.storeService.createEditRequest(
          request.user.sub,
          viewer,
          request.params.id,
          request.body,
        );
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Pengajuan berhasil dikirim.', result));
      },
    );

    routes.put(
      '/:id',
      {
        ...auth,
        schema: {
          tags: ['stores'],
          summary: 'Ubah data toko',
          description:
            'Ubah langsung tanpa review (jalur staf/backoffice). Dipakai ' +
            'di: konsol web/staf; aplikasi mobile memakai edit-request.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          body: updateStoreSchema,
          response: {
            200: successEnvelopeSchema(storeDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const viewer = { userId: request.user.sub, roles: request.user.roles };
        const store = await deps.storeService.updateStore(
          request.params.id,
          viewer,
          request.body,
        );
        return successEnvelope('Toko berhasil diubah.', store);
      },
    );
  };
}
