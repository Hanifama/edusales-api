import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryStoreRepository } from '../src/modules/stores/stores.repository.js';
import type { InMemoryVisitRepository } from '../src/modules/visits/visits.repository.js';
import {
  buildVisitTestContext,
  makeStore,
  makeVisit,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let visitRepository: InMemoryVisitRepository;
let storeRepository: InMemoryStoreRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let salesAToken = '';
let salesBToken = '';
let adminToken = '';
let salesAId = '';
let salesBId = '';
let createdVisitId = '';

const salesAHeaders = () => ({ authorization: `Bearer ${salesAToken}` });
const salesBHeaders = () => ({ authorization: `Bearer ${salesBToken}` });
const adminHeaders = () => ({ authorization: `Bearer ${adminToken}` });

const PHOTO_1 = 'http://localhost:3001/uploads/visits/u1.png';
const PHOTO_2 = 'http://localhost:3001/uploads/visits/u2.png';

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
  const ctx = await buildVisitTestContext();
  app = ctx.app;
  visitRepository = ctx.visitRepository;
  storeRepository = ctx.storeRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const salesA = await registerVerifiedUser(app, notifier, {
    name: 'Sales Alfa',
    email: 'alfa@example.com',
    username: 'sales_alfa',
    password: 'password123',
    phone: '0812-9400-0001',
  });
  roleRepository.seedUserRole(salesA.userId, 'sales_fl');
  salesAToken = await loginAndGetToken('alfa@example.com');
  salesAId = salesA.userId;

  const salesB = await registerVerifiedUser(app, notifier, {
    name: 'Sales Beta',
    email: 'beta@example.com',
    username: 'sales_beta',
    password: 'password123',
    phone: '0812-9400-0002',
  });
  roleRepository.seedUserRole(salesB.userId, 'sales_fl');
  salesBToken = await loginAndGetToken('beta@example.com');
  salesBId = salesB.userId;

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin Visit',
    email: 'adminvisit@example.com',
    username: 'admin_visit',
    password: 'password123',
    phone: '0812-9400-0003',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  adminToken = await loginAndGetToken('adminvisit@example.com');

  storeRepository.seedStore(
    makeStore(salesAId, { id: 'store-a', clientRequestId: 'req-store-a', name: 'Toko Alfa' }),
  );
  storeRepository.seedStore(
    makeStore(salesBId, {
      id: 'store-b',
      clientRequestId: 'req-store-b',
      name: 'Toko Beta',
      region: 'Bogor',
      phone: '081299988877',
    }),
  );
  visitRepository.storeNames.set('store-a', { name: 'Toko Alfa', region: 'Jakarta Selatan' });
  visitRepository.storeNames.set('store-b', { name: 'Toko Beta', region: 'Bogor' });

  const now = Date.now();
  visitRepository.seedVisit(
    makeVisit(salesAId, 'store-a', {
      id: 'v-a1',
      clientRequestId: 'req-v-a1',
      at: new Date(now - 3 * 60 * 60 * 1000),
      status: 'submitted',
    }),
    [PHOTO_1, PHOTO_2],
  );
  visitRepository.seedVisit(
    makeVisit(salesAId, 'store-a', {
      id: 'v-a2',
      clientRequestId: 'req-v-a2',
      at: new Date(now - 10 * 24 * 60 * 60 * 1000),
      result: 'visited',
      status: 'approved',
    }),
    [PHOTO_1],
  );
  visitRepository.seedVisit(
    makeVisit(salesBId, 'store-b', {
      id: 'v-b1',
      clientRequestId: 'req-v-b1',
      at: new Date(now - 5 * 60 * 60 * 1000),
      result: 'follow_up',
      status: 'submitted',
    }),
    [PHOTO_1],
  );
  visitRepository.seedVisit(
    makeVisit(salesAId, 'store-a', {
      id: 'v-a9',
      clientRequestId: 'req-v-a9',
      at: new Date(now - 40 * 24 * 60 * 60 * 1000),
      result: 'visited',
      status: 'needs_revision',
    }),
    [PHOTO_1],
  );
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/v1/visits', () => {
  it('mengirim kunjungan baru dan menaikkan counter toko', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-baru-1',
        storeId: 'store-a',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'interested',
        note: 'Tertarik paket baru.',
        photos: [PHOTO_1, PHOTO_2],
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: {
        visit: {
          visit_id: string;
          storeName: string;
          status: string;
          version: number;
          photoCount: number;
          photos: string[];
          history: unknown[];
        };
        created: boolean;
      };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.visit.storeName).toBe('Toko Alfa');
    expect(body.data.visit.status).toBe('submitted');
    expect(body.data.visit.version).toBe(1);
    expect(body.data.visit.photoCount).toBe(2);
    expect(body.data.visit.photos).toEqual([PHOTO_1, PHOTO_2]);
    expect(body.data.visit.history).toEqual([]);
    createdVisitId = body.data.visit.visit_id;

    const store = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/store-a',
      headers: salesAHeaders(),
    });
    const storeBody = store.json() as { data: { visitCount: number; lastVisit: string | null } };
    expect(storeBody.data.visitCount).toBe(1);
    expect(storeBody.data.lastVisit).not.toBeNull();
  });

  it('menolak body yang tidak valid', async () => {
    const future = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-gagal-1',
        storeId: 'store-a',
        at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'visited',
        note: '',
        photos: [PHOTO_1],
      },
    });
    const noPhotos = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-gagal-2',
        storeId: 'store-a',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'visited',
        note: '',
        photos: [],
      },
    });
    const badPhotoUrl = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-gagal-3',
        storeId: 'store-a',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'visited',
        note: '',
        photos: ['bukan-url'],
      },
    });

    expect(future.statusCode).toBe(400);
    expect(noPhotos.statusCode).toBe(400);
    expect(badPhotoUrl.statusCode).toBe(400);
  });

  it('404 untuk toko asing dan toko milik sales lain', async () => {
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-gagal-4',
        storeId: 'store-tidak-ada',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'visited',
        note: '',
        photos: [PHOTO_1],
      },
    });
    const others = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-gagal-5',
        storeId: 'store-b',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'visited',
        note: '',
        photos: [PHOTO_1],
      },
    });

    expect(missing.statusCode).toBe(404);
    expect(others.statusCode).toBe(404);
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-baru-1',
        storeId: 'store-a',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'interested',
        note: 'Tertarik paket baru.',
        photos: [PHOTO_1, PHOTO_2],
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { visit: { visit_id: string }; created: boolean } };
    expect(body.data.created).toBe(false);
    expect(body.data.visit.visit_id).toBe(createdVisitId);
  });

  it('409 bila clientRequestId dipakai user lain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesBHeaders(),
      payload: {
        clientRequestId: 'req-visit-baru-1',
        storeId: 'store-b',
        at: new Date().toISOString(),
        location: { latitude: -6.59, longitude: 106.79, accuracy: 10 },
        result: 'visited',
        note: '',
        photos: [PHOTO_1],
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('revisionOf membuat versi baru dengan riwayat', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-revisi-1',
        storeId: 'store-a',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 9 },
        result: 'interested',
        note: 'Foto sudah diambil ulang.',
        photos: [PHOTO_1],
        revisionOf: 'v-a9',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { visit: { version: number; history: { version: number; status: string }[] } };
    };
    expect(body.data.visit.version).toBe(2);
    expect(body.data.visit.history).toHaveLength(1);
    expect(body.data.visit.history[0]).toMatchObject({ version: 1, status: 'needs_revision' });
  });

  it('revisionOf ditolak 409 bila parent bukan needs_revision', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-revisi-2',
        storeId: 'store-a',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 9 },
        result: 'visited',
        note: 'Revisi tidak sah.',
        photos: [PHOTO_1],
        revisionOf: 'v-a1',
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('404 untuk revisionOf asing dan milik sales lain', async () => {
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-gagal-6',
        storeId: 'store-a',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'visited',
        note: '',
        photos: [PHOTO_1],
        revisionOf: 'v-tidak-ada',
      },
    });
    const others = await app.inject({
      method: 'POST',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-visit-gagal-7',
        storeId: 'store-a',
        at: new Date().toISOString(),
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 8 },
        result: 'visited',
        note: '',
        photos: [PHOTO_1],
        revisionOf: 'v-b1',
      },
    });

    expect(missing.statusCode).toBe(404);
    expect(others.statusCode).toBe(404);
  });
});

