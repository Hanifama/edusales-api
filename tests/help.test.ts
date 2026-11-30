import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryHelpRepository } from '../src/modules/help/help.repository.js';
import { buildHelpMaterialTestContext, makeHelpEntry } from './helpers.js';

let app: FastifyInstance;
let helpRepository: InMemoryHelpRepository;

beforeAll(async () => {
  const ctx = await buildHelpMaterialTestContext();
  app = ctx.app;
  helpRepository = ctx.helpRepository;

  helpRepository.seedEntry(
    makeHelpEntry({
      id: 'h-1',
      channels: ['FL', 'HY'],
      category: 'visit',
      type: 'guide',
      question: 'Cara mencatat kunjungan',
      answer: null,
      steps: ['Buka Beranda lalu ketuk Tambah Kunjungan.'],
      sortOrder: 1,
    }),
  );
  helpRepository.seedEntry(
    makeHelpEntry({
      id: 'h-2',
      channels: ['FL', 'HY'],
      category: 'sale',
      type: 'faq',
      question: 'Mengapa penjualan belum masuk total?',
      answer: 'Hanya yang Tervalidasi dihitung.',
      steps: null,
      sortOrder: 2,
    }),
  );
  helpRepository.seedEntry(
    makeHelpEntry({
      id: 'ol-1',
      channels: ['OL', 'HY'],
      category: 'activity',
      type: 'guide',
      question: 'Cara mengajukan aktivitas online',
      answer: null,
      steps: ['Buka tab Aktivitas lalu ketuk Tambah Aktivitas.'],
      sortOrder: 3,
    }),
  );
  helpRepository.seedEntry(
    makeHelpEntry({
      id: 'h-off',
      question: 'Entri nonaktif tidak tampil',
      sortOrder: 4,
      isActive: false,
    }),
  );
});

afterAll(async () => {
  await app.close();
});

describe('GET /api/v1/help', () => {
  it('terbuka tanpa login dan mengembalikan semua entri', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/help' });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { entry_id: string }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(3);
    expect(body.data.map((item) => item.entry_id)).toEqual(['h-1', 'h-2', 'ol-1']);
  });

  it('menyaring channel', async () => {
    const fl = await app.inject({ method: 'GET', url: '/api/v1/help?channel=FL' });
    const ol = await app.inject({ method: 'GET', url: '/api/v1/help?channel=OL' });
    const hy = await app.inject({ method: 'GET', url: '/api/v1/help?channel=HY' });

    const flBody = fl.json() as { data: { entry_id: string }[] };
    const olBody = ol.json() as { data: { entry_id: string }[] };
    const hyBody = hy.json() as { pagination: { total_items: number } };
    expect(flBody.data.map((item) => item.entry_id)).toEqual(['h-1', 'h-2']);
    expect(olBody.data.map((item) => item.entry_id)).toEqual(['ol-1']);
    expect(hyBody.pagination.total_items).toBe(3);
  });

  it('menyaring kategori dan pencarian', async () => {
    const byCategory = await app.inject({
      method: 'GET',
      url: '/api/v1/help?category=sale',
    });
    const byQuery = await app.inject({
      method: 'GET',
      url: '/api/v1/help?q=kunjungan',
    });

    const categoryBody = byCategory.json() as { data: { entry_id: string }[] };
    expect(categoryBody.data.map((item) => item.entry_id)).toEqual(['h-2']);
    const queryBody = byQuery.json() as { data: { entry_id: string }[] };
    expect(queryBody.data.map((item) => item.entry_id)).toEqual(['h-1']);
  });

  it('mencari label tipe faq/panduan dan menyembunyikan nonaktif', async () => {
    const faq = await app.inject({ method: 'GET', url: '/api/v1/help?q=faq' });
    const panduan = await app.inject({ method: 'GET', url: '/api/v1/help?q=panduan' });

    const faqBody = faq.json() as { data: { entry_id: string }[] };
    const panduanBody = panduan.json() as { data: { entry_id: string }[] };
    expect(faqBody.data.map((item) => item.entry_id)).toEqual(['h-2']);
    expect(panduanBody.data.map((item) => item.entry_id)).toEqual(['h-1', 'ol-1']);

    const all = await app.inject({ method: 'GET', url: '/api/v1/help' });
    const allBody = all.json() as { data: { entry_id: string }[] };
    expect(allBody.data.map((item) => item.entry_id)).not.toContain('h-off');
  });

  it('membagi halaman', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/help?per_page=2&page=2',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { entry_id: string }[];
      pagination: { total_items: number; current_page: number };
    };
    expect(body.data.map((item) => item.entry_id)).toEqual(['ol-1']);
    expect(body.pagination.total_items).toBe(3);
    expect(body.pagination.current_page).toBe(2);
  });
});
