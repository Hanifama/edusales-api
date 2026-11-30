import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryMaterialRepository } from '../src/modules/materials/materials.repository.js';
import {
  buildHelpMaterialTestContext,
  makeMaterial,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let materialRepository: InMemoryMaterialRepository;
let notifier: InMemoryWhatsappNotifier;
let token = '';

const headers = () => ({ authorization: `Bearer ${token}` });

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

beforeAll(async () => {
  const ctx = await buildHelpMaterialTestContext();
  app = ctx.app;
  materialRepository = ctx.materialRepository;
  notifier = ctx.notifier;

  const user = await registerVerifiedUser(app, notifier, {
    name: 'Sales Materi',
    email: 'materi@example.com',
    username: 'sales_materi',
    password: 'password123',
    phone: '0812-9950-0001',
  });
  token = user.token;

  materialRepository.seedMaterial(
    makeMaterial({
      id: 'm-1',
      title: 'Banner Promosi Herbal',
      kind: 'social',
      category: 'herbal',
      format: 'JPG',
      sizeBytes: 1258291,
      publishedAt: daysAgo(3),
      expiresAt: null,
    }),
  );
  materialRepository.seedMaterial(
    makeMaterial({
      id: 'm-2',
      title: 'Brosur Produk Lengkap',
      kind: 'brochure',
      category: 'herbal',
      format: 'PDF',
      spec: 'A4 (2 Halaman)',
      sizeBytes: 5033165,
      publishedAt: daysAgo(30),
      expiresAt: null,
    }),
  );
  materialRepository.seedMaterial(
    makeMaterial({
      id: 'm-3',
      title: 'Promo Kedaluwarsa',
      kind: 'social',
      category: 'kosmetik',
      format: 'JPG',
      sizeBytes: 943718,
      publishedAt: daysAgo(40),
      expiresAt: daysAgo(5),
      canShare: false,
    }),
  );
});

afterAll(async () => {
  await app.close();
});

describe('GET /api/v1/materials', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/materials' });
    expect(res.statusCode).toBe(401);
  });

  it('mengembalikan materi dengan penanda baru dan kedaluwarsa', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/materials',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { material_id: string; isNew: boolean; isExpired: boolean; fileUrl: string }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(3);
    const byId = Object.fromEntries(body.data.map((item) => [item.material_id, item]));
    expect(byId['m-1']).toMatchObject({ isNew: true, isExpired: false });
    expect(byId['m-2']).toMatchObject({ isNew: false, isExpired: false });
    expect(byId['m-3']).toMatchObject({ isNew: false, isExpired: true });
    expect(byId['m-1']?.fileUrl).toContain('/uploads/materials/');
  });

  it('hideExpired menyembunyikan yang kedaluwarsa', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/materials?hideExpired=true',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { material_id: string }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(2);
    expect(body.data.map((item) => item.material_id)).not.toContain('m-3');
  });

  it('menyaring jenis, kategori, format, dan pencarian', async () => {
    const byKind = await app.inject({
      method: 'GET',
      url: '/api/v1/materials?kind=brochure',
      headers: headers(),
    });
    const byCategory = await app.inject({
      method: 'GET',
      url: '/api/v1/materials?category=kosmetik',
      headers: headers(),
    });
    const byFormat = await app.inject({
      method: 'GET',
      url: '/api/v1/materials?format=PDF',
      headers: headers(),
    });
    const byQuery = await app.inject({
      method: 'GET',
      url: '/api/v1/materials?q=brosur',
      headers: headers(),
    });

    const kindBody = byKind.json() as { data: { material_id: string }[] };
    const categoryBody = byCategory.json() as { data: { material_id: string }[] };
    const formatBody = byFormat.json() as { data: { material_id: string }[] };
    const queryBody = byQuery.json() as { data: { material_id: string }[] };
    expect(kindBody.data.map((item) => item.material_id)).toEqual(['m-2']);
    expect(categoryBody.data.map((item) => item.material_id)).toEqual(['m-3']);
    expect(formatBody.data.map((item) => item.material_id)).toEqual(['m-2']);
    expect(queryBody.data.map((item) => item.material_id)).toEqual(['m-2']);
  });

  it('mengurutkan terbaru, nama, dan ukuran', async () => {
    const recent = await app.inject({
      method: 'GET',
      url: '/api/v1/materials?sort=recent',
      headers: headers(),
    });
    const byName = await app.inject({
      method: 'GET',
      url: '/api/v1/materials?sort=name',
      headers: headers(),
    });
    const bySize = await app.inject({
      method: 'GET',
      url: '/api/v1/materials?sort=size_desc',
      headers: headers(),
    });

    const recentBody = recent.json() as { data: { material_id: string }[] };
    const nameBody = byName.json() as { data: { material_id: string }[] };
    const sizeBody = bySize.json() as { data: { material_id: string }[] };
    expect(recentBody.data.map((item) => item.material_id)).toEqual(['m-1', 'm-2', 'm-3']);
    expect(nameBody.data[0]?.material_id).toBe('m-1');
    expect(sizeBody.data.map((item) => item.material_id)).toEqual(['m-2', 'm-1', 'm-3']);
  });
});

describe('GET /api/v1/materials/:id/download', () => {
  it('memberi tautan untuk materi yang boleh diunduh', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/materials/m-1/download',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { fileUrl: string; filename: string } };
    expect(body.data.fileUrl).toContain('/uploads/materials/');
    expect(body.data.filename).toMatch(/\.jpg$/);
  });

  it('403 untuk kedaluwarsa dan larangan unduh, 404 asing, 401 anonim', async () => {
    materialRepository.seedMaterial(
      makeMaterial({ id: 'm-4', title: 'Tanpa Izin Unduh', canDownload: false }),
    );
    const expired = await app.inject({
      method: 'GET',
      url: '/api/v1/materials/m-3/download',
      headers: headers(),
    });
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/materials/m-4/download',
      headers: headers(),
    });
    const missing = await app.inject({
      method: 'GET',
      url: '/api/v1/materials/m-asing/download',
      headers: headers(),
    });
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/materials/m-1/download' });

    expect(expired.statusCode).toBe(403);
    expect(forbidden.statusCode).toBe(403);
    expect(missing.statusCode).toBe(404);
    expect(anonymous.statusCode).toBe(401);
  });
});
