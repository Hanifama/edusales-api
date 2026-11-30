import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryFollowUpRepository } from '../src/modules/follow-ups/follow-ups.repository.js';
import type { InMemoryStoreRepository } from '../src/modules/stores/stores.repository.js';
import {
  buildFollowUpTestContext,
  makeFollowUp,
  makeStore,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let followUpRepository: InMemoryFollowUpRepository;
let storeRepository: InMemoryStoreRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let salesAToken = '';
let salesBToken = '';
let adminToken = '';
let salesBId = '';
let createdId = '';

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
  const ctx = await buildFollowUpTestContext();
  app = ctx.app;
  followUpRepository = ctx.followUpRepository;
  storeRepository = ctx.storeRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const salesA = await registerVerifiedUser(app, notifier, {
    name: 'Sales Alfa',
    email: 'alfa@example.com',
    username: 'sales_alfa',
    password: 'password123',
    phone: '0812-9700-0001',
  });
  roleRepository.seedUserRole(salesA.userId, 'sales_fl');
  salesAToken = await loginAndGetToken('alfa@example.com');

  const salesB = await registerVerifiedUser(app, notifier, {
    name: 'Sales Beta',
    email: 'beta@example.com',
    username: 'sales_beta',
    password: 'password123',
    phone: '0812-9700-0002',
  });
  roleRepository.seedUserRole(salesB.userId, 'sales_fl');
  salesBToken = await loginAndGetToken('beta@example.com');
  salesBId = salesB.userId;

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin FU',
    email: 'adminfu@example.com',
    username: 'admin_fu',
    password: 'password123',
    phone: '0812-9700-0003',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  adminToken = await loginAndGetToken('adminfu@example.com');

  storeRepository.seedStore(
    makeStore(salesA.userId, { id: 'store-a', clientRequestId: 'req-store-a', name: 'Toko Alfa' }),
  );
  storeRepository.seedStore(
    makeStore(salesB.userId, {
      id: 'store-b',
      clientRequestId: 'req-store-b',
      name: 'Toko Beta',
      region: 'Bogor',
      phone: '081299988877',
    }),
  );
  followUpRepository.storeNames.set('store-a', { name: 'Toko Alfa', region: 'Jakarta Selatan' });
  followUpRepository.storeNames.set('store-b', { name: 'Toko Beta', region: 'Bogor' });

  const now = Date.now();
  const hour = 60 * 60 * 1000;
  followUpRepository.seedFollowUp(
    makeFollowUp(salesA.userId, 'store-a', {
      id: 'fu-a1',
      clientRequestId: 'req-fu-a1',
      scheduledAt: new Date(now + 2 * hour),
      note: 'Bawa sampel katalog produk baru.',
    }),
  );
  followUpRepository.seedFollowUp(
    makeFollowUp(salesA.userId, 'store-a', {
      id: 'fu-a2',
      clientRequestId: 'req-fu-a2',
      scheduledAt: new Date(now - 4 * hour),
      note: 'Konfirmasi ulang penawaran paket.',
    }),
  );
  followUpRepository.seedFollowUp(
    makeFollowUp(salesA.userId, 'store-a', {
      id: 'fu-a3',
      clientRequestId: 'req-fu-a3',
      scheduledAt: new Date(now - 48 * hour),
      status: 'completed',
      completedAt: new Date(now - 46 * hour),
      note: 'Sudah bertemu PIC.',
    }),
  );
  followUpRepository.seedFollowUp(
    makeFollowUp(salesB.userId, 'store-b', {
      id: 'fu-b1',
      clientRequestId: 'req-fu-b1',
      scheduledAt: new Date(now + 2 * hour),
      note: 'Kunjungan perdana.',
    }),
  );
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/v1/follow-ups', () => {
  it('membuat jadwal baru', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/follow-ups',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-fu-baru-1',
        storeId: 'store-a',
        scheduledAt: new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString(),
        remindBeforeMinutes: 60,
        note: 'Penagihan komitmen order bulanan.',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { followUp: { follow_up_id: string; storeName: string; status: string }; created: boolean };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.followUp.storeName).toBe('Toko Alfa');
    expect(body.data.followUp.status).toBe('scheduled');
    createdId = body.data.followUp.follow_up_id;
  });

  it('berhasil tanpa clientRequestId ala aplikasi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/follow-ups',
      headers: salesAHeaders(),
      payload: {
        storeId: 'store-a',
        scheduledAt: new Date(Date.now() + 50 * 60 * 60 * 1000).toISOString(),
        remindBeforeMinutes: 15,
        note: 'Tanpa idempotency key.',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { created: boolean } };
    expect(body.data.created).toBe(true);
  });

  it('menolak body yang tidak valid', async () => {
    const badDate = await app.inject({
      method: 'POST',
      url: '/api/v1/follow-ups',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-fu-gagal-1',
        storeId: 'store-a',
        scheduledAt: 'bukan-tanggal',
        note: '',
      },
    });
    const badRemind = await app.inject({
      method: 'POST',
      url: '/api/v1/follow-ups',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-fu-gagal-2',
        storeId: 'store-a',
        scheduledAt: new Date().toISOString(),
        remindBeforeMinutes: 30,
        note: '',
      },
    });

    expect(badDate.statusCode).toBe(400);
    expect(badRemind.statusCode).toBe(400);
  });

  it('404 untuk toko asing dan milik sales lain', async () => {
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/follow-ups',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-fu-gagal-3',
        storeId: 'store-tidak-ada',
        scheduledAt: new Date().toISOString(),
        note: '',
      },
    });
    const others = await app.inject({
      method: 'POST',
      url: '/api/v1/follow-ups',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-fu-gagal-4',
        storeId: 'store-b',
        scheduledAt: new Date().toISOString(),
        note: '',
      },
    });

    expect(missing.statusCode).toBe(404);
    expect(others.statusCode).toBe(404);
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/follow-ups',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-fu-baru-1',
        storeId: 'store-a',
        scheduledAt: new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString(),
        note: 'Penagihan komitmen order bulanan.',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { followUp: { follow_up_id: string }; created: boolean } };
    expect(body.data.created).toBe(false);
    expect(body.data.followUp.follow_up_id).toBe(createdId);
  });

  it('409 bila clientRequestId dipakai user lain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/follow-ups',
      headers: salesBHeaders(),
      payload: {
        clientRequestId: 'req-fu-baru-1',
        storeId: 'store-b',
        scheduledAt: new Date().toISOString(),
        note: '',
      },
    });

    expect(res.statusCode).toBe(409);
  });
});

