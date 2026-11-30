import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryCatalogRepository } from '../src/modules/catalog/catalog.repository.js';
import { buildCatalogTestContext, makeProduct, registerVerifiedUser } from './helpers.js';

let app: FastifyInstance;
let catalogRepository: InMemoryCatalogRepository;
let notifier: InMemoryWhatsappNotifier;
let token = '';

const headers = () => ({ authorization: `Bearer ${token}` });

beforeAll(async () => {
  const ctx = await buildCatalogTestContext();
  app = ctx.app;
  catalogRepository = ctx.catalogRepository;
  notifier = ctx.notifier;

  const user = await registerVerifiedUser(app, notifier, {
    name: 'Sales Katalog',
    email: 'katalog@example.com',
    username: 'sales_katalog',
    password: 'password123',
    phone: '0812-9100-0001',
  });
  token = user.token;

  catalogRepository.seedProduct(
    makeProduct({
      id: 'p-madu',
      sku: 'SKU-MADU',
      name: 'Madu Hutan Sumbawa',
      tagline: 'Madu murni hutan Sumbawa',
      brand: 'EduHerbal',
      categories: ['herbal'],
      price: 85000,
      rrp: 100000,
      featured: true,
      summary: 'Ringkasan madu.',
      createdAt: new Date('2026-11-21T00:00:00.000Z'),
    }),
  );
  catalogRepository.seedProduct(
    makeProduct({
      id: 'p-sabun',
      sku: 'SKU-SABUN',
      name: 'Sabun Brightening',
      tagline: 'Sabun pencerah wajah',
      brand: 'EduGlow',
      categories: ['kosmetik'],
      price: 45000,
      rrp: 55000,
      featured: false,
      summary: 'Ringkasan sabun.',
      createdAt: new Date('2026-11-22T00:00:00.000Z'),
    }),
  );
  catalogRepository.seedProduct(
    makeProduct({
      id: 'p-arsip',
      sku: 'SKU-ARSIP',
      name: 'Produk Arsip',
      brand: 'EduHerbal',
      categories: ['herbal'],
      isActive: false,
      createdAt: new Date('2026-11-23T00:00:00.000Z'),
    }),
  );
});

afterAll(async () => {
  await app.close();
});

describe('GET /api/v1/catalog/products', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/catalog/products' });
    expect(res.statusCode).toBe(401);
  });

  it('hanya mengembalikan produk aktif plus pagination', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      success: boolean;
      data: { product_id: string }[];
      pagination: { total_items: number; total_pages: number };
    };
    expect(body.success).toBe(true);
    expect(body.data.map((item) => item.product_id).sort()).toEqual(['p-madu', 'p-sabun']);
    expect(body.pagination.total_items).toBe(2);
    expect(body.pagination.total_pages).toBe(1);
  });

  it('ringkasan memuat summary untuk kartu aplikasi', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { product_id: string; summary: string }[] };
    const madu = body.data.find((item) => item.product_id === 'p-madu');
    expect(madu?.summary).toBe('Ringkasan madu.');
  });

  it('menyaring berdasarkan kategori', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products?category=kosmetik',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { product_id: string }[] };
    expect(body.data.map((item) => item.product_id)).toEqual(['p-sabun']);
  });

  it('menyaring berdasarkan brand', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products?brand=EduHerbal',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { product_id: string }[] };
    expect(body.data.map((item) => item.product_id)).toEqual(['p-madu']);
  });

  it('mencari lintas nama, tagline, dan sku', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products?q=sumbawa',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { product_id: string }[] };
    expect(body.data.map((item) => item.product_id)).toEqual(['p-madu']);
  });

  it('mengurutkan harga menaik dan menurun', async () => {
    const asc = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products?sort=price_asc',
      headers: headers(),
    });
    const desc = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products?sort=price_desc',
      headers: headers(),
    });

    const ascBody = asc.json() as { data: { product_id: string }[] };
    const descBody = desc.json() as { data: { product_id: string }[] };
    expect(ascBody.data.map((item) => item.product_id)).toEqual(['p-sabun', 'p-madu']);
    expect(descBody.data.map((item) => item.product_id)).toEqual(['p-madu', 'p-sabun']);
  });

  it('membagi halaman sesuai page dan per_page', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products?sort=name&per_page=1&page=2',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { product_id: string }[];
      pagination: { current_page: number; total_items: number; has_previous_page: boolean };
    };
    expect(body.data.map((item) => item.product_id)).toEqual(['p-sabun']);
    expect(body.pagination.current_page).toBe(2);
    expect(body.pagination.total_items).toBe(2);
    expect(body.pagination.has_previous_page).toBe(true);
  });

  it('menolak kategori yang tidak dikenal', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products?category=otomotif',
      headers: headers(),
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('GET /api/v1/catalog/products/brands', () => {
  it('mengembalikan brand unik produk aktif terurut', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products/brands',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: string[] };
    expect(body.data).toEqual(['EduGlow', 'EduHerbal']);
  });
});

describe('GET /api/v1/catalog/products/:id', () => {
  it('mengembalikan detail lengkap produk aktif', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products/p-madu',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        product_id: string;
        summary: string;
        benefits: string[];
        specs: { label: string; value: string }[];
      };
    };
    expect(body.data.product_id).toBe('p-madu');
    expect(body.data.summary).toBe('Ringkasan madu.');
    expect(body.data.benefits).toEqual(['Manfaat satu']);
    expect(body.data.specs).toEqual([{ label: 'Isi', value: '500 ml' }]);
  });

  it('404 untuk produk nonaktif dan id asing', async () => {
    const archived = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products/p-arsip',
      headers: headers(),
    });
    const missing = await app.inject({
      method: 'GET',
      url: '/api/v1/catalog/products/p-tidak-ada',
      headers: headers(),
    });

    expect(archived.statusCode).toBe(404);
    expect(missing.statusCode).toBe(404);
  });
});
