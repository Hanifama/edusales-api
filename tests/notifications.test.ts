import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InMemoryAccountRepository,
} from '../src/modules/account/account.repository.js';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryNotificationRepository } from '../src/modules/notifications/notifications.repository.js';
import {
  buildNotificationTestContext,
  makeNotification,
  makeSalesProfile,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let notificationRepository: InMemoryNotificationRepository;
let accountRepository: InMemoryAccountRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let salesAToken = '';
let salesBToken = '';
let adminToken = '';
let salesAId = '';
let salesBId = '';

const salesAHeaders = () => ({ authorization: `Bearer ${salesAToken}` });
const salesBHeaders = () => ({ authorization: `Bearer ${salesBToken}` });
const adminHeaders = () => ({ authorization: `Bearer ${adminToken}` });

async function loginAndGetToken(identifier: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier, password: 'password123' },
  });
  const body = res.json() as { data: { token: string } };
  return body.data.token;
}

beforeAll(async () => {
  const ctx = await buildNotificationTestContext();
  app = ctx.app;
  notificationRepository = ctx.notificationRepository;
  accountRepository = ctx.accountRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const salesA = await registerVerifiedUser(app, notifier, {
    name: 'Sales Alfa',
    email: 'alfa@example.com',
    username: 'sales_alfa',
    password: 'password123',
    phone: '0812-9910-0001',
  });
  roleRepository.seedUserRole(salesA.userId, 'sales_fl');
  salesAToken = await loginAndGetToken('alfa@example.com');
  salesAId = salesA.userId;
  accountRepository.seedSalesProfile(makeSalesProfile(salesAId, { channel: 'FL' }));

  const salesB = await registerVerifiedUser(app, notifier, {
    name: 'Sales Beta',
    email: 'beta@example.com',
    username: 'sales_beta',
    password: 'password123',
    phone: '0812-9910-0002',
  });
  roleRepository.seedUserRole(salesB.userId, 'sales_ol');
  salesBToken = await loginAndGetToken('beta@example.com');
  salesBId = salesB.userId;
  accountRepository.seedSalesProfile(makeSalesProfile(salesBId, { channel: 'OL' }));

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin Notif',
    email: 'adminnotif@example.com',
    username: 'admin_notif',
    password: 'password123',
    phone: '0812-9910-0003',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  adminToken = await loginAndGetToken('adminnotif@example.com');

  notificationRepository.seedNotification(
    makeNotification({
      id: 'n-a1',
      salesId: salesAId,
      category: 'review',
      title: 'Kunjungan Telah Disetujui',
      targetRoute: '/fl/visits/v1',
      refId: 'v1',
      channel: 'FL',
      createdAt: new Date('2026-11-25T11:00:00.000Z'),
    }),
  );
  notificationRepository.seedNotification(
    makeNotification({
      id: 'n-b1',
      salesId: salesBId,
      category: 'revision',
      title: 'Perbaikan Bukti',
      channel: 'OL',
      createdAt: new Date('2026-11-25T10:00:00.000Z'),
    }),
  );
  notificationRepository.seedNotification(
    makeNotification({ id: 'n-all-1', createdAt: new Date('2026-11-24T10:00:00.000Z') }),
  );
  notificationRepository.seedNotification(
    makeNotification({
      id: 'n-fl-1',
      category: 'review',
      title: 'Info channel FL',
      channel: 'FL',
      createdAt: new Date('2026-11-23T10:00:00.000Z'),
    }),
  );
});

afterAll(async () => {
  await app.close();
});

