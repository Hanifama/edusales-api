import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

/** Notifikasi apa adanya dari database. */
export interface Notification {
  id: string;
  salesId: string | null;
  category: string;
  title: string;
  message: string;
  targetRoute: string | null;
  refId: string | null;
  channel: string;
  isRead: boolean;
  createdAt: Date;
}

/** Baris kotak masuk: notifikasi + status baca efektif per user. */
export interface NotificationRow extends Notification {
  effectiveRead: boolean;
}

/** Filter kotak masuk. */
export interface NotificationFilters {
  category?: string;
  channel?: string;
}

/** Input kotak masuk plus identitas dan jendela halaman. */
export interface ListNotificationsInput extends NotificationFilters {
  salesId: string;
  /** Channel user untuk mencocokkan siaran. */
  userChannel: string | null;
  limit: number;
  offset: number;
}

/** Data untuk membuat notifikasi baru. */
export interface CreateNotificationRecord {
  salesId: string | null;
  category: string;
  title: string;
  message: string;
  targetRoute: string | null;
  refId: string | null;
  channel: string;
}

/** Perangkat terdaftar apa adanya dari database. */
export interface Device {
  id: string;
  salesId: string;
  pushToken: string;
  platform: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Hasil simpan perangkat: data plus flag baru. */
export interface UpsertDeviceResult {
  device: Device;
  created: boolean;
}

/** Kontrak penyimpanan notifikasi. */
export interface NotificationRepository {
  /** Menghitung notifikasi terlihat yang cocok dengan filter. */
  countNotifications(filters: NotificationFilters, salesId: string, userChannel: string | null): Promise<number>;
  /** Mengambil halaman kotak masuk, terbaru dulu. */
  listNotifications(input: ListNotificationsInput): Promise<NotificationRow[]>;
  /** Menghitung yang belum dibaca untuk badge. */
  countUnread(salesId: string, userChannel: string | null): Promise<number>;
  /** Menandai satu notifikasi terlihat sebagai dibaca; false bila tak terlihat. */
  markNotificationRead(
    notificationId: string,
    salesId: string,
    userChannel: string | null,
  ): Promise<boolean>;
  /** Menandai semua notifikasi terlihat sebagai dibaca. */
  markAllNotificationsRead(salesId: string, userChannel: string | null): Promise<void>;
  /** Menyimpan notifikasi baru. */
  createNotification(input: CreateNotificationRecord): Promise<Notification>;
  /** Mendaftarkan token push; pindah pemilik bila token sudah terdaftar. */
  upsertDevice(salesId: string, pushToken: string, platform: string | null): Promise<UpsertDeviceResult>;
  /** Melepas token push milik sendiri; false bila bukan miliknya. */
  deleteDevice(salesId: string, pushToken: string): Promise<boolean>;
}

/** Visibilitas: personal milik sendiri atau siaran channel cocok/ALL. */
function isVisible(item: Notification, salesId: string, userChannel: string | null): boolean {
  if (item.salesId) {
    return item.salesId === salesId;
  }
  return item.channel === 'ALL' || (userChannel !== null && item.channel === userChannel);
}

/** Filter kotak masuk untuk satu baris (dipakai implementasi memori). */
function matchesNotificationFilters(row: NotificationRow, filters: NotificationFilters): boolean {
  if (filters.category && filters.category !== 'all' && row.category !== filters.category) {
    return false;
  }
  if (filters.channel && filters.channel !== 'all' && row.channel !== filters.channel) {
    return false;
  }
  return true;
}

/** Penyimpanan notifikasi di memori untuk tests. */
export class InMemoryNotificationRepository implements NotificationRepository {
  private readonly itemsById = new Map<string, Notification>();
  private readonly readsByNotificationId = new Map<string, Set<string>>();
  private readonly devicesByToken = new Map<string, Device>();

  /** Menanam notifikasi untuk kebutuhan tests. */
  seedNotification(item: Notification): void {
    this.itemsById.set(item.id, item);
  }

