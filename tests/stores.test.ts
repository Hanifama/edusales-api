import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type {
  InMemoryStoreActivityRepository,
  InMemoryStoreRepository,
} from '../src/modules/stores/stores.repository.js';
import {
  buildStoreTestContext,
  makeStore,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let storeRepository: InMemoryStoreRepository;
let storeActivityRepository: InMemoryStoreActivityRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let salesAToken = '';
let salesBToken = '';
let adminToken = '';
let salesAId = '';
let salesBId = '';
let createdStoreId = '';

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
  const ctx = await buildStoreTestContext();
  app = ctx.app;
  storeRepository = ctx.storeRepository;
  storeActivityRepository = ctx.storeActivityRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const salesA = await registerVerifiedUser(app, notifier, {
    name: 'Sales Alfa',
    email: 'alfa@example.com',
    username: 'sales_alfa',
    password: 'password123',
    phone: '0812-9200-0001',
  });
  roleRepository.seedUserRole(salesA.userId, 'sales_fl');
  salesAToken = await loginAndGetToken('alfa@example.com');
  salesAId = salesA.userId;

  const salesB = await registerVerifiedUser(app, notifier, {
    name: 'Sales Beta',
    email: 'beta@example.com',
    username: 'sales_beta',
    password: 'password123',
    phone: '0812-9200-0002',
  });
  roleRepository.seedUserRole(salesB.userId, 'sales_fl');
  salesBToken = await loginAndGetToken('beta@example.com');
  salesBId = salesB.userId;

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin Toko',
    email: 'admintoko@example.com',
    username: 'admin_toko',
    password: 'password123',
    phone: '0812-9200-0003',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  adminToken = await loginAndGetToken('admintoko@example.com');

  storeRepository.seedStore(
    makeStore(salesAId, {
      id: 's-a1',
      clientRequestId: 'req-a1',
      name: 'Toko Sejahtera',
      phone: '081234567890',
      region: 'Jakarta Selatan',
      status: 'active',
      salesTotal: 500000,
    }),
  );
  storeRepository.seedStore(
    makeStore(salesAId, {
      id: 's-a2',
      clientRequestId: 'req-a2',
      name: 'Warung Kelontong Maju',
      phone: '081211122233',
      region: 'Bogor',
      status: 'followup',
    }),
  );
  storeRepository.seedStore(
    makeStore(salesBId, {
      id: 's-b1',
      clientRequestId: 'req-b1',
      name: 'Apotek Sehat Selalu',
      phone: '081244455566',
      region: 'Tangerang',
      status: 'active',
    }),
  );

  const now = Date.now();
  const hour = 60 * 60 * 1000;
  storeActivityRepository.seedStoreActivity('s-a1', {
    id: 'v-old',
    kind: 'visit',
    at: new Date(now - 50 * hour),
    note: 'Kunjungan lama.',
    productCount: null,
    amount: null,
    status: 'approved',
  });
  storeActivityRepository.seedStoreActivity('s-a1', {
    id: 'j-new',
    kind: 'sale',
    at: new Date(now - 5 * hour),
    note: null,
    productCount: 2,
    amount: 320000,
    status: 'validated',
  });
  storeActivityRepository.seedStoreActivity('s-a1', {
    id: 'v-new',
    kind: 'visit',
    at: new Date(now - 2 * hour),
    note: 'Baru saja.',
    productCount: null,
    amount: null,
    status: 'submitted',
  });
  storeActivityRepository.seedStoreActivity('s-a1', {
    id: 'v-older',
    kind: 'visit',
    at: new Date(now - 40 * 24 * hour),
    note: 'Kunjungan sangat lama.',
    productCount: null,
    amount: null,
    status: 'approved',
  });
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/v1/stores', () => {
  it('membuat toko baru dan menormalkan nomor HP', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/stores',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-waras-1',
        name: 'Apotek Waras',
        address: 'Jl. Kenanga No. 5, Depok',
        pic: 'Siti Aminah',
        phone: '0812-7777-8888',
        region: 'Depok',
        location: { latitude: -6.39, longitude: 106.82, accuracy: 10 },
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { store: { store_id: string; phone: string; whatsapp: string }; created: boolean; duplicates: unknown[] };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.store.phone).toBe('081277778888');
    expect(body.data.store.whatsapp).toBe('081277778888');
    expect(body.data.duplicates).toEqual([]);
    createdStoreId = body.data.store.store_id;
  });

  it('menolak body yang tidak valid', async () => {
    const shortName = await app.inject({
      method: 'POST',
      url: '/api/v1/stores',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-gagal-1',
        name: 'AB',
        address: 'Jl. Kenanga No. 5, Depok',
        pic: 'Siti Aminah',
        phone: '081277778889',
        region: 'Depok',
        location: { latitude: -6.39, longitude: 106.82, accuracy: 10 },
      },
    });
    const badPhone = await app.inject({
      method: 'POST',
      url: '/api/v1/stores',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-gagal-2',
        name: 'Toko Valid',
        address: 'Jl. Kenanga No. 5, Depok',
        pic: 'Siti Aminah',
        phone: '12345',
        region: 'Depok',
        location: { latitude: -6.39, longitude: 106.82, accuracy: 10 },
      },
    });
    const noLocation = await app.inject({
      method: 'POST',
      url: '/api/v1/stores',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-gagal-3',
        name: 'Toko Valid',
        address: 'Jl. Kenanga No. 5, Depok',
        pic: 'Siti Aminah',
        phone: '081277778889',
        region: 'Depok',
      },
    });

    expect(shortName.statusCode).toBe(400);
    expect(badPhone.statusCode).toBe(400);
    expect(noLocation.statusCode).toBe(400);
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/stores',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-waras-1',
        name: 'Apotek Waras',
        address: 'Jl. Kenanga No. 5, Depok',
        pic: 'Siti Aminah',
        phone: '0812-7777-8888',
        region: 'Depok',
        location: { latitude: -6.39, longitude: 106.82, accuracy: 10 },
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { store: { store_id: string }; created: boolean } };
    expect(body.data.created).toBe(false);
    expect(body.data.store.store_id).toBe(createdStoreId);
  });

  it('409 bila clientRequestId dipakai user lain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/stores',
      headers: salesBHeaders(),
      payload: {
        clientRequestId: 'req-waras-1',
        name: 'Toko Lain',
        address: 'Jl. Anggrek No. 9, Tangerang',
        pic: 'Budi Santoso',
        phone: '081299900011',
        region: 'Tangerang',
        location: { latitude: -6.17, longitude: 106.63, accuracy: 10 },
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('memberi peringatan duplikat nomor tanpa memblokir', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/stores',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-barokah-1',
        name: 'Kios Barokah',
        address: 'Jl. Raya Bogor KM 12, Bogor',
        pic: 'Agus Wijaya',
        phone: '0812-3456-7890',
        region: 'Bogor',
        location: { latitude: -6.59, longitude: 106.79, accuracy: 15 },
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { duplicates: { store: { store_id: string }; reason: string }[] };
    };
    expect(body.data.duplicates).toHaveLength(1);
    expect(body.data.duplicates[0]?.reason).toBe('phone');
    expect(body.data.duplicates[0]?.store.store_id).toBe('s-a1');
  });

  it('memberi peringatan duplikat nama mirip di wilayah sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/stores',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-mart-1',
        name: 'Sejahtera Mart',
        address: 'Jl. Cipete Raya No. 30, Jakarta Selatan',
        pic: 'Dewi Lestari',
        phone: '081277766655',
        region: 'Jakarta Selatan',
        location: { latitude: -6.26, longitude: 106.81, accuracy: 12 },
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { duplicates: { store: { store_id: string }; reason: string }[] };
    };
    const reasons = body.data.duplicates.map((item) => item.reason);
    expect(reasons).toContain('name');
    expect(body.data.duplicates.some((item) => item.store.store_id === 's-a1')).toBe(true);
  });
});

