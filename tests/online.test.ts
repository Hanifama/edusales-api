import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryCatalogRepository } from '../src/modules/catalog/catalog.repository.js';
import type { InMemoryOnlineRepository } from '../src/modules/online/online.repository.js';
import {
  buildOnlineTestContext,
  makeOnlineActivity,
  makeOnlineEvidence,
  makeProduct,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let onlineRepository: InMemoryOnlineRepository;
let catalogRepository: InMemoryCatalogRepository;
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

const EVIDENCE = {
  url: 'http://localhost:3001/uploads/online/bukti.png',
  kind: 'image',
  name: 'bukti.png',
  sizeBytes: 245000,
} as const;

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
  const ctx = await buildOnlineTestContext();
  app = ctx.app;
  onlineRepository = ctx.onlineRepository;
  catalogRepository = ctx.catalogRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const salesA = await registerVerifiedUser(app, notifier, {
    name: 'Sales Alfa',
    email: 'alfa@example.com',
    username: 'sales_alfa',
    password: 'password123',
    phone: '0812-9800-0001',
  });
  roleRepository.seedUserRole(salesA.userId, 'sales_ol');
  salesAToken = await loginAndGetToken('alfa@example.com');

  const salesB = await registerVerifiedUser(app, notifier, {
    name: 'Sales Beta',
    email: 'beta@example.com',
    username: 'sales_beta',
    password: 'password123',
    phone: '0812-9800-0002',
  });
  roleRepository.seedUserRole(salesB.userId, 'sales_ol');
  salesBToken = await loginAndGetToken('beta@example.com');
  salesBId = salesB.userId;

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin OL',
    email: 'adminol@example.com',
    username: 'admin_ol',
    password: 'password123',
    phone: '0812-9800-0003',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  adminToken = await loginAndGetToken('adminol@example.com');

  catalogRepository.seedProduct(makeProduct({ id: 'p-t1', price: 85000 }));

  const now = Date.now();
  onlineRepository.seedActivity(
    makeOnlineActivity(salesA.userId, {
      id: 'o-a1',
      clientRequestId: 'req-o-a1',
      at: new Date(now - 20 * 60 * 60 * 1000),
      status: 'submitted',
    }),
    { evidence: [makeOnlineEvidence()], events: [{ status: 'submitted', at: new Date(now - 20 * 60 * 60 * 1000), actorName: 'Sales Alfa', note: null }] },
  );
  onlineRepository.seedActivity(
    makeOnlineActivity(salesA.userId, {
      id: 'o-a2',
      clientRequestId: 'req-o-a2',
      type: 'live',
      title: 'Live – Madu Hutan Sumbawa',
      platform: 'TikTok Live',
      at: new Date(now - 10 * 24 * 60 * 60 * 1000),
      status: 'approved',
      extra: { durationMinutes: '60' },
    }),
    { evidence: [makeOnlineEvidence({ id: 'oe-a2' })], events: [] },
  );
  onlineRepository.seedActivity(
    makeOnlineActivity(salesB.userId, {
      id: 'o-b1',
      clientRequestId: 'req-o-b1',
      type: 'ads',
      title: 'Ads – Madu Hutan Sumbawa',
      platform: 'Facebook Ads',
      status: 'submitted',
    }),
    { evidence: [makeOnlineEvidence({ id: 'oe-b1' })], events: [] },
  );
  onlineRepository.seedActivity(
    makeOnlineActivity(salesA.userId, {
      id: 'o-a9',
      clientRequestId: 'req-o-a9',
      at: new Date(now - 40 * 24 * 60 * 60 * 1000),
      status: 'needs_revision',
    }),
    { evidence: [makeOnlineEvidence({ id: 'oe-a9' })], events: [] },
  );
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/v1/online-activities', () => {
  it('mengajukan aktivitas baru dengan judul turunan', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-online-baru-1',
        schemaVersion: 1,
        type: 'posting',
        platform: 'Instagram',
        productId: 'p-t1',
        at: new Date().toISOString(),
        description: 'Posting konten edukasi manfaat serum herbal.',
        extra: { link: 'https://instagram.com/p/contoh' },
        evidence: [EVIDENCE],
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: {
        activity: {
          activity_id: string;
          title: string;
          status: string;
          version: number;
          timeline: { status: string; actor: string }[];
        };
        created: boolean;
      };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.activity.title).toBe('Posting – Madu Hutan Sumbawa');
    expect(body.data.activity.status).toBe('submitted');
    expect(body.data.activity.version).toBe(1);
    expect(body.data.activity.timeline).toHaveLength(1);
    expect(body.data.activity.timeline[0]).toMatchObject({ status: 'submitted', actor: 'Sales Alfa' });
    createdId = body.data.activity.activity_id;
  });

  it('menolak platform dan isian khusus yang salah', async () => {
    const base = {
      schemaVersion: 1,
      productId: 'p-t1',
      at: new Date().toISOString(),
      description: 'Deskripsi valid.',
      evidence: [EVIDENCE],
    };
    const badPlatform = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-online-gagal-1', type: 'posting', platform: 'Shopee', extra: {} },
    });
    const missingExtra = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-online-gagal-2', type: 'live', platform: 'TikTok Live', extra: {} },
    });
    const badNumber = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: {
        ...base,
        clientRequestId: 'req-online-gagal-3',
        type: 'live',
        platform: 'TikTok Live',
        extra: { durationMinutes: 'sejam' },
      },
    });
    const badLink = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: {
        ...base,
        clientRequestId: 'req-online-gagal-4',
        type: 'posting',
        platform: 'Instagram',
        extra: { link: 'bukan-tautan' },
      },
    });

    expect(badPlatform.statusCode).toBe(400);
    expect(missingExtra.statusCode).toBe(400);
    expect(badNumber.statusCode).toBe(400);
    expect(badLink.statusCode).toBe(400);
  });

  it('menolak bukti kosong, produk asing, dan total di atas 50 MB', async () => {
    const base = {
      schemaVersion: 1,
      type: 'posting',
      platform: 'Instagram',
      at: new Date().toISOString(),
      description: 'Deskripsi valid.',
      extra: {},
    };
    const noEvidence = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-online-gagal-5', productId: 'p-t1', evidence: [] },
    });
    const missingProduct = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-online-gagal-6', productId: 'p-tidak-ada', evidence: [EVIDENCE] },
    });
    const tooBig = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: {
        ...base,
        clientRequestId: 'req-online-gagal-7',
        productId: 'p-t1',
        evidence: [{ ...EVIDENCE, sizeBytes: 51 * 1024 * 1024 }],
      },
    });

    expect(noEvidence.statusCode).toBe(400);
    expect(missingProduct.statusCode).toBe(404);
    expect(tooBig.statusCode).toBe(400);
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-online-baru-1',
        schemaVersion: 1,
        type: 'posting',
        platform: 'Instagram',
        productId: 'p-t1',
        at: new Date().toISOString(),
        description: 'Posting konten edukasi manfaat serum herbal.',
        extra: {},
        evidence: [EVIDENCE],
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { activity: { activity_id: string }; created: boolean } };
    expect(body.data.created).toBe(false);
    expect(body.data.activity.activity_id).toBe(createdId);
  });

  it('409 bila clientRequestId dipakai user lain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesBHeaders(),
      payload: {
        clientRequestId: 'req-online-baru-1',
        schemaVersion: 1,
        type: 'posting',
        platform: 'Instagram',
        productId: 'p-t1',
        at: new Date().toISOString(),
        description: 'Milik orang lain.',
        extra: {},
        evidence: [EVIDENCE],
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('revisionOf membuat versi baru dari needs_revision', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-online-revisi-1',
        schemaVersion: 1,
        type: 'posting',
        platform: 'Instagram',
        productId: 'p-t1',
        at: new Date().toISOString(),
        description: 'Perbaikan tautan.',
        extra: { link: 'https://instagram.com/p/perbaikan' },
        evidence: [EVIDENCE],
        revisionOf: 'o-a9',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { activity: { version: number } } };
    expect(body.data.activity.version).toBe(2);
  });

  it('revisionOf ditolak 409 bila parent bukan needs_revision', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-online-revisi-2',
        schemaVersion: 1,
        type: 'posting',
        platform: 'Instagram',
        productId: 'p-t1',
        at: new Date().toISOString(),
        description: 'Revisi tidak sah.',
        extra: { link: 'https://instagram.com/p/salah' },
        evidence: [EVIDENCE],
        revisionOf: 'o-a1',
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('404 untuk revisionOf asing dan milik sales lain', async () => {
    const base = {
      schemaVersion: 1,
      type: 'posting',
      platform: 'Instagram',
      productId: 'p-t1',
      at: new Date().toISOString(),
      description: 'Deskripsi valid.',
      extra: {},
      evidence: [EVIDENCE],
    };
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-online-gagal-8', revisionOf: 'o-tidak-ada' },
    });
    const others = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: { ...base, clientRequestId: 'req-online-gagal-9', revisionOf: 'o-b1' },
    });

    expect(missing.statusCode).toBe(404);
    expect(others.statusCode).toBe(404);
  });
});

