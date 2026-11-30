import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryCatalogRepository } from '../src/modules/catalog/catalog.repository.js';
import type { InMemorySaleRepository } from '../src/modules/sales/sales.repository.js';
import type { InMemoryStoreRepository } from '../src/modules/stores/stores.repository.js';
import type { InMemoryVisitRepository } from '../src/modules/visits/visits.repository.js';
import {
  buildSaleTestContext,
  makeProduct,
  makeSale,
  makeSaleItem,
  makeStore,
  makeVisit,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let saleRepository: InMemorySaleRepository;
let storeRepository: InMemoryStoreRepository;
let catalogRepository: InMemoryCatalogRepository;
let visitRepository: InMemoryVisitRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let salesAToken = '';
let salesBToken = '';
let adminToken = '';
let salesAId = '';
let salesBId = '';
let createdSaleId = '';

const salesAHeaders = () => ({ authorization: `Bearer ${salesAToken}` });
const salesBHeaders = () => ({ authorization: `Bearer ${salesBToken}` });
const adminHeaders = () => ({ authorization: `Bearer ${adminToken}` });

const E1 = 'http://localhost:3001/uploads/sales/e1.png';
const E2 = 'http://localhost:3001/uploads/sales/e2.png';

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
  const ctx = await buildSaleTestContext();
  app = ctx.app;
  saleRepository = ctx.saleRepository;
  storeRepository = ctx.storeRepository;
  catalogRepository = ctx.catalogRepository;
  visitRepository = ctx.visitRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const salesA = await registerVerifiedUser(app, notifier, {
    name: 'Sales Alfa',
    email: 'alfa@example.com',
    username: 'sales_alfa',
    password: 'password123',
    phone: '0812-9500-0001',
  });
  roleRepository.seedUserRole(salesA.userId, 'sales_fl');
  salesAToken = await loginAndGetToken('alfa@example.com');
  salesAId = salesA.userId;

  const salesB = await registerVerifiedUser(app, notifier, {
    name: 'Sales Beta',
    email: 'beta@example.com',
    username: 'sales_beta',
    password: 'password123',
    phone: '0812-9500-0002',
  });
  roleRepository.seedUserRole(salesB.userId, 'sales_fl');
  salesBToken = await loginAndGetToken('beta@example.com');
  salesBId = salesB.userId;

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin Sale',
    email: 'adminsale@example.com',
    username: 'admin_sale',
    password: 'password123',
    phone: '0812-9500-0003',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  adminToken = await loginAndGetToken('adminsale@example.com');

  catalogRepository.seedProduct(makeProduct({ id: 'p-t1', price: 85000 }));
  catalogRepository.seedProduct(
    makeProduct({ id: 'p-t2', sku: 'SKU-T2', name: 'Sabun Ceria', price: 45000 }),
  );
  catalogRepository.seedProduct(makeProduct({ id: 'p-off', sku: 'SKU-OFF', isActive: false }));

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
  visitRepository.seedVisit(
    makeVisit(salesAId, 'store-a', { id: 'v-a1', clientRequestId: 'req-v-a1' }),
    [E1],
  );

  const now = Date.now();
  const submittedEvent = (at: Date, actorName: string) => ({ status: 'submitted', at, actorName, reason: null });
  saleRepository.seedSale(
    makeSale(salesAId, 'store-a', {
      id: 'j-a1',
      clientRequestId: 'req-j-a1',
      at: new Date(now - 5 * 60 * 60 * 1000),
      reference: 'INV-TEST-001',
      customerName: 'Toko Alfa',
      total: 230000,
      status: 'submitted',
    }),
    {
      items: [makeSaleItem({ productId: 'p-t1' })],
      evidence: [E1],
      events: [submittedEvent(new Date(now - 5 * 60 * 60 * 1000), 'Sales Alfa')],
    },
  );
  saleRepository.seedSale(
    makeSale(salesAId, 'store-a', {
      id: 'j-a2',
      clientRequestId: 'req-j-a2',
      at: new Date(now - 10 * 24 * 60 * 60 * 1000),
      reference: 'INV-TEST-002',
      customerName: 'Toko Alfa',
      total: 90000,
      status: 'validated',
    }),
    {
      items: [makeSaleItem({ productId: 'p-t2', name: 'Sabun Ceria', quantity: 2, price: 45000, discount: 0 })],
      evidence: [E1, E2],
      events: [
        submittedEvent(new Date(now - 10 * 24 * 60 * 60 * 1000), 'Sales Alfa'),
        { status: 'validated', at: new Date(now - 9 * 24 * 60 * 60 * 1000), actorName: 'Validator', reason: null },
      ],
    },
  );
  saleRepository.seedSale(
    makeSale(salesAId, 'store-a', {
      id: 'j-a3',
      clientRequestId: 'req-j-a3',
      at: new Date(now - 8 * 60 * 60 * 1000),
      reference: 'INV-TEST-004',
      customerName: 'Toko Alfa',
      total: 85000,
      status: 'validated',
    }),
    {
      items: [makeSaleItem({ productId: 'p-t1', quantity: 1, discount: 0, sortOrder: 1 })],
      evidence: [E1],
      events: [submittedEvent(new Date(now - 8 * 60 * 60 * 1000), 'Sales Alfa')],
    },
  );
  saleRepository.seedSale(
    makeSale(salesBId, 'store-b', {
      id: 'j-b1',
      clientRequestId: 'req-j-b1',
      at: new Date(now - 6 * 60 * 60 * 1000),
      reference: 'INV-TEST-003',
      customerName: 'Toko Beta',
      total: 85000,
      status: 'validated',
    }),
    {
      items: [makeSaleItem({ productId: 'p-t1', quantity: 1, discount: 0, sortOrder: 1 })],
      evidence: [E1],
      events: [submittedEvent(new Date(now - 6 * 60 * 60 * 1000), 'Sales Beta')],
    },
  );
  saleRepository.seedSale(
    makeSale(salesAId, 'store-a', {
      id: 'j-a9',
      clientRequestId: 'req-j-a9',
      at: new Date(now - 40 * 24 * 60 * 60 * 1000),
      reference: 'INV-OLD-999',
      customerName: 'Toko Lama',
      total: 50000,
      status: 'needs_revision',
    }),
    {
      items: [makeSaleItem({ productId: 'p-t2', quantity: 1, discount: 0, sortOrder: 1 })],
      evidence: [E1],
      events: [submittedEvent(new Date(now - 40 * 24 * 60 * 60 * 1000), 'Sales Alfa')],
    },
  );
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/v1/sales', () => {
  it('mencatat penjualan dengan total hitungan server', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-sale-baru-1',
        storeId: 'store-a',
        at: new Date().toISOString(),
        reference: 'INV-BARU-001',
        source: 'field',
        activityId: 'v-a1',
        items: [
          { productId: 'p-t1', quantity: 3, price: 85000, discount: 25000 },
          { productId: 'p-t2', quantity: 2, price: 45000, discount: 0 },
        ],
        evidence: [E1, E2],
        note: '',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: {
        sale: {
          sale_id: string;
          customerName: string;
          total: number;
          status: string;
          activityId: string | null;
          items: { name: string; lineTotal: number }[];
          timeline: { status: string; actor: string }[];
        };
        created: boolean;
        duplicateReference: boolean;
      };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.duplicateReference).toBe(false);
    expect(body.data.sale.customerName).toBe('Toko Alfa');
    expect(body.data.sale.total).toBe(320000);
    expect(body.data.sale.status).toBe('submitted');
    expect(body.data.sale.activityId).toBe('v-a1');
    expect(body.data.sale.items.map((item) => item.lineTotal)).toEqual([230000, 90000]);
    expect(body.data.sale.timeline).toHaveLength(1);
    expect(body.data.sale.timeline[0]).toMatchObject({ status: 'submitted', actor: 'Sales Alfa' });
    createdSaleId = body.data.sale.sale_id;
  });

  it('menolak body yang tidak valid', async () => {
    const base = {
      storeId: 'store-a',
      at: new Date().toISOString(),
      reference: 'INV-GAGAL',
      items: [{ productId: 'p-t1', quantity: 1, price: 85000, discount: 0 }],
      evidence: [E1],
      note: '',
    };
    const noItems = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-sale-gagal-1', items: [] },
    });
    const badDiscount = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: {
        ...base,
        clientRequestId: 'req-sale-gagal-2',
        items: [{ productId: 'p-t1', quantity: 1, price: 85000, discount: 90000 }],
      },
    });
    const noEvidence = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-sale-gagal-3', evidence: [] },
    });
    const shortRef = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-sale-gagal-4', reference: 'AB' },
    });

    expect(noItems.statusCode).toBe(400);
    expect(badDiscount.statusCode).toBe(400);
    expect(noEvidence.statusCode).toBe(400);
    expect(shortRef.statusCode).toBe(400);
  });

  it('404 untuk produk asing dan nonaktif', async () => {
    const base = {
      storeId: 'store-a',
      at: new Date().toISOString(),
      reference: 'INV-GAGAL-2',
      evidence: [E1],
      note: '',
    };
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: {
        ...base,
        clientRequestId: 'req-sale-gagal-5',
        items: [{ productId: 'p-tidak-ada', quantity: 1, price: 10000, discount: 0 }],
      },
    });
    const inactive = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: {
        ...base,
        clientRequestId: 'req-sale-gagal-6',
        items: [{ productId: 'p-off', quantity: 1, price: 10000, discount: 0 }],
      },
    });

    expect(missing.statusCode).toBe(404);
    expect(inactive.statusCode).toBe(404);
  });

  it('404 untuk toko dan kunjungan di luar cakupan', async () => {
    const base = {
      at: new Date().toISOString(),
      reference: 'INV-GAGAL-3',
      items: [{ productId: 'p-t1', quantity: 1, price: 85000, discount: 0 }],
      evidence: [E1],
      note: '',
    };
    const othersStore = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-sale-gagal-7', storeId: 'store-b' },
    });
    const missingVisit = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: {
        ...base,
        clientRequestId: 'req-sale-gagal-8',
        storeId: 'store-a',
        activityId: 'v-tidak-ada',
      },
    });

    expect(othersStore.statusCode).toBe(404);
    expect(missingVisit.statusCode).toBe(404);
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-sale-baru-1',
        storeId: 'store-a',
        at: new Date().toISOString(),
        reference: 'INV-BARU-001',
        items: [{ productId: 'p-t1', quantity: 3, price: 85000, discount: 25000 }],
        evidence: [E1],
        note: '',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { sale: { sale_id: string }; created: boolean } };
    expect(body.data.created).toBe(false);
    expect(body.data.sale.sale_id).toBe(createdSaleId);
  });

  it('409 bila clientRequestId dipakai user lain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesBHeaders(),
      payload: {
        clientRequestId: 'req-sale-baru-1',
        storeId: 'store-b',
        at: new Date().toISOString(),
        reference: 'INV-LAIN-001',
        items: [{ productId: 'p-t1', quantity: 1, price: 85000, discount: 0 }],
        evidence: [E1],
        note: '',
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('memberi peringatan nota ganda tanpa memblokir', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-sale-ganda-1',
        storeId: 'store-a',
        at: new Date().toISOString(),
        reference: 'INV-TEST-001',
        items: [{ productId: 'p-t1', quantity: 1, price: 85000, discount: 0 }],
        evidence: [E1],
        note: '',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { duplicateReference: boolean } };
    expect(body.data.duplicateReference).toBe(true);
  });

  it('peringatan nota ganda tidak peduli kapitalisasi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-sale-ganda-2',
        storeId: 'store-a',
        at: new Date().toISOString(),
        reference: 'inv-test-001',
        items: [{ productId: 'p-t1', quantity: 1, price: 85000, discount: 0 }],
        evidence: [E1],
        note: '',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { duplicateReference: boolean } };
    expect(body.data.duplicateReference).toBe(true);
  });

  it('revisionOf membuat versi baru dari needs_revision', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-sale-revisi-1',
        storeId: 'store-a',
        at: new Date().toISOString(),
        reference: 'INV-TEST-001',
        items: [{ productId: 'p-t1', quantity: 3, price: 85000, discount: 25000 }],
        evidence: [E1],
        note: 'Jumlah diperbaiki.',
        revisionOf: 'j-a9',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { sale: { version: number }; duplicateReference: boolean } };
    expect(body.data.sale.version).toBe(2);
    expect(body.data.duplicateReference).toBe(true);
  });

  it('revisionOf ditolak 409 bila parent bukan needs_revision', async () => {
    const base = {
      storeId: 'store-a',
      at: new Date().toISOString(),
      reference: 'INV-TEST-009',
      items: [{ productId: 'p-t1', quantity: 1, price: 85000, discount: 0 }],
      evidence: [E1],
      note: 'Revisi tidak sah.',
    };
    const submitted = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-sale-revisi-2', revisionOf: 'j-a1' },
    });
    const validated = await app.inject({
      method: 'POST',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-sale-revisi-3', revisionOf: 'j-a2' },
    });

    expect(submitted.statusCode).toBe(409);
    expect(validated.statusCode).toBe(409);
  });
});