describe('GET /api/v1/stores', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/stores' });
    expect(res.statusCode).toBe(401);
  });

  it('sales hanya melihat toko miliknya sendiri', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/stores',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { store_id: string }[];
      pagination: { total_items: number };
    };
    const ids = body.data.map((item) => item.store_id);
    expect(ids).toContain('s-a1');
    expect(ids).toContain('s-a2');
    expect(ids).not.toContain('s-b1');
    expect(body.pagination.total_items).toBe(5);
  });

  it('staf melihat semua toko', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/stores',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { store_id: string }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(6);
    expect(body.data.map((item) => item.store_id)).toContain('s-b1');
  });

  it('menyaring status, wilayah, dan pencarian', async () => {
    const byStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/stores?status=followup',
      headers: salesAHeaders(),
    });
    const byRegion = await app.inject({
      method: 'GET',
      url: '/api/v1/stores?region=Bogor',
      headers: salesAHeaders(),
    });
    const byQuery = await app.inject({
      method: 'GET',
      url: '/api/v1/stores?q=waras',
      headers: salesAHeaders(),
    });

    const statusBody = byStatus.json() as { data: { store_id: string }[] };
    const regionBody = byRegion.json() as { data: { store_id: string }[] };
    const queryBody = byQuery.json() as { data: { store_id: string }[] };
    expect(statusBody.data.map((item) => item.store_id)).toEqual(['s-a2']);
    expect(regionBody.data).toHaveLength(2);
    expect(queryBody.data.map((item) => item.store_id)).toEqual([createdStoreId]);
  });

  it('mengurutkan nama dan membagi halaman', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/stores?sort=name&per_page=2&page=1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { name: string }[];
      pagination: { total_items: number; has_next_page: boolean };
    };
    expect(body.data).toHaveLength(2);
    expect(body.data[0]?.name).toBe('Apotek Waras');
    expect(body.pagination.total_items).toBe(5);
    expect(body.pagination.has_next_page).toBe(true);
  });
});

