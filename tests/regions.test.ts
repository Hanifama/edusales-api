import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryRegionRepository } from '../src/modules/regions/regions.repository.js';
import { buildRegionTestContext, makeRegion } from './helpers.js';

let app: FastifyInstance;
let regionRepository: InMemoryRegionRepository;

beforeAll(async () => {
  const ctx = await buildRegionTestContext();
  app = ctx.app;
  regionRepository = ctx.regionRepository;

  regionRepository.seedRegion(makeRegion({ slug: 'jakarta', name: 'Jakarta', sortOrder: 1 }));
  regionRepository.seedRegion(
    makeRegion({ slug: 'bogor-depok', name: 'Bogor dan Depok', sortOrder: 2 }),
  );
  regionRepository.seedRegion(makeRegion({ slug: 'lama', name: 'Lama', isActive: false }));
});

afterAll(async () => {
  await app.close();
});

describe('GET /api/v1/regions', () => {
  it('publik tanpa token, hanya wilayah aktif terurut value/label', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/regions' });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { value: string; label: string }[] };
    expect(body.data).toEqual([
      { value: 'jakarta', label: 'Jakarta' },
      { value: 'bogor-depok', label: 'Bogor dan Depok' },
    ]);
  });
});