describe('GET /api/v1/follow-ups', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/follow-ups' });
    expect(res.statusCode).toBe(401);
  });

  it('menyelesaikan overdue dan mengurut terdekat dulu', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/follow-ups',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { follow_up_id: string; status: string }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(5);
    const byId = Object.fromEntries(body.data.map((item) => [item.follow_up_id, item.status]));
    expect(byId).toMatchObject({
      'fu-a1': 'scheduled',
      'fu-a2': 'overdue',
      'fu-a3': 'completed',
      [createdId]: 'scheduled',
    });
    expect(body.data[0]?.follow_up_id).toBe('fu-a3');
  });

  it('menyaring status dan pencarian', async () => {
    const overdue = await app.inject({
      method: 'GET',
      url: '/api/v1/follow-ups?status=overdue',
      headers: salesAHeaders(),
    });
    const completed = await app.inject({
      method: 'GET',
      url: '/api/v1/follow-ups?status=completed',
      headers: salesAHeaders(),
    });
    const query = await app.inject({
      method: 'GET',
      url: '/api/v1/follow-ups?q=sampel',
      headers: salesAHeaders(),
    });

    const overdueBody = overdue.json() as { data: { follow_up_id: string }[] };
    const completedBody = completed.json() as { data: { follow_up_id: string }[] };
    const queryBody = query.json() as { data: { follow_up_id: string }[] };
    expect(overdueBody.data.map((item) => item.follow_up_id)).toEqual(['fu-a2']);
    expect(completedBody.data.map((item) => item.follow_up_id)).toEqual(['fu-a3']);
    expect(queryBody.data.map((item) => item.follow_up_id)).toEqual(['fu-a1']);
  });

  it('sales hanya melihat miliknya; staf melihat semua', async () => {
    const sales = await app.inject({
      method: 'GET',
      url: '/api/v1/follow-ups',
      headers: salesBHeaders(),
    });
    const admin = await app.inject({
      method: 'GET',
      url: '/api/v1/follow-ups',
      headers: adminHeaders(),
    });

    const salesBody = sales.json() as { pagination: { total_items: number } };
    const adminBody = admin.json() as { pagination: { total_items: number } };
    expect(salesBody.pagination.total_items).toBe(1);
    expect(adminBody.pagination.total_items).toBe(6);
  });

  it('filter salesId hanya untuk staf', async () => {
    const staff = await app.inject({
      method: 'GET',
      url: `/api/v1/follow-ups?salesId=${salesBId}`,
      headers: adminHeaders(),
    });
    const forbidden = await app.inject({
      method: 'GET',
      url: `/api/v1/follow-ups?salesId=${salesBId}`,
      headers: salesAHeaders(),
    });

    expect(staff.statusCode).toBe(200);
    const staffBody = staff.json() as { data: { follow_up_id: string }[] };
    expect(staffBody.data.map((item) => item.follow_up_id)).toEqual(['fu-b1']);
    expect(forbidden.statusCode).toBe(403);
  });
});