describe('GET /api/v1/stores/regions', () => {
  it('mengembalikan wilayah unik dalam cakupan', async () => {
    const sales = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/regions',
      headers: salesAHeaders(),
    });
    const admin = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/regions',
      headers: adminHeaders(),
    });

    const salesBody = sales.json() as { data: string[] };
    const adminBody = admin.json() as { data: string[] };
    expect(salesBody.data).toEqual(['Bogor', 'Depok', 'Jakarta Selatan']);
    expect(adminBody.data).toContain('Tangerang');
  });
});

describe('GET /api/v1/stores/duplicates', () => {
  it('menemukan kandidat nomor sama dan menghormati excludeId', async () => {
    const found = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/duplicates?name=Toko%20Baru&phone=081234567890&region=Bogor',
      headers: salesAHeaders(),
    });
    const excluded = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/duplicates?name=Toko%20Baru&phone=081234567890&region=Bogor&excludeId=s-a1',
      headers: salesAHeaders(),
    });

    expect(found.statusCode).toBe(200);
    const foundBody = found.json() as { data: { reason: string }[] };
    expect(foundBody.data.some((item) => item.reason === 'phone')).toBe(true);
    const excludedBody = excluded.json() as { data: unknown[] };
    // Kios Barokah bernomor sama tetap muncul; s-a1 dikecualikan.
    expect(excludedBody.data.length).toBeLessThan(foundBody.data.length);
  });

  it('mengembalikan daftar kosong bila tidak ada yang mirip', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/duplicates?name=XYZQwerty&phone=081200000001&region=Bogor',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: unknown[] };
    expect(body.data).toEqual([]);
  });
});

describe('GET /api/v1/stores/:id', () => {
  it('mengembalikan detail milik sendiri dengan nama sales', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-a1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        store_id: string;
        address: string;
        pic: string;
        location: { latitude: number; longitude: number; accuracy: number | null } | null;
        relationship: { assignedSalesName: string; lastSaleAt?: string };
        activities: { id: string; kind: string }[];
        pendingEditRequest: unknown;
      };
    };
    expect(body.data.store_id).toBe('s-a1');
    expect(body.data.location).toEqual({ latitude: -6.2607, longitude: 106.8104, accuracy: 12 });
    expect(body.data.address).toContain('Melati');
    expect(body.data.pic).toBe('Hendra Gunawan');
    expect(body.data.relationship.assignedSalesName).toBe('Sales Alfa');
    expect(body.data.relationship.lastSaleAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.data.activities.map((item) => item.id)).toEqual(['v-new', 'j-new', 'v-old', 'v-older']);
    expect(body.data.pendingEditRequest).toBeNull();
  });

  it('404 untuk toko milik sales lain, kecuali staf', async () => {
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-b1',
      headers: salesAHeaders(),
    });
    const staff = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-b1',
      headers: adminHeaders(),
    });

    expect(forbidden.statusCode).toBe(404);
    expect(staff.statusCode).toBe(200);
  });
});

