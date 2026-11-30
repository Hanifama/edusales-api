import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelope,
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  createNotificationSchema,
  deviceRegisteredSchema,
  deviceRemovedSchema,
  listNotificationsQuerySchema,
  notificationSchema,
  registerDeviceSchema,
  unregisterDeviceSchema,
  unreadCountSchema,
} from './notifications.schemas.js';
import { type NotificationService } from './notifications.service.js';

/** Dependensi rute notifikasi yang disuntik dari aplikasi. */
export interface NotificationRouteDeps {
  notificationService: NotificationService;
}

/** Membuat plugin rute notifikasi (kotak masuk, baca, siaran admin). */
export function createNotificationRoutes(deps: NotificationRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/',
      {
        ...auth,
        schema: {
          tags: ['notifications'],
          summary: 'Kotak masuk notifikasi',
          description:
            'Personal + siaran channel cocok/ALL, terbaru dulu; filter ' +
            'kategori/channel. Dipakai di: NotificationCenterScreen.',
          ...bearer,
          querystring: listNotificationsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(notificationSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const { items, pagination } = await deps.notificationService.listNotifications(
          request.user.sub,
          request.query,
        );
        return successEnvelope('Notifikasi berhasil dimuat.', items, pagination);
      },
    );

    routes.get(
      '/unread-count',
      {
        ...auth,
        schema: {
          tags: ['notifications'],
          summary: 'Hitungan belum dibaca untuk badge',
          description:
            'Angka badge ikon lonceng. Dipakai di: header/tab semua beranda.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(unreadCountSchema),
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const unread = await deps.notificationService.countUnread(request.user.sub);
        return successEnvelope('Hitungan berhasil dimuat.', { unread });
      },
    );

    routes.patch(
      '/:id/read',
      {
        ...auth,
        schema: {
          tags: ['notifications'],
          summary: 'Tandai satu notifikasi dibaca',
          description:
            'Status baca siaran dicatat per user. Dipakai di: ' +
            'NotificationCenterScreen (tap item).',
          ...bearer,
          params: z.object({ id: z.string().min(1, 'id wajib diisi') }),
          response: {
            200: successEnvelopeSchema(z.object({ notification_id: z.string(), isRead: z.boolean() })),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        await deps.notificationService.markRead(request.user.sub, request.params.id);
        return successEnvelope('Notifikasi ditandai dibaca.', {
          notification_id: request.params.id,
          isRead: true,
        });
      },
    );

    routes.post(
      '/read-all',
      {
        ...auth,
        schema: {
          tags: ['notifications'],
          summary: 'Tandai semua notifikasi dibaca',
          description:
            'Menandai seluruh kotak masuk terlihat sekaligus. Dipakai di: ' +
            'NotificationCenterScreen.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(z.object({ read: z.boolean() })),
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        await deps.notificationService.markAllRead(request.user.sub);
        return successEnvelope('Semua notifikasi ditandai dibaca.', { read: true });
      },
    );

    routes.post(
      '/',
      {
        ...auth,
        schema: {
          tags: ['notifications'],
          summary: 'Kirim notifikasi (admin)',
          description:
            'Personal (isi salesId) atau siaran channel (salesId kosong). ' +
            'Dipakai di: konsol Admin/web, bukan aplikasi mobile.',
          ...bearer,
          body: createNotificationSchema,
          response: {
            201: successEnvelopeSchema(notificationSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const created = await deps.notificationService.createNotification(
          request.user.roles,
          request.body,
        );
        return reply.code(201).send(successEnvelope('Notifikasi berhasil dikirim.', created));
      },
    );

    routes.post(
      '/devices',
      {
        ...auth,
        schema: {
          tags: ['notifications'],
          summary: 'Daftarkan token push perangkat',
          description:
            'Menyimpan Expo Push Token dari aplikasi; idempotent dan ' +
            'pindah pemilik bila token didaftarkan user lain. Dipakai di: ' +
            'apiClient saat login (background).',
          ...bearer,
          body: registerDeviceSchema,
          response: {
            201: successEnvelopeSchema(deviceRegisteredSchema),
            200: successEnvelopeSchema(deviceRegisteredSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.notificationService.registerDevice(
          request.user.sub,
          request.body,
        );
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Perangkat berhasil didaftarkan.', result));
      },
    );

    routes.delete(
      '/devices',
      {
        ...auth,
        schema: {
          tags: ['notifications'],
          summary: 'Lepas token push perangkat',
          description:
            'Idempotent: token asing atau tak ada membalas removed=false. ' +
            'Token boleh lewat body atau query ?pushToken=. Dipakai di: ' +
            'alur logout (background).',
          ...bearer,
          querystring: z.object({ pushToken: z.string().trim().min(1).max(500).optional() }),
          body: unregisterDeviceSchema.nullable().optional(),
          response: {
            200: successEnvelopeSchema(deviceRemovedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const pushToken = request.body?.pushToken ?? request.query.pushToken;
        if (!pushToken) {
          return reply
            .code(400)
            .send(errorEnvelope('Sertakan pushToken di body atau query.', 'VALIDATION_ERROR'));
        }
        const removed = await deps.notificationService.unregisterDevice(
          request.user.sub,
          pushToken,
        );
        return successEnvelope('Perangkat berhasil dilepas.', { removed });
      },
    );
  };
}