describe('GET /api/v1/notifications', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/notifications' });
    expect(res.statusCode).toBe(401);
  });

  it('menampilkan personal plus siaran channel cocok', async () => {
    const resA = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications',
      headers: salesAHeaders(),
    });
    const resB = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications',
      headers: salesBHeaders(),
    });

    expect(resA.statusCode).toBe(200);
    const bodyA = resA.json() as {
      data: { notification_id: string }[];
      pagination: { total_items: number };
    };
    expect(bodyA.pagination.total_items).toBe(3);
    expect(bodyA.data.map((item) => item.notification_id)).toEqual(['n-a1', 'n-all-1', 'n-fl-1']);

    const bodyB = resB.json() as {
      data: { notification_id: string }[];
      pagination: { total_items: number };
    };
    expect(bodyB.pagination.total_items).toBe(2);
    expect(bodyB.data.map((item) => item.notification_id)).toEqual(['n-b1', 'n-all-1']);
  });

  it('menyaring kategori dan channel', async () => {
    const byCategory = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications?category=review',
      headers: salesAHeaders(),
    });
    const byChannel = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications?channel=ALL',
      headers: salesAHeaders(),
    });

    const categoryBody = byCategory.json() as { data: { notification_id: string }[] };
    const channelBody = byChannel.json() as { data: { notification_id: string }[] };
    expect(categoryBody.data.map((item) => item.notification_id).sort()).toEqual(['n-a1', 'n-fl-1']);
    expect(channelBody.data.map((item) => item.notification_id)).toEqual(['n-all-1']);
  });
});

describe('GET /api/v1/notifications/unread-count', () => {
  it('menghitung yang belum dibaca', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/unread-count',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { unread: number } };
    expect(body.data.unread).toBe(3);
  });
});

describe('PATCH /api/v1/notifications/:id/read', () => {
  it('menandai personal dan siaran sebagai dibaca', async () => {
    const personal = await app.inject({
      method: 'PATCH',
      url: '/api/v1/notifications/n-a1/read',
      headers: salesAHeaders(),
    });
    const broadcast = await app.inject({
      method: 'PATCH',
      url: '/api/v1/notifications/n-all-1/read',
      headers: salesAHeaders(),
    });

    expect(personal.statusCode).toBe(200);
    expect(broadcast.statusCode).toBe(200);

    const count = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/unread-count',
      headers: salesAHeaders(),
    });
    const countBody = count.json() as { data: { unread: number } };
    expect(countBody.data.unread).toBe(1);

    // Status baca siaran per user: B tetap melihatnya belum dibaca.
    const other = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/unread-count',
      headers: salesBHeaders(),
    });
    const otherBody = other.json() as { data: { unread: number } };
    expect(otherBody.data.unread).toBe(2);
  });

  it('404 untuk notifikasi tak terlihat', async () => {
    const others = await app.inject({
      method: 'PATCH',
      url: '/api/v1/notifications/n-b1/read',
      headers: salesAHeaders(),
    });
    const wrongChannel = await app.inject({
      method: 'PATCH',
      url: '/api/v1/notifications/n-fl-1/read',
      headers: salesBHeaders(),
    });
    const missing = await app.inject({
      method: 'PATCH',
      url: '/api/v1/notifications/n-tidak-ada/read',
      headers: salesAHeaders(),
    });

    expect(others.statusCode).toBe(404);
    expect(wrongChannel.statusCode).toBe(404);
    expect(missing.statusCode).toBe(404);
  });
});

describe('POST /api/v1/notifications/read-all', () => {
  it('menandai semua terlihat sebagai dibaca', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/read-all',
      headers: salesBHeaders(),
    });

    expect(res.statusCode).toBe(200);

    const count = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/unread-count',
      headers: salesBHeaders(),
    });
    const countBody = count.json() as { data: { unread: number } };
    expect(countBody.data.unread).toBe(0);
  });
});