describe('GET /api/v1/sales', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/sales' });
    expect(res.statusCode).toBe(401);
  });

  it('sales melihat miliknya plus total tervalidasi', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/sales',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { items: { sale_id: string }[]; validatedTotal: number };
      pagination: { total_items: number };
    };
    const ids = body.data.items.map((item) => item.sale_id);
    expect(ids).toContain('j-a1');
    expect(ids).not.toContain('j-b1');
    expect(body.pagination.total_items).toBe(8);
    expect(body.data.validatedTotal).toBe(175000);
  });

  it('staf melihat semua plus total tervalidasi global', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/sales',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { validatedTotal: number };
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(9);
    expect(body.data.validatedTotal).toBe(260000);
  });

  it('menyaring q, status, dan periode', async () => {
    const byQuery = await app.inject({
      method: 'GET',
      url: '/api/v1/sales?q=INV-TEST-001',
      headers: salesAHeaders(),
    });
    const byStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/sales?status=validated',
      headers: salesAHeaders(),
    });
    const byPeriod = await app.inject({
      method: 'GET',
      url: '/api/v1/sales?period=7d',
      headers: salesAHeaders(),
    });

    const queryBody = byQuery.json() as { pagination: { total_items: number } };
    const statusBody = byStatus.json() as {
      data: { items: { sale_id: string }[] };
      pagination: { total_items: number };
    };
    const periodBody = byPeriod.json() as {
      data: { items: { sale_id: string }[] };
      pagination: { total_items: number };
    };
    expect(queryBody.pagination.total_items).toBe(4);
    expect(statusBody.pagination.total_items).toBe(2);
    expect(periodBody.pagination.total_items).toBe(6);
    expect(periodBody.data.items.map((item) => item.sale_id)).not.toContain('j-a2');
  });

  it('filter salesId hanya untuk staf', async () => {
    const staff = await app.inject({
      method: 'GET',
      url: `/api/v1/sales?salesId=${salesBId}`,
      headers: adminHeaders(),
    });
    const forbidden = await app.inject({
      method: 'GET',
      url: `/api/v1/sales?salesId=${salesBId}`,
      headers: salesAHeaders(),
    });

    expect(staff.statusCode).toBe(200);
    const staffBody = staff.json() as {
      data: { items: { sale_id: string }[]; validatedTotal: number };
    };
    expect(staffBody.data.items.map((item) => item.sale_id)).toEqual(['j-b1']);
    expect(staffBody.data.validatedTotal).toBe(85000);
    expect(forbidden.statusCode).toBe(403);
  });
});