describe('GET /api/v1/online-activities', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/online-activities' });
    expect(res.statusCode).toBe(401);
  });

  it('sales hanya melihat miliknya sendiri', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { activity_id: string }[];
      pagination: { total_items: number };
    };
    const ids = body.data.map((item) => item.activity_id);
    expect(ids).toContain('o-a1');
    expect(ids).not.toContain('o-b1');
    expect(body.pagination.total_items).toBe(5);
  });

  it('staf melihat semua aktivitas', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/online-activities',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { pagination: { total_items: number } };
    expect(body.pagination.total_items).toBe(6);
  });

  it('menyaring jenis, status, periode, dan pencarian', async () => {
    const byType = await app.inject({
      method: 'GET',
      url: '/api/v1/online-activities?type=live',
      headers: salesAHeaders(),
    });
    const byStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/online-activities?status=approved',
      headers: salesAHeaders(),
    });
    const byPeriod = await app.inject({
      method: 'GET',
      url: '/api/v1/online-activities?period=7d',
      headers: salesAHeaders(),
    });
    const byQuery = await app.inject({
      method: 'GET',
      url: '/api/v1/online-activities?q=tiktok',
      headers: salesAHeaders(),
    });

    const typeBody = byType.json() as { data: { activity_id: string }[] };
    const statusBody = byStatus.json() as { data: { activity_id: string }[] };
    const periodBody = byPeriod.json() as {
      data: { activity_id: string }[];
      pagination: { total_items: number };
    };
    const queryBody = byQuery.json() as { data: { activity_id: string }[] };
    expect(typeBody.data.map((item) => item.activity_id)).toEqual(['o-a2']);
    expect(statusBody.data.map((item) => item.activity_id)).toEqual(['o-a2']);
    expect(periodBody.pagination.total_items).toBe(3);
    expect(periodBody.data.map((item) => item.activity_id)).not.toContain('o-a2');
    expect(queryBody.data.map((item) => item.activity_id)).toEqual(['o-a2']);
  });

  it('filter salesId hanya untuk staf', async () => {
    const staff = await app.inject({
      method: 'GET',
      url: `/api/v1/online-activities?salesId=${salesBId}`,
      headers: adminHeaders(),
    });
    const forbidden = await app.inject({
      method: 'GET',
      url: `/api/v1/online-activities?salesId=${salesBId}`,
      headers: salesAHeaders(),
    });

    expect(staff.statusCode).toBe(200);
    const staffBody = staff.json() as { data: { activity_id: string }[] };
    expect(staffBody.data.map((item) => item.activity_id)).toEqual(['o-b1']);
    expect(forbidden.statusCode).toBe(403);
  });
});