describe('GET /api/v1/follow-ups/:id', () => {
  it('mengembalikan detail milik sendiri', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/follow-ups/fu-a1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { storeName: string; status: string } };
    expect(body.data.storeName).toBe('Toko Alfa');
    expect(body.data.status).toBe('scheduled');
  });

  it('404 untuk jadwal milik sales lain, kecuali staf', async () => {
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/follow-ups/fu-b1',
      headers: salesAHeaders(),
    });
    const staff = await app.inject({
      method: 'GET',
      url: '/api/v1/follow-ups/fu-b1',
      headers: adminHeaders(),
    });

    expect(forbidden.statusCode).toBe(404);
    expect(staff.statusCode).toBe(200);
  });
});

describe('PATCH /api/v1/follow-ups/:id', () => {
  it('menjadwalkan ulang jadwal milik sendiri', async () => {
    const at = new Date(Date.now() + 50 * 60 * 60 * 1000).toISOString();
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/follow-ups/fu-a2',
      headers: salesAHeaders(),
      payload: { scheduledAt: at, note: 'Dijadwalkan ulang.', remindBeforeMinutes: 60 },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { scheduledAt: string; note: string; remindBeforeMinutes: number; status: string };
    };
    expect(body.data.scheduledAt).toBe(at);
    expect(body.data.note).toBe('Dijadwalkan ulang.');
    expect(body.data.remindBeforeMinutes).toBe(60);
    expect(body.data.status).toBe('scheduled');
  });

  it('menyelesaikan dan membuka ulang jadwal', async () => {
    const done = await app.inject({
      method: 'PATCH',
      url: '/api/v1/follow-ups/fu-a1',
      headers: salesAHeaders(),
      payload: { status: 'completed' },
    });
    expect(done.statusCode).toBe(200);
    const doneBody = done.json() as { data: { status: string; completedAt: string | null } };
    expect(doneBody.data.status).toBe('completed');
    expect(doneBody.data.completedAt).not.toBeNull();

    const reopen = await app.inject({
      method: 'PATCH',
      url: '/api/v1/follow-ups/fu-a1',
      headers: salesAHeaders(),
      payload: { status: 'scheduled' },
    });
    const reopenBody = reopen.json() as { data: { status: string; completedAt: string | null } };
    expect(reopenBody.data.status).toBe('scheduled');
    expect(reopenBody.data.completedAt).toBeNull();
  });

  it('404 untuk jadwal milik sales lain dan toko di luar cakupan', async () => {
    const others = await app.inject({
      method: 'PATCH',
      url: '/api/v1/follow-ups/fu-b1',
      headers: salesAHeaders(),
      payload: { note: 'Ubah.' },
    });
    const othersStore = await app.inject({
      method: 'PATCH',
      url: '/api/v1/follow-ups/fu-a1',
      headers: salesAHeaders(),
      payload: { storeId: 'store-b' },
    });

    expect(others.statusCode).toBe(404);
    expect(othersStore.statusCode).toBe(404);
  });

  it('menolak body kosong', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/follow-ups/fu-a1',
      headers: salesAHeaders(),
      payload: {},
    });

    expect(res.statusCode).toBe(400);
  });
});
