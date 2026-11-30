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

describe('GET /health', () => {
  it('mengembalikan status ok dalam envelope', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ success: true });
    const body = res.json() as { data: { status: string } };
    expect(body.data).toMatchObject({ status: 'ok' });
  });
});

describe('dokumentasi API', () => {
  it('menyajikan openapi.json berisi rute auth', async () => {
    const res = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { paths: Record<string, unknown> };
    expect(body.paths).toHaveProperty('/api/v1/auth/register');
    expect(body.paths).toHaveProperty('/api/v1/auth/login');
    expect(body.paths).toHaveProperty('/api/v1/auth/me');
    expect(body.paths).toHaveProperty('/api/v1/auth/google');
    expect(body.paths).toHaveProperty('/api/v1/auth/verify-otp');
    expect(body.paths).toHaveProperty('/api/v1/auth/resend-otp');
    expect(body.paths).toHaveProperty('/api/v1/auth/forgot-password');
    expect(body.paths).toHaveProperty('/api/v1/auth/verify-reset-otp');
    expect(body.paths).toHaveProperty('/api/v1/auth/reset-password');
    expect(body.paths).toHaveProperty('/api/v1/auth/phone');
    expect(body.paths).toHaveProperty('/api/v1/auth/forgot-password');
    expect(body.paths).toHaveProperty('/api/v1/auth/verify-reset-otp');
    expect(body.paths).toHaveProperty('/api/v1/auth/reset-password');
    expect(body.paths).toHaveProperty('/api/v1/admin/roles');
    expect(body.paths).toHaveProperty('/api/v1/admin/users/{userId}/roles');
    expect(body.paths).toHaveProperty('/api/v1/account/profile');
    expect(body.paths).toHaveProperty('/api/v1/account/change-password');
    expect(body.paths).toHaveProperty('/api/v1/account/notification-prefs');
  });

  it('mengalihkan /docs ke Scalar UI', async () => {
    const redirect = await app.inject({ method: 'GET', url: '/docs' });
    expect(redirect.statusCode).toBe(301);
    expect(redirect.headers.location).toContain('/docs/');

    const res = await app.inject({ method: 'GET', url: '/docs/' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
  });
});
