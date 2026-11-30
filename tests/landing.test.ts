import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp } from './helpers.js';

let app: FastifyInstance;

beforeAll(async () => {
  const ctx = await buildTestApp();
  app = ctx.app;
});

afterAll(async () => {
  await app.close();
});

describe('GET /', () => {
  it('menyajikan landing page HTML', async () => {
    const res = await app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toContain('Edusales API');
    expect(res.body).toContain('/docs');
    expect(res.body).toContain('/openapi.json');
    expect(res.body).not.toContain('Mulai Cepat');
    expect(res.body).not.toContain('copySnippet');
  });
});