describe('POST /api/v1/notifications/devices', () => {
  const tokenA = 'ExponentPushToken[aaaa-test-token-0001]';
  const tokenB = 'ExponentPushToken[bbbb-test-token-0002]';

  it('menolak tanpa token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/devices',
      payload: { pushToken: tokenA, platform: 'android' },
    });

    expect(res.statusCode).toBe(401);
  });

  it('mendaftarkan token baru lalu idempotent saat daftar ulang', async () => {
    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: tokenA, platform: 'android' },
    });

    expect(first.statusCode).toBe(201);
    const firstBody = first.json() as {
      data: { device: { pushToken: string; platform: string }; created: boolean };
    };
    expect(firstBody.data.device.pushToken).toBe(tokenA);
    expect(firstBody.data.device.platform).toBe('android');
    expect(firstBody.data.created).toBe(true);

    const repeat = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: tokenA, platform: 'android' },
    });

    expect(repeat.statusCode).toBe(200);
    const repeatBody = repeat.json() as { data: { created: boolean } };
    expect(repeatBody.data.created).toBe(false);
  });

  it('token pindah pemilik saat didaftarkan user lain', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: tokenB, platform: 'android' },
    });
    const moved = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/devices',
      headers: salesBHeaders(),
      payload: { pushToken: tokenB, platform: 'ios' },
    });

    expect(moved.statusCode).toBe(200);
    const body = moved.json() as {
      data: { device: { platform: string }; created: boolean };
    };
    expect(body.data.device.platform).toBe('ios');
    expect(body.data.created).toBe(false);

    // Token sudah milik B: A tidak bisa melepasnya.
    const stale = await app.inject({
      method: 'DELETE',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: tokenB },
    });
    const staleBody = stale.json() as { data: { removed: boolean } };
    expect(staleBody.data.removed).toBe(false);
  });

  it('menolak token kosong dan platform tak dikenal', async () => {
    const empty = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: '', platform: 'android' },
    });
    const badPlatform = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: tokenA, platform: 'symbian' },
    });

    expect(empty.statusCode).toBe(400);
    expect(badPlatform.statusCode).toBe(400);
  });
});

describe('DELETE /api/v1/notifications/devices', () => {
  const tokenC = 'ExponentPushToken[cccc-test-token-0003]';

  it('melepas token milik sendiri dan idempotent', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: tokenC, platform: 'android' },
    });

    const first = await app.inject({
      method: 'DELETE',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: tokenC },
    });
    const repeat = await app.inject({
      method: 'DELETE',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: tokenC },
    });

    expect(first.statusCode).toBe(200);
    const firstBody = first.json() as { data: { removed: boolean } };
    expect(firstBody.data.removed).toBe(true);
    const repeatBody = repeat.json() as { data: { removed: boolean } };
    expect(repeatBody.data.removed).toBe(false);
  });

  it('menolak tanpa token', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/v1/notifications/devices',
      payload: { pushToken: tokenC },
    });

    expect(res.statusCode).toBe(401);
  });

  it('menerima token lewat query dan menolak bila keduanya absen', async () => {
    const tokenQ = 'ExponentPushToken[qqqq-test-token-0004]';
    await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
      payload: { pushToken: tokenQ, platform: 'android' },
    });

    const viaQuery = await app.inject({
      method: 'DELETE',
      url: `/api/v1/notifications/devices?pushToken=${encodeURIComponent(tokenQ)}`,
      headers: salesAHeaders(),
    });
    const missing = await app.inject({
      method: 'DELETE',
      url: '/api/v1/notifications/devices',
      headers: salesAHeaders(),
    });

    expect(viaQuery.statusCode).toBe(200);
    const viaQueryBody = viaQuery.json() as { data: { removed: boolean } };
    expect(viaQueryBody.data.removed).toBe(true);
    expect(missing.statusCode).toBe(400);
  });
});

describe('POST /api/v1/notifications', () => {
  it('admin bisa siaran dan personal; sales ditolak', async () => {
    const broadcast = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications',
      headers: adminHeaders(),
      payload: {
        title: 'Siaran baru',
        message: 'Isi siaran baru.',
        category: 'announcement',
        channel: 'ALL',
      },
    });
    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications',
      headers: salesAHeaders(),
      payload: {
        title: 'Siaran liar',
        message: 'Tidak boleh.',
        category: 'announcement',
        channel: 'ALL',
      },
    });

    expect(broadcast.statusCode).toBe(201);
    const body = broadcast.json() as { data: { channel: string; isRead: boolean } };
    expect(body.data.channel).toBe('ALL');
    expect(body.data.isRead).toBe(false);
    expect(forbidden.statusCode).toBe(403);
  });

  it('menolak body yang tidak valid', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications',
      headers: adminHeaders(),
      payload: { title: '', message: '', category: 'announcement' },
    });

    expect(res.statusCode).toBe(400);
  });
});
