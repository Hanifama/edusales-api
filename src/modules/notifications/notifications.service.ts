import type { Pagination } from '../../shared/envelope.js';
import { ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { paginate } from '../../shared/pagination.js';
import type { AccountRepository } from '../account/account.repository.js';
import type { AuditLogService } from '../audit-logs/audit-logs.service.js';
import type {
  CreateNotificationInput,
  DeviceBody,
  ListNotificationsQuery,
  NotificationBody,
  RegisterDeviceInput,
} from './notifications.schemas.js';
import type {
  Device,
  NotificationRepository,
  NotificationRow,
} from './notifications.repository.js';

/** Hasil kotak masuk beserta pagination untuk respons. */
export interface NotificationListResult {
  items: NotificationBody[];
  pagination: Pagination;
}

/** Hasil daftar perangkat: data plus flag baru. */
export interface RegisteredDeviceResult {
  device: DeviceBody;
  created: boolean;
}

/** Mengubah baris kotak masuk menjadi respons. */
export function toNotificationBody(row: NotificationRow): NotificationBody {
  return {
    notification_id: row.id,
    title: row.title,
    message: row.message,
    category: row.category as NotificationBody['category'],
    timestamp: row.createdAt.toISOString(),
    isRead: row.effectiveRead,
    targetRoute: row.targetRoute,
    refId: row.refId,
    channel: row.channel as NotificationBody['channel'],
  };
}

/** Mengubah perangkat database menjadi respons. */
export function toDeviceBody(device: Device): DeviceBody {
  return {
    device_id: device.id,
    pushToken: device.pushToken,
    platform: device.platform as DeviceBody['platform'],
  };
}

/** Logika bisnis notifikasi: kotak masuk, baca, siaran admin, perangkat. */
export class NotificationService {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly accounts: AccountRepository,
    private readonly audit?: AuditLogService,
  ) {}

  /** Mengambil halaman kotak masuk user (personal + siaran cocok). */
  async listNotifications(
    userId: string,
    query: ListNotificationsQuery,
  ): Promise<NotificationListResult> {
    const userChannel = await this.findUserChannel(userId);
    const filters = { category: query.category, channel: query.channel };
    const total = await this.notifications.countNotifications(filters, userId, userChannel);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.notifications.listNotifications({
      ...filters,
      salesId: userId,
      userChannel,
      limit: query.per_page,
      offset,
    });
    return { items: rows.map(toNotificationBody), pagination };
  }

  /** Menghitung yang belum dibaca untuk badge. */
  async countUnread(userId: string): Promise<number> {
    const userChannel = await this.findUserChannel(userId);
    return this.notifications.countUnread(userId, userChannel);
  }

  /** Menandai satu notifikasi sebagai dibaca; tak terlihat dibalas 404. */
  async markRead(userId: string, notificationId: string): Promise<void> {
    const userChannel = await this.findUserChannel(userId);
    const marked = await this.notifications.markNotificationRead(notificationId, userId, userChannel);
    if (!marked) {
      throw new NotFoundError('Notifikasi tidak ditemukan');
    }
  }

  /** Menandai semua notifikasi terlihat sebagai dibaca. */
  async markAllRead(userId: string): Promise<void> {
    const userChannel = await this.findUserChannel(userId);
    await this.notifications.markAllNotificationsRead(userId, userChannel);
  }

  /** Membuat notifikasi personal atau siaran (khusus mis_admin). */
  async createNotification(
    roles: string[],
    input: CreateNotificationInput,
  ): Promise<NotificationBody> {
    if (!roles.includes('mis_admin')) {
      throw new ForbiddenError('Hanya admin yang boleh mengirim notifikasi.');
    }
    const created = await this.notifications.createNotification({
      salesId: input.salesId ?? null,
      category: input.category,
      title: input.title.trim(),
      message: input.message.trim(),
      targetRoute: input.targetRoute?.trim() || null,
      refId: input.refId?.trim() || null,
      channel: input.channel,
    });
    return toNotificationBody({ ...created, effectiveRead: false });
  }

  /** Mendaftarkan token push perangkat milik sendiri (idempotent). */
  async registerDevice(userId: string, input: RegisterDeviceInput): Promise<RegisteredDeviceResult> {
    const { device, created } = await this.notifications.upsertDevice(
      userId,
      input.pushToken.trim(),
      input.platform ?? null,
    );
    await this.audit?.recordAction({
      userId,
      roles: [],
      module: 'notifications',
      action: 'device.register',
      outcome: 'success',
      targetType: 'device',
      targetId: device.id,
      meta: { created, platform: input.platform ?? null },
    });
    return { device: toDeviceBody(device), created };
  }

  /** Melepas token push milik sendiri; false bila bukan miliknya. */
  async unregisterDevice(userId: string, pushToken: string): Promise<boolean> {
    const removed = await this.notifications.deleteDevice(userId, pushToken.trim());
    await this.audit?.recordAction({
      userId,
      roles: [],
      module: 'notifications',
      action: 'device.unregister',
      outcome: 'success',
      targetType: 'user',
      targetId: userId,
      meta: { removed },
    });
    return removed;
  }

  /** Mengambil channel sales dari profilnya (null bila belum punya). */
  private async findUserChannel(userId: string): Promise<string | null> {
    const profile = await this.accounts.findSalesProfileByUserId(userId);
    return profile?.channel ?? null;
  }
}