  /** Mengambil baris terlihat dari Map. */
  private visibleRows(salesId: string, userChannel: string | null): NotificationRow[] {
    const rows: NotificationRow[] = [];
    for (const item of this.itemsById.values()) {
      if (!isVisible(item, salesId, userChannel)) continue;
      const effectiveRead = item.salesId
        ? item.isRead
        : (this.readsByNotificationId.get(item.id)?.has(salesId) ?? false);
      rows.push({ ...item, effectiveRead });
    }
    return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
  }

  /** Menghitung notifikasi terlihat yang cocok dari Map. */
  async countNotifications(
    filters: NotificationFilters,
    salesId: string,
    userChannel: string | null,
  ): Promise<number> {
    return this.visibleRows(salesId, userChannel).filter((row) =>
      matchesNotificationFilters(row, filters),
    ).length;
  }

  /** Mengambil halaman kotak masuk dari Map. */
  async listNotifications(input: ListNotificationsInput): Promise<NotificationRow[]> {
    const filtered = this.visibleRows(input.salesId, input.userChannel).filter((row) =>
      matchesNotificationFilters(row, input),
    );
    return filtered.slice(input.offset, input.offset + input.limit);
  }

  /** Menghitung yang belum dibaca dari Map. */
  async countUnread(salesId: string, userChannel: string | null): Promise<number> {
    return this.visibleRows(salesId, userChannel).filter((row) => !row.effectiveRead).length;
  }

  /** Menandai dibaca di Map; false bila tidak terlihat. */
  async markNotificationRead(
    notificationId: string,
    salesId: string,
    userChannel: string | null,
  ): Promise<boolean> {
    const item = this.itemsById.get(notificationId);
    if (!item) {
      return false;
    }
    if (item.salesId) {
      if (item.salesId !== salesId) {
        return false;
      }
      item.isRead = true;
      return true;
    }
    if (item.channel !== 'ALL' && item.channel !== userChannel) {
      return false;
    }
    let readers = this.readsByNotificationId.get(notificationId);
    if (!readers) {
      readers = new Set();
      this.readsByNotificationId.set(notificationId, readers);
    }
    readers.add(salesId);
    return true;
  }

  /** Menandai semua terlihat sebagai dibaca di Map. */
  async markAllNotificationsRead(salesId: string, userChannel: string | null): Promise<void> {
    for (const row of this.visibleRows(salesId, userChannel)) {
      await this.markNotificationRead(row.id, salesId, userChannel);
    }
  }

  /** Menyimpan notifikasi baru dengan id UUID acak. */
  async createNotification(input: CreateNotificationRecord): Promise<Notification> {
    const item: Notification = {
      id: randomUUID(),
      salesId: input.salesId,
      category: input.category,
      title: input.title,
      message: input.message,
      targetRoute: input.targetRoute,
      refId: input.refId,
      channel: input.channel,
      isRead: false,
      createdAt: new Date(),
    };
    this.itemsById.set(item.id, item);
    return item;
  }

