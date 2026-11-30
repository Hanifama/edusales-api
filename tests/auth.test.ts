import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, emailOtpOptions, registerVerifiedUser } from './helpers.js';

let app: FastifyInstance;

beforeAll(async () => {
  const ctx = await buildTestApp(emailOtpOptions);
  app = ctx.app;
  await registerVerifiedUser(app, ctx.notifier, {
    name: 'Rizky Ramadhan',
    email: 'rizky.ramadhan@example.com',
    username: 'rizky_ramadhan',
    password: 'password123',
    phone: '0812-3456-7890',
  });
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/v1/auth/register', () => {
  it('berhasil registrasi dan mengirim OTP', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Dimas Prasetyo',
        email: 'dimas@example.com',
        username: 'dimas_prasetyo',
        password: 'password123',
        phone: '0812-7777-0001',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { user: Record<string, unknown>; token: string | null } };
    expect(body.data.user).toMatchObject({
      name: 'Dimas Prasetyo',
      email: 'dimas@example.com',
      username: 'dimas_prasetyo',
    });
    expect(body.data.user).not.toHaveProperty('passwordHash');
    expect(body.data.token).toBeNull();
  });

  it('menolak email duplikat dengan 409', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Rizky Lagi',
        email: 'rizky.ramadhan@example.com',
        username: 'rizky_lagi',
        password: 'password123',
        phone: '0812-7777-0002',
      },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'CONFLICT' });
  });

  it('menolak password pendek dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Ani',
        email: 'ani@example.com',
        username: 'ani_user',
        password: '123',
        phone: '0812-7777-0003',
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      success: false,
      code: 'VALIDATION_ERROR',
      errors: { password: expect.any(Array) },
    });
  });

  it('menolak username duplikat dengan 409', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Dup User',
        email: 'dupuser@example.com',
        username: 'rizky_ramadhan',
        password: 'password123',
        phone: '0812-7777-0004',
      },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'CONFLICT' });
  });

  it('menolak username tidak valid dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Bad User',
        email: 'baduser@example.com',
        username: 'ab',
        password: 'password123',
        phone: '0812-7777-0005',
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      code: 'VALIDATION_ERROR',
      errors: { username: expect.any(Array) },
    });
  });
});

describe('POST /api/v1/auth/login', () => {
  it('berhasil login dengan kredensial benar', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'rizky.ramadhan@example.com', password: 'password123' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { token: string } };
    expect(typeof body.data.token).toBe('string');
  });

  it('menolak password salah dengan 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'rizky.ramadhan@example.com', password: 'salah-banget' },
    });

    expect(res.statusCode).toBe(401);
  });

  it('menolak identifier tidak valid dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'bukan-identifier', password: 'password123' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('GET /api/v1/auth/me', () => {
  it('mengembalikan profil saat token valid', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'rizky.ramadhan@example.com', password: 'password123' },
    });
    const { token } = (login.json() as { data: { token: string } }).data;

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: unknown };
    expect(body.data).toMatchObject({ user: { email: 'rizky.ramadhan@example.com' } });
  });

  it('menolak tanpa token dengan 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(res.statusCode).toBe(401);
  });
});

describe('POST /api/v1/auth/google', () => {
  it('membuat user baru saat token Google valid', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'google-token-baru' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { user: { email: string; name: string }; token: string } };
    expect(body.data.user).toMatchObject({ email: 'gnew@example.com', name: 'G New' });
    expect(typeof body.data.token).toBe('string');
  });

  it('memakai user yang sama saat login Google berulang', async () => {
    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'google-token-baru' },
    });
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'google-token-baru' },
    });

    expect(second.statusCode).toBe(200);
    const firstBody = first.json() as { data: { user: { user_id: string } } };
    const secondBody = second.json() as { data: { user: { user_id: string } } };
    expect(secondBody.data.user.user_id).toBe(firstBody.data.user.user_id);
  });

  it('menautkan ke user email yang sudah terdaftar password', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Link Me',
        email: 'linkme@example.com',
        username: 'linkme_user',
        password: 'password123',
        phone: '0812-0000-0100',
      },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'google-token-link' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { user: { email: string } } };
    expect(body.data.user.email).toBe('linkme@example.com');
  });

  it('menolak token Google tidak valid dengan 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'token-salah' },
    });

    expect(res.statusCode).toBe(401);
  });

  it('menolak tanpa idToken dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: {},
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('POST /api/v1/auth/register/identifier', () => {
  it('pendaftar HP tanpa token sampai OTP terverifikasi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/identifier',
      payload: { identifier: '0812-8888-0001', password: 'password123' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: {
        user: { username: string; phone: string; phoneVerified: boolean; needsPhone: boolean };
        token: string | null;
      };
    };
    expect(body.data.token).toBeNull();
    expect(body.data.user.phone).toBe('081288880001');
    expect(body.data.user.phoneVerified).toBe(false);
    expect(body.data.user.needsPhone).toBe(true);
    expect(body.data.user.username).toMatch(/^user_081288880001/);
  });

  it('pendaftar email tanpa token sampai OTP email terverifikasi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/identifier',
      payload: { identifier: 'sinta.maharani@example.com', password: 'password123' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: {
        user: { name: string; phone: string | null; phoneVerified: boolean; needsPhone: boolean };
        token: string | null;
      };
    };
    expect(body.data.token).toBeNull();
    expect(body.data.user.name).toBe('Sinta Maharani');
    expect(body.data.user.phone).toBeNull();
    expect(body.data.user.phoneVerified).toBe(false);
    expect(body.data.user.needsPhone).toBe(true);
  });

  it('daftar ulang selagi cooldown ditolak 429', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/identifier',
      payload: { identifier: '0812-8888-0001', password: 'password123' },
    });

    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  it('menolak HP terverifikasi dan identifier tidak valid', async () => {
    const taken = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/identifier',
      payload: { identifier: '0812-3456-7890', password: 'password123' },
    });
    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/identifier',
      payload: { identifier: 'bukan-identifier', password: 'password123' },
    });

    expect(taken.statusCode).toBe(409);
    expect(invalid.statusCode).toBe(400);
  });
});

describe('POST /api/v1/auth/refresh', () => {
  it('menolak tanpa token dengan 401', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh' });

    expect(res.statusCode).toBe(401);
  });

  it('menerbitkan token baru yang berlaku untuk /me', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'rizky.ramadhan@example.com', password: 'password123' },
    });
    const oldToken = (login.json() as { data: { token: string } }).data.token;

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { authorization: `Bearer ${oldToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { user: { email: string }; token: string } };
    expect(body.data.user.email).toBe('rizky.ramadhan@example.com');

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${body.data.token}` },
    });
    expect(me.statusCode).toBe(200);
  });
});