describe('GET /api/v1/online-activities/:id', () => {
  it('mengembalikan detail milik sendiri lengkap', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/online-activities/o-a1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        typeLabel: string;
        product: { name: string; sku: string };
        info: { label: string; value: string }[];
        extra: Record<string, string>;
        evidence: { url: string; kind: string }[];
        timeline: { status: string }[];
        metrics: unknown[];
      };
    };
    expect(body.data.typeLabel).toBe('Posting Media Sosial');
    expect(body.data.product).toEqual({ name: 'Madu Hutan Sumbawa', sku: 'SKU-SEED-1' });
    expect(body.data.info.length).toBeGreaterThanOrEqual(4);
    expect(body.data.extra).toEqual({ link: 'https://instagram.com/p/contoh' });
    expect(body.data.evidence).toHaveLength(1);
    expect(body.data.timeline.map((event) => event.status)).toEqual(['submitted']);
    expect(body.data.metrics).toEqual([]);
  });

  it('metrik iklan diisi dari isian sales', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/online-activities',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-online-metrik-1',
        schemaVersion: 1,
        type: 'ads',
        platform: 'Facebook Ads',
        productId: 'p-t1',
        at: new Date().toISOString(),
        description: 'Iklan promosi akhir bulan.',
        extra: { cost: '1500000', results: '38' },
        evidence: [EVIDENCE],
      },
    });
    const createdBody = created.json() as { data: { activity: { activity_id: string } } };
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/online-activities/${createdBody.data.activity.activity_id}`,
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        metrics: { label: string; value: string; icon: string }[];
        info: { label: string; value: string }[];
      };
    };
    expect(body.data.metrics).toEqual([
      { label: 'Biaya', value: 'Rp1.500.000', icon: 'cash-outline' },
      { label: 'Leads', value: '38', icon: 'people-outline' },
    ]);
    const labels = body.data.info.map((row) => row.label);
    expect(labels).toContain('Biaya Iklan (Rp)');
    expect(labels).not.toContain('cost');
  });

  it('404 untuk aktivitas milik sales lain, kecuali staf', async () => {
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/online-activities/o-b1',
      headers: salesAHeaders(),
    });
    const staff = await app.inject({
      method: 'GET',
      url: '/api/v1/online-activities/o-b1',
      headers: adminHeaders(),
    });

    expect(forbidden.statusCode).toBe(404);
    expect(staff.statusCode).toBe(200);
  });
});