describe('GET /api/v1/visits', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/visits' });
    expect(res.statusCode).toBe(401);
  });

  it('sales hanya melihat kunjungan miliknya sendiri', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/visits',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { visit_id: string }[];
      pagination: { total_items: number };
    };
    const ids = body.data.map((item) => item.visit_id);
    expect(ids).toContain('v-a1');
    expect(ids).not.toContain('v-b1');
    expect(body.pagination.total_items).toBe(5);
  });

  it('staf melihat semua kunjungan', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/visits',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { pagination: { total_items: number } };
    expect(body.pagination.total_items).toBe(6);
  });

  it('menyaring status, periode, dan toko', async () => {
    const byStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/visits?status=submitted',
      headers: salesAHeaders(),
    });
    const byPeriod = await app.inject({
      method: 'GET',
      url: '/api/v1/visits?period=7d',
      headers: salesAHeaders(),
    });
    const byStore = await app.inject({
      method: 'GET',
      url: '/api/v1/visits?storeId=store-a',
      headers: adminHeaders(),
    });

    const statusBody = byStatus.json() as { pagination: { total_items: number } };
    const periodBody = byPeriod.json() as {
      data: { visit_id: string }[];
      pagination: { total_items: number };
    };
    const storeBody = byStore.json() as { pagination: { total_items: number } };
    expect(statusBody.pagination.total_items).toBe(3);
    expect(periodBody.pagination.total_items).toBe(3);
    expect(periodBody.data.map((item) => item.visit_id)).not.toContain('v-a2');
    expect(storeBody.pagination.total_items).toBe(5);
  });

  it('filter salesId hanya untuk staf', async () => {
    const staff = await app.inject({
      method: 'GET',
      url: `/api/v1/visits?salesId=${salesBId}`,
      headers: adminHeaders(),
    });
    const forbidden = await app.inject({
      method: 'GET',
      url: `/api/v1/visits?salesId=${salesBId}`,
      headers: salesAHeaders(),
    });

    expect(staff.statusCode).toBe(200);
    const staffBody = staff.json() as {
      data: { visit_id: string }[];
      pagination: { total_items: number };
    };
    expect(staffBody.pagination.total_items).toBe(1);
    expect(staffBody.data.map((item) => item.visit_id)).toEqual(['v-b1']);
    expect(forbidden.statusCode).toBe(403);
  });

  it('mengurutkan terbaru dulu dan membagi halaman', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/visits?per_page=2&page=1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { visit_id: string; storeName: string; photoCount: number }[];
      pagination: { total_items: number; has_next_page: boolean };
    };
    expect(body.data).toHaveLength(2);
    expect(body.data[0]?.storeName).toBe('Toko Alfa');
    expect(body.pagination.total_items).toBe(5);
    expect(body.pagination.has_next_page).toBe(true);
  });
});

describe('GET /api/v1/visits/:id', () => {
  it('mengembalikan detail milik sendiri dengan foto', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/visits/v-a1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        visit_id: string;
        storeName: string;
        region: string;
        photos: string[];
        history: unknown[];
        revisionReason: string | null;
      };
    };
    expect(body.data.visit_id).toBe('v-a1');
    expect(body.data.storeName).toBe('Toko Alfa');
    expect(body.data.region).toBe('Jakarta Selatan');
    expect(body.data.photos).toEqual([PHOTO_1, PHOTO_2]);
    expect(body.data.history).toEqual([]);
    expect(body.data.revisionReason).toBeNull();
  });

  it('404 untuk kunjungan milik sales lain, kecuali staf', async () => {
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/visits/v-b1',
      headers: salesAHeaders(),
    });
    const staff = await app.inject({
      method: 'GET',
      url: '/api/v1/visits/v-b1',
      headers: adminHeaders(),
    });

    expect(forbidden.statusCode).toBe(404);
    expect(staff.statusCode).toBe(200);
  });
});