  /** Mendaftarkan token di Map; pindah pemilik bila token sudah ada. */
  async upsertDevice(
    salesId: string,
    pushToken: string,
    platform: string | null,
  ): Promise<UpsertDeviceResult> {
    const existing = this.devicesByToken.get(pushToken);
    if (existing) {
      existing.salesId = salesId;
      existing.platform = platform;
      existing.updatedAt = new Date();
      return { device: existing, created: false };
    }
    const device: Device = {
      id: randomUUID(),
      salesId,
      pushToken,
      platform,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.devicesByToken.set(pushToken, device);
    return { device, created: true };
  }

  /** Melepas token milik sendiri di Map; false bila bukan miliknya. */
  async deleteDevice(salesId: string, pushToken: string): Promise<boolean> {
    const existing = this.devicesByToken.get(pushToken);
    if (!existing || existing.salesId !== salesId) {
      return false;
    }
    this.devicesByToken.delete(pushToken);
    return true;
  }
}

/** Baris mentah tabel notifications dari driver pg. */
interface NotificationDbRow {
  notification_id: string;
  sales_id: string | null;
  category: string;
  title: string;
  message: string;
  target_route: string | null;
  ref_id: string | null;
  channel: string;
  is_read: boolean;
  created_at: Date;
}

/** Memetakan baris database menjadi Notification. */
function toNotification(row: NotificationDbRow): Notification {
  return {
    id: row.notification_id,
    salesId: row.sales_id,
    category: row.category,
    title: row.title,
    message: row.message,
    targetRoute: row.target_route,
    refId: row.ref_id,
    // CHAR(n) Postgres di-padding spasi; trim agar lolos enum zod.
    channel: row.channel.trim(),
    isRead: row.is_read,
    createdAt: row.created_at,
  };
}

/** Kolom standar tabel notifications. */
const SELECT_NOTIFICATION = `SELECT notification_id, sales_id, category, title,
  message, target_route, ref_id, channel, is_read, created_at FROM notifications`;

/** Klausa visibilitas: personal milik sendiri atau siaran cocok. */
const VISIBILITY_WHERE = `(n.sales_id = $SALES
   OR (n.sales_id IS NULL AND (n.channel = 'ALL' OR n.channel = $CHANNEL)))`;

/** Klausa WHERE kotak masuk; urutan parameter mengikuti argumen. */
function notificationFilterWhere(
  filters: NotificationFilters,
  startAt: number,
): { text: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];
  if (filters.category && filters.category !== 'all') {
    values.push(filters.category);
    conditions.push(`n.category = $${startAt + values.length - 1}`);
  }
  if (filters.channel && filters.channel !== 'all') {
    values.push(filters.channel);
    conditions.push(`n.channel = $${startAt + values.length - 1}`);
  }
  return { text: conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '', values };
}

/** Penyimpanan notifikasi di PostgreSQL memakai pool pg. */
export class PgNotificationRepository implements NotificationRepository {
  constructor(private readonly pool: Pool) {}

  /** Menghitung notifikasi terlihat yang cocok di Postgres. */
  async countNotifications(
    filters: NotificationFilters,
    salesId: string,
    userChannel: string | null,
  ): Promise<number> {
    const extra = notificationFilterWhere(filters, 3);
    const visibility = VISIBILITY_WHERE.replace('$SALES', '$1').replace('$CHANNEL', '$2');
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM notifications n WHERE ${visibility} ${extra.text}`,
      [salesId, userChannel, ...extra.values],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman kotak masuk di Postgres dengan status baca efektif. */
  async listNotifications(input: ListNotificationsInput): Promise<NotificationRow[]> {
    const extra = notificationFilterWhere(input, 3);
    const visibility = VISIBILITY_WHERE.replace('$SALES', '$1').replace('$CHANNEL', '$2');
    const values = [input.salesId, input.userChannel, ...extra.values, input.limit, input.offset];
    const limitParam = values.length - 1;
    const offsetParam = values.length;
    const { rows } = await this.pool.query<NotificationDbRow & { effective_read: boolean }>(
      `SELECT n.notification_id, n.sales_id, n.category, n.title, n.message,
         n.target_route, n.ref_id, n.channel, n.is_read, n.created_at,
         CASE WHEN n.sales_id IS NOT NULL THEN n.is_read
              ELSE EXISTS (SELECT 1 FROM notification_reads r
                           WHERE r.notification_id = n.notification_id AND r.sales_id = $1)
         END AS effective_read
       FROM notifications n WHERE ${visibility} ${extra.text}
       ORDER BY n.created_at DESC, n.notification_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map((row) => ({ ...toNotification(row), effectiveRead: row.effective_read }));
  }

