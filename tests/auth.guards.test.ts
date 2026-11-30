import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jwtPlugin } from '../src/plugins/jwt.js';

let app: FastifyInstance;

const JWT_SECRET = 'kunci-testing-yang-cukup-panjang-12345';

beforeAll(async () => {
  app = Fastify({ logger: false });
  await app.register(jwtPlugin, { secret: JWT_SECRET, expiresIn: '1h' });
  app.get('/hanya-hrd', { onRequest: [app.requireRoles('hrd', 'mis_admin')] }, async () => ({
    ok: true,
  }));
});

afterAll(async () => {
  await app.close();
});

function tokenFor(roles: string[]): string {
  return app.jwt.sign({ sub: 'user-1', email: 'u@example.com', roles });
}

describe('requireRoles', () => {
  it('mengizinkan token dengan salah satu role yang cocok', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/hanya-hrd',
      headers: { authorization: `Bearer ${tokenFor(['hrd'])}` },
    });
    expect(res.statusCode).toBe(200);
  });

  it('mengizinkan bila salah satu dari banyak role cocok', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/hanya-hrd',
      headers: { authorization: `Bearer ${tokenFor(['finance', 'mis_admin'])}` },
    });
    expect(res.statusCode).toBe(200);
  });

  it('menolak role yang tidak diizinkan dengan 403', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/hanya-hrd',
      headers: { authorization: `Bearer ${tokenFor(['sales_fl'])}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('menolak tanpa token dengan 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/hanya-hrd' });
    expect(res.statusCode).toBe(401);
  });
});