describe('PUT /api/v1/stores/:id', () => {
  it('mengubah toko milik sendiri dan menerima alasan', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/v1/stores/s-a2',
      headers: salesAHeaders(),
      payload: {
        name: 'Warung Kelontong Maju Jaya',
        address: 'Jl. Raya Bogor KM 8, Bogor',
        pic: 'Agus Wijaya',
        phone: '0812-1112-2233',
        region: 'Bogor',
        reason: 'Koreksi nama dari kunjungan',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { name: string; phone: string } };
    expect(body.data.name).toBe('Warung Kelontong Maju Jaya');
    expect(body.data.phone).toBe('081211122233');
  });

  it('404 untuk toko milik sales lain, staf boleh mengubah', async () => {
    const payload = {
      name: 'Apotek Sehat Selalu Baru',
      address: 'Jl. MH Thamrin No. 1, Tangerang',
      pic: 'Rina Marlina',
      phone: '081244455566',
      region: 'Tangerang',
    };
    const forbidden = await app.inject({
      method: 'PUT',
      url: '/api/v1/stores/s-b1',
      headers: salesAHeaders(),
      payload,
    });
    const staff = await app.inject({
      method: 'PUT',
      url: '/api/v1/stores/s-b1',
      headers: adminHeaders(),
      payload,
    });

    expect(forbidden.statusCode).toBe(404);
    expect(staff.statusCode).toBe(200);
  });

  it('menolak body yang tidak valid', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/v1/stores/s-a1',
      headers: salesAHeaders(),
      payload: {
        name: 'OK',
        address: 'pendek',
        pic: 'Hendra Gunawan',
        phone: '081234567890',
        region: 'Jakarta Selatan',
      },
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('GET /api/v1/stores/:id/activities', () => {
  it('mengembalikan aktivitas terbaru dulu plus pagination', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-a1/activities?per_page=2&page=1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { id: string; kind: string; amount?: number; productCount?: number; note?: string }[];
      pagination: { total_items: number; has_next_page: boolean };
    };
    expect(body.pagination.total_items).toBe(4);
    expect(body.pagination.has_next_page).toBe(true);
    expect(body.data.map((item) => item.id)).toEqual(['v-new', 'j-new']);
    expect(body.data[0]).toMatchObject({ kind: 'visit', note: 'Baru saja.' });
    expect(body.data[1]).toMatchObject({ kind: 'sale', amount: 320000, productCount: 2 });
  });

  it('menyaring kind, group, periode, dan pencarian', async () => {
    const byKind = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-a1/activities?kind=sale',
      headers: salesAHeaders(),
    });
    const byGroup = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-a1/activities?group=done',
      headers: salesAHeaders(),
    });
    const byPeriod = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-a1/activities?period=30d',
      headers: salesAHeaders(),
    });
    const byQuery = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-a1/activities?q=lama',
      headers: salesAHeaders(),
    });

    const kindBody = byKind.json() as { data: { id: string }[] };
    const groupBody = byGroup.json() as { data: { id: string }[] };
    const periodBody = byPeriod.json() as {
      data: { id: string }[];
      pagination: { total_items: number };
    };
    const queryBody = byQuery.json() as { data: { id: string }[] };
    expect(kindBody.data.map((item) => item.id)).toEqual(['j-new']);
    expect(groupBody.data.map((item) => item.id)).toEqual(['j-new', 'v-old', 'v-older']);
    expect(periodBody.pagination.total_items).toBe(3);
    expect(periodBody.data.map((item) => item.id)).not.toContain('v-older');
    expect(queryBody.data.map((item) => item.id)).toEqual(['v-old', 'v-older']);
  });

  it('404 untuk toko milik sales lain, kecuali staf', async () => {
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-b1/activities',
      headers: salesAHeaders(),
    });
    const staff = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-b1/activities',
      headers: adminHeaders(),
    });

    expect(forbidden.statusCode).toBe(404);
    expect(staff.statusCode).toBe(200);
  });
});

