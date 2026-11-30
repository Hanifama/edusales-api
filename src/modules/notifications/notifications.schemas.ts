import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Kategori notifikasi cerminan aplikasi. */
export const notificationCategorySchema = z.enum(['review', 'revision', 'announcement']);

/** Cakupan channel notifikasi cerminan aplikasi. */
export const notificationChannelSchema = z.enum(['FL', 'OL', 'HY', 'ALL']);

/** Query kotak masuk: filter kategori dan channel. */
export const listNotificationsQuerySchema = paginationQuerySchema.extend({
  category: z.enum([...notificationCategorySchema.options, 'all']).default('all'),
  channel: z.enum([...notificationChannelSchema.options, 'all']).default('all'),
});

/** Body buat notifikasi (khusus mis_admin). */
export const createNotificationSchema = z
  .object({
    title: z.string().trim().min(1, 'Judul wajib diisi').max(200),
    message: z.string().trim().min(1, 'Pesan wajib diisi').max(2000),
    category: notificationCategorySchema,
    targetRoute: z.string().trim().max(200).optional(),
    refId: z.string().trim().max(100).optional(),
    channel: notificationChannelSchema.default('ALL'),
    /** Id sales tujuan; kosong berarti siaran channel. */
    salesId: z.string().trim().min(1).max(36).optional(),
  })
  .meta({
    examples: [
      {
        title: 'Program Insentif Akhir Tahun 2026',
        message: 'Dapatkan bonus ekstra komisi 15% untuk pencapaian target di atas 120%.',
        category: 'announcement',
        channel: 'ALL',
      },
    ],
  });

/** Bentuk satu notifikasi. */
export const notificationSchema = z.object({
  notification_id: z.string(),
  title: z.string(),
  message: z.string(),
  category: notificationCategorySchema,
  timestamp: z.string(),
  isRead: z.boolean(),
  targetRoute: z.string().nullable(),
  refId: z.string().nullable(),
  channel: notificationChannelSchema,
});

/** Bentuk hitungan belum dibaca untuk badge. */
export const unreadCountSchema = z.object({ unread: z.number() });

/** Platform perangkat cerminan Expo (Platform.OS). */
export const devicePlatformSchema = z.enum(['android', 'ios', 'web']);

/** Body daftarkan token push perangkat (M39, dari helper pushToken aplikasi). */
export const registerDeviceSchema = z
  .object({
    pushToken: z.string().trim().min(10, 'Token push wajib diisi').max(500),
    platform: devicePlatformSchema.optional(),
  })
  .meta({
    examples: [
      {
        pushToken: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
        platform: 'android',
      },
    ],
  });

/** Body lepas token push perangkat (logout). */
export const unregisterDeviceSchema = z.object({
  pushToken: z.string().trim().min(1, 'Token push wajib diisi').max(500),
});

/** Bentuk satu perangkat terdaftar. */
export const deviceSchema = z.object({
  device_id: z.string(),
  pushToken: z.string(),
  platform: devicePlatformSchema.nullable(),
});

/** Bentuk hasil daftar perangkat: data plus flag baru. */
export const deviceRegisteredSchema = z.object({
  device: deviceSchema,
  created: z.boolean(),
});

/** Bentuk hasil lepas perangkat: flag terhapus (idempotent). */
export const deviceRemovedSchema = z.object({ removed: z.boolean() });

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
export type CreateNotificationInput = z.infer<typeof createNotificationSchema>;
export type NotificationBody = z.infer<typeof notificationSchema>;
export type RegisterDeviceInput = z.infer<typeof registerDeviceSchema>;
export type UnregisterDeviceInput = z.infer<typeof unregisterDeviceSchema>;
export type DeviceBody = z.infer<typeof deviceSchema>;
