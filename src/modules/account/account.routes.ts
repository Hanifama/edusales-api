import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  emptyDataEnvelopeSchema,
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  changePasswordSchema,
  changeRequestResponseSchema,
  changeRequestSubmittedSchema,
  deletionRequestResponseSchema,
  deletionRequestSubmittedSchema,
  listChangeRequestsQuerySchema,
  listDeletionRequestsQuerySchema,
  notificationPrefsSchema,
  profileResponseSchema,
  reviewChangeRequestSchema,
  submitDeletionRequestSchema,
  submitProfileChangeSchema,
} from './account.schemas.js';
import {
  type AccountService,
  toChangeRequestResponseBody,
  toDeletionRequestResponseBody,
  toProfileWithPendingBody,
} from './account.service.js';

/** Dependensi rute akun yang disuntik dari aplikasi. */
export interface AccountRouteDeps {
  accountService: AccountService;
}

/**
 * Membuat plugin rute akun (profil, ubah data, password, preferensi)
 * dengan service yang disuntik lewat dependensi.
 */
export function createAccountRoutes(deps: AccountRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const hrdOnly = { onRequest: [app.requireRoles('hrd', 'mis_admin')] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/profile',
      {
        ...auth,
        schema: {
          tags: ['account'],
          summary: 'Profil sales beserta pengajuan pending',
          description:
            'Data resmi sales (kode, channel, wilayah, rekening + status ' +
            'verifikasi) plus pengajuan perubahan yang menunggu HRD. Dipakai ' +
            'di: ProfileScreen, ActivationScreen.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(profileResponseSchema),
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const result = await deps.accountService.getProfileWithPending(request.user.sub);
        return successEnvelope('Profil berhasil dimuat.', toProfileWithPendingBody(result));
      },
    );

    routes.patch(
      '/profile',
      {
        ...auth,
        schema: {
          tags: ['account'],
          summary: 'Ajukan perubahan kontak/rekening',
          description:
            'Mencatat pengajuan yang menunggu verifikasi HRD; data resmi tetap ' +
            'dipakai sampai disetujui. Idempotent per clientRequestId. Dipakai ' +
            'di: ProfileEditScreen.',
          ...bearer,
          body: submitProfileChangeSchema,
          response: {
            200: successEnvelopeSchema(changeRequestSubmittedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const changeRequest = await deps.accountService.submitProfileChange(
          request.user.sub,
          request.body,
        );
        return successEnvelope('Pengajuan perubahan terkirim.', {
          request: toChangeRequestResponseBody(changeRequest),
        });
      },
    );

    routes.get(
      '/change-requests',
      {
        ...hrdOnly,
        schema: {
          tags: ['account'],
          summary: 'Antrean pengajuan profil (HRD)',
          description:
            'Daftar pengajuan perubahan profil untuk direview, terlama dulu. ' +
            'Dipakai di: konsol HRD/web, bukan aplikasi mobile.',
          ...bearer,
          querystring: listChangeRequestsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(changeRequestResponseSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const { items, pagination } = await deps.accountService.listChangeRequests(
          request.query,
          request.user.roles,
        );
        return successEnvelope('Antrean pengajuan berhasil dimuat.', items, pagination);
      },
    );

    routes.post(
      '/change-requests/:id/review',
      {
        ...hrdOnly,
        schema: {
          tags: ['account'],
          summary: 'Putuskan pengajuan profil (HRD)',
          description:
            'Approved menerapkan kontak/rekening/alamat dan memverifikasi rekening (M45). ' +
            'Dipakai di: konsol HRD/web, bukan aplikasi mobile.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          body: reviewChangeRequestSchema,
          response: {
            200: successEnvelopeSchema(changeRequestResponseSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const reviewed = await deps.accountService.reviewChangeRequest(
          request.params.id,
          request.user.sub,
          request.user.roles,
          request.body,
        );
        return successEnvelope('Keputusan HRD tersimpan.', toChangeRequestResponseBody(reviewed));
      },
    );

    routes.post(
      '/deletion-requests',
      {
        ...auth,
        schema: {
          tags: ['account'],
          summary: 'Ajukan hapus akun',
          description:
            'Mencatat pengajuan hapus akun (alasan + catatan) yang menunggu ' +
            'keputusan HRD; berlaku setelah disetujui. Idempotent per ' +
            'clientRequestId. Dipakai di: DeleteAccountScreen.',
          ...bearer,
          body: submitDeletionRequestSchema,
          response: {
            201: successEnvelopeSchema(deletionRequestSubmittedSchema),
            200: successEnvelopeSchema(deletionRequestSubmittedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.accountService.submitDeletionRequest(
          request.user.sub,
          request.body,
        );
        return reply
          .code(result.created ? 201 : 200)
          .send(
            successEnvelope('Pengajuan hapus akun terkirim.', {
              request: toDeletionRequestResponseBody(result.request),
            }),
          );
      },
    );

    routes.get(
      '/deletion-requests',
      {
        ...hrdOnly,
        schema: {
          tags: ['account'],
          summary: 'Antrean pengajuan hapus akun (HRD)',
          description:
            'Daftar pengajuan hapus akun untuk direview, terlama dulu. ' +
            'Dipakai di: konsol HRD/web, bukan aplikasi mobile.',
          ...bearer,
          querystring: listDeletionRequestsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(deletionRequestResponseSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const { items, pagination } = await deps.accountService.listDeletionRequests(
          request.query,
          request.user.roles,
        );
        return successEnvelope('Antrean pengajuan berhasil dimuat.', items, pagination);
      },
    );

    routes.post(
      '/deletion-requests/:id/review',
      {
        ...hrdOnly,
        schema: {
          tags: ['account'],
          summary: 'Putuskan pengajuan hapus akun (HRD)',
          description:
            'Approved menandai profil deleted (login/refresh ditolak 403); ' +
            'rejected hanya menutup pengajuan dengan catatan. Dipakai di: ' +
            'konsol HRD/web, bukan aplikasi mobile.',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          body: reviewChangeRequestSchema,
          response: {
            200: successEnvelopeSchema(deletionRequestResponseSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const reviewed = await deps.accountService.reviewDeletionRequest(
          request.params.id,
          request.user.sub,
          request.user.roles,
          request.body,
        );
        return successEnvelope('Keputusan HRD tersimpan.', toDeletionRequestResponseBody(reviewed));
      },
    );

    routes.post(
      '/change-password',
      {
        ...auth,
        schema: {
          tags: ['account'],
          summary: 'Ubah password akun',
          description:
            'Ganti password dengan verifikasi password lama; password baru ' +
            'harus berbeda. Dipakai di: SecurityScreen.',
          ...bearer,
          body: changePasswordSchema,
          response: {
            200: emptyDataEnvelopeSchema,
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        await deps.accountService.changeUserPassword(
          request.user.sub,
          request.body.currentPassword ?? request.body.current ?? '',
          request.body.newPassword ?? request.body.password ?? '',
        );
        return successEnvelope('Password berhasil diubah.', null);
      },
    );

    routes.get(
      '/notification-prefs',
      {
        ...auth,
        schema: {
          tags: ['account'],
          summary: 'Preferensi notifikasi pengguna',
          description:
            'Saklar review/revisi/pengumuman milik user (default semua aktif). ' +
            'Dipakai di: SettingsScreen.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(notificationPrefsSchema),
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const prefs = await deps.accountService.getNotificationPrefs(request.user.sub);
        return successEnvelope('Preferensi notifikasi berhasil dimuat.', prefs);
      },
    );

    routes.put(
      '/notification-prefs',
      {
        ...auth,
        schema: {
          tags: ['account'],
          summary: 'Simpan preferensi notifikasi',
          description:
            'Menimpa seluruh saklar review/revisi/pengumuman sekaligus. ' +
            'Dipakai di: SettingsScreen.',
          ...bearer,
          body: notificationPrefsSchema,
          response: {
            200: successEnvelopeSchema(notificationPrefsSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const prefs = await deps.accountService.updateNotificationPrefs(request.user.sub, request.body);
        return successEnvelope('Preferensi notifikasi tersimpan.', prefs);
      },
    );
  };
}