  /** Menghitung yang belum dibaca di Postgres. */
  async countUnread(salesId: string, userChannel: string | null): Promise<number> {
    const visibility = VISIBILITY_WHERE.replace('$SALES', '$1').replace('$CHANNEL', '$2');
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM notifications n WHERE ${visibility}
         AND CASE WHEN n.sales_id IS NOT NULL THEN NOT n.is_read
                  ELSE NOT EXISTS (SELECT 1 FROM notification_reads r
                                   WHERE r.notification_id = n.notification_id AND r.sales_id = $1)
             END`,
      [salesId, userChannel],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Menandai dibaca di Postgres; false bila tidak terlihat. */
  async markNotificationRead(
    notificationId: string,
    salesId: string,
    userChannel: string | null,
  ): Promise<boolean> {
    const found = await this.pool.query<{ sales_id: string | null; channel: string }>(
      'SELECT sales_id, channel FROM notifications WHERE notification_id = $1',
      [notificationId],
    );
    const row = found.rows[0];
    if (!row) {
      return false;
    }
    if (row.sales_id) {
      if (row.sales_id !== salesId) {
        return false;
      }
      await this.pool.query('UPDATE notifications SET is_read = true WHERE notification_id = $1', [
        notificationId,
      ]);
      return true;
    }
    if (row.channel !== 'ALL' && row.channel !== userChannel) {
      return false;
    }
    await this.pool.query(
      `INSERT INTO notification_reads (read_id, notification_id, sales_id)
       VALUES ($1, $2, $3) ON CONFLICT (notification_id, sales_id) DO NOTHING`,
      [randomUUID(), notificationId, salesId],
    );
    return true;
  }

  /** Menandai semua terlihat sebagai dibaca di Postgres. */
  async markAllNotificationsRead(salesId: string, userChannel: string | null): Promise<void> {
    await this.pool.query(
      'UPDATE notifications SET is_read = true WHERE sales_id = $1 AND is_read = false',
      [salesId],
    );
    await this.pool.query(
      `INSERT INTO notification_reads (read_id, notification_id, sales_id)
       SELECT gen_random_uuid(), n.notification_id, $1
       FROM notifications n
       WHERE n.sales_id IS NULL AND (n.channel = 'ALL' OR n.channel = $2)
         AND NOT EXISTS (SELECT 1 FROM notification_reads r
                         WHERE r.notification_id = n.notification_id AND r.sales_id = $1)
       ON CONFLICT (notification_id, sales_id) DO NOTHING`,
      [salesId, userChannel],
    );
  }

  /** Menyimpan notifikasi baru ke Postgres. */
  async createNotification(input: CreateNotificationRecord): Promise<Notification> {
    const { rows } = await this.pool.query<NotificationDbRow>(
      `INSERT INTO notifications (notification_id, sales_id, category, title,
         message, target_route, ref_id, channel, is_read)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
       RETURNING notification_id, sales_id, category, title, message,
         target_route, ref_id, channel, is_read, created_at`,
      [
        randomUUID(),
        input.salesId,
        input.category,
        input.title,
        input.message,
        input.targetRoute,
        input.refId,
        input.channel,
      ],
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan notifikasi');
    }
    return toNotification(row);
  }

  /** Mendaftarkan token ke Postgres; pindah pemilik bila token sudah ada. */
  async upsertDevice(
    salesId: string,
    pushToken: string,
    platform: string | null,
  ): Promise<UpsertDeviceResult> {
    const { rows } = await this.pool.query<DeviceDbRow & { created: boolean }>(
      `INSERT INTO devices (device_id, sales_id, push_token, platform)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (push_token) DO UPDATE
         SET sales_id = EXCLUDED.sales_id,
             platform = EXCLUDED.platform,
             updated_at = now()
       RETURNING device_id, sales_id, push_token, platform, created_at, updated_at,
         (xmax = 0) AS created`,
      [randomUUID(), salesId, pushToken, platform],
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan perangkat');
    }
    return { device: toDevice(row), created: row.created };
  }

  /** Melepas token milik sendiri di Postgres; false bila bukan miliknya. */
  async deleteDevice(salesId: string, pushToken: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      'DELETE FROM devices WHERE push_token = $1 AND sales_id = $2',
      [pushToken, salesId],
    );
    return (rowCount ?? 0) > 0;
  }
}

/** Baris mentah tabel devices dari driver pg. */
interface DeviceDbRow {
  device_id: string;
  sales_id: string;
  push_token: string;
  platform: string | null;
  created_at: Date;
  updated_at: Date;
}

/** Memetakan baris database menjadi Device. */
function toDevice(row: DeviceDbRow): Device {
  return {
    id: row.device_id,
    salesId: row.sales_id,
    pushToken: row.push_token,
    platform: row.platform,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