describe('POST /api/v1/stores/:id/edit-request', () => {
  it('mengajukan perubahan dan tampil di detail', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/stores/s-a2/edit-request',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-edit-1',
        name: 'Warung Kelontong Maju Jaya Abadi',
        address: 'Jl. Raya Bogor KM 8, Bogor',
        pic: 'Agus Wijaya',
        phone: '0812-1112-2233',
        region: 'Bogor',
        reason: 'Koreksi nama dari kunjungan terakhir',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { request: { storeId: string; status: string }; created: boolean };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.request.storeId).toBe('s-a2');
    expect(body.data.request.status).toBe('pending');

    const detail = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-a2',
      headers: salesAHeaders(),
    });
    const detailBody = detail.json() as {
      data: { pendingEditRequest: { reason: string } | null };
    };
    expect(detailBody.data.pendingEditRequest?.reason).toBe('Koreksi nama dari kunjungan terakhir');
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/stores/s-a2/edit-request',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-edit-1',
        name: 'Warung Kelontong Maju Jaya Abadi',
        address: 'Jl. Raya Bogor KM 8, Bogor',
        pic: 'Agus Wijaya',
        phone: '081211122233',
        region: 'Bogor',
        reason: 'Koreksi nama dari kunjungan terakhir',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { created: boolean } };
    expect(body.data.created).toBe(false);
  });

  it('409 untuk pengajuan kedua dan id milik user lain', async () => {
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/stores/s-a2/edit-request',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-edit-2',
        name: 'Warung Kelontong Maju Jaya Abadi',
        address: 'Jl. Raya Bogor KM 8, Bogor',
        pic: 'Agus Wijaya',
        phone: '081211122233',
        region: 'Bogor',
        reason: 'Pengajuan kedua.',
      },
    });
    const stolen = await app.inject({
      method: 'POST',
      url: '/api/v1/stores/s-b1/edit-request',
      headers: salesBHeaders(),
      payload: {
        clientRequestId: 'req-edit-1',
        name: 'Apotek Sehat Selalu',
        address: 'Jl. MH Thamrin No. 1, Tangerang',
        pic: 'Rina Marlina',
        phone: '081244455566',
        region: 'Tangerang',
        reason: 'Pakai id orang lain.',
      },
    });

    expect(second.statusCode).toBe(409);
    expect(stolen.statusCode).toBe(409);
  });

  it('404 untuk toko milik sales lain dan menolak body invalid', async () => {
    const others = await app.inject({
      method: 'POST',
      url: '/api/v1/stores/s-b1/edit-request',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-edit-3',
        name: 'Apotek Sehat Selalu',
        address: 'Jl. MH Thamrin No. 1, Tangerang',
        pic: 'Rina Marlina',
        phone: '081244455566',
        region: 'Tangerang',
        reason: 'Alasan cukup panjang.',
      },
    });
    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/stores/s-a1/edit-request',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-edit-4',
        name: 'AB',
        address: 'pendek',
        pic: 'Hendra Gunawan',
        phone: '081234567890',
        region: 'Jakarta Selatan',
        reason: '',
      },
    });

    expect(others.statusCode).toBe(404);
    expect(invalid.statusCode).toBe(400);
  });
});

describe('recordStoreVisit', () => {
  it('mencatat lastVisit dengan tanggal kalender Jakarta', async () => {
    // 25 Nov 2026 18:00 UTC = 26 Nov 2026 01:00 WIB.
    await storeRepository.recordStoreVisit('s-a1', new Date('2026-11-25T18:00:00.000Z'));

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/s-a1',
      headers: salesAHeaders(),
    });
    const body = res.json() as { data: { lastVisit: string } };
    expect(body.data.lastVisit).toBe('2026-11-26');
  });
});