describe('GET /api/v1/sales/:id', () => {
  it('mengembalikan detail milik sendiri lengkap', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/sales/j-a1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        sale_id: string;
        items: { productId: string; lineTotal: number }[];
        evidence: string[];
        timeline: { status: string }[];
        pendingRequest: unknown;
      };
    };
    expect(body.data.sale_id).toBe('j-a1');
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0]).toMatchObject({ productId: 'p-t1', lineTotal: 230000 });
    expect(body.data.evidence).toEqual([E1]);
    expect(body.data.timeline.map((event) => event.status)).toEqual(['submitted']);
    expect(body.data.pendingRequest).toBeNull();
  });

  it('404 untuk penjualan milik sales lain, kecuali staf', async () => {
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/sales/j-b1',
      headers: salesAHeaders(),
    });
    const staff = await app.inject({
      method: 'GET',
      url: '/api/v1/sales/j-b1',
      headers: adminHeaders(),
    });

    expect(forbidden.statusCode).toBe(404);
    expect(staff.statusCode).toBe(200);
  });
});

describe('POST /api/v1/sales/:id/correction', () => {
  it('mengajukan koreksi atas penjualan tervalidasi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales/j-a2/correction',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-koreksi-1',
        sections: ['items', 'price'],
        proposed: 'Jumlah seharusnya 3 karton.',
        reason: 'Jumlah pada nota tidak sesuai, mohon perbaiki.',
        evidence: [E1],
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { saleId: string; kind: string; type: string; sections: string[]; status: string; requestedAt: string };
    };
    expect(body.data.saleId).toBe('j-a2');
    expect(body.data.kind).toBe('correction');
    expect(body.data.type).toBe('correction');
    expect(body.data.sections).toEqual(['items', 'price']);
    expect(body.data.status).toBe('pending');

    const detail = await app.inject({
      method: 'GET',
      url: '/api/v1/sales/j-a2',
      headers: salesAHeaders(),
    });
    const detailBody = detail.json() as { data: { pendingRequest: { kind: string } | null } };
    expect(detailBody.data.pendingRequest?.kind).toBe('correction');
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales/j-a2/correction',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-koreksi-1',
        sections: ['items'],
        proposed: 'Jumlah seharusnya 3 karton.',
        reason: 'Jumlah pada nota tidak sesuai, mohon perbaiki.',
        evidence: [E1],
      },
    });

    expect(res.statusCode).toBe(200);
  });

  it('409 untuk status bukan tervalidasi dan pengajuan ganda', async () => {
    const notValidated = await app.inject({
      method: 'POST',
      url: '/api/v1/sales/j-a1/correction',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-koreksi-2',
        sections: ['reference'],
        proposed: 'INV-TEST-001-R2',
        reason: 'Nomor referensi salah ketik, mohon koreksi.',
        evidence: [E1],
      },
    });
    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/sales/j-a2/correction',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-koreksi-3',
        sections: ['date'],
        proposed: 'Tanggal seharusnya kemarin.',
        reason: 'Tanggal transaksi salah input, mohon koreksi.',
        evidence: [E1],
      },
    });

    expect(notValidated.statusCode).toBe(409);
    expect(duplicate.statusCode).toBe(409);
  });

  it('404 untuk penjualan milik sales lain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales/j-b1/correction',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-koreksi-4',
        sections: ['items'],
        proposed: 'Nilai benar.',
        reason: 'Alasan yang cukup panjang untuk lolos.',
        evidence: [E1],
      },
    });

    expect(res.statusCode).toBe(404);
  });

  it('menolak body yang tidak valid', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales/j-a2/correction',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-koreksi-5',
        sections: [],
        proposed: 'OK',
        reason: 'pendek',
        evidence: [],
      },
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('POST /api/v1/sales/:id/cancellation', () => {
  it('mengajukan pembatalan atas penjualan tervalidasi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales/j-a3/cancellation',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-batal-1',
        reason: 'Dibatalkan atas permintaan pelanggan toko.',
        evidence: [E1, E2],
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { kind: string; sections: string[]; proposed: string | null; status: string };
    };
    expect(body.data.kind).toBe('cancellation');
    expect(body.data.sections).toEqual([]);
    expect(body.data.proposed).toBeNull();
    expect(body.data.status).toBe('pending');
  });

  it('409 untuk status bukan tervalidasi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales/j-a1/cancellation',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-batal-2',
        reason: 'Alasan pembatalan yang cukup panjang.',
        evidence: [E1],
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('menolak body yang tidak valid', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sales/j-a3/cancellation',
      headers: salesAHeaders(),
      payload: { clientRequestId: 'req-batal-3', reason: 'pendek', evidence: [] },
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('Ringkasan penjualan untuk kartu list', () => {
  it('memuat itemCount dan reason agar kartu tak perlu N+1 detail', async () => {
    saleRepository.seedSale(
      makeSale(salesAId, 'store-a', {
        id: 'j-a9',
        clientRequestId: 'req-j-a9',
        reference: 'INV-TEST-009',
        reason: 'Dibuat dari kunjungan ulang.',
      }),
      {
        items: [
          makeSaleItem({ productId: 'p-t1', sortOrder: 1 }),
          makeSaleItem({ productId: 'p-t2', name: 'Sabun Ceria', sortOrder: 2 }),
        ],
        evidence: [E1],
        events: [],
      },
    );
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/sales?q=INV-TEST-009',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { items: { sale_id: string; itemCount: number; reason: string | null }[] };
    };
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0]).toMatchObject({
      sale_id: 'j-a9',
      itemCount: 2,
      reason: 'Dibuat dari kunjungan ulang.',
    });
  });
});
