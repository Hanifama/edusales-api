import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EmailService } from '../src/modules/email/email.service.js';
import { buildTestApp } from './helpers.js';
import { testEnv } from './helpers.js';

let app: FastifyInstance;

beforeAll(async () => {
  const ctx = await buildTestApp();
  app = ctx.app;
});

afterAll(async () => {
  await app.close();
});

const keyHeaders = () => ({ 'x-notif-key': testEnv.NOTIF_KEY });

describe('POST /api/v1/email/send', () => {
  it('menolak tanpa kunci dan kunci salah', async () => {
    const anonymous = await app.inject({
      method: 'POST',
      url: '/api/v1/email/send',
      payload: { to: 'user@example.com', subject: 'Halo', text: 'Isi' },
    });
    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/email/send',
      headers: { 'x-notif-key': 'salah' },
      payload: { to: 'user@example.com', subject: 'Halo', text: 'Isi' },
    });

    expect(anonymous.statusCode).toBe(401);
    expect(wrong.statusCode).toBe(401);
  });

  it('dev-log 201 saat SMTP belum dikonfigurasi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/email/send',
      headers: keyHeaders(),
      payload: { to: 'user@example.com', subject: 'Kode OTP', text: 'Kode: 123456.' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { messageId: string | null; devLogged: boolean } };
    expect(body.data).toEqual({ messageId: null, devLogged: true });
  });

  it('400 untuk email jelek dan body kosong', async () => {
    const badEmail = await app.inject({
      method: 'POST',
      url: '/api/v1/email/send',
      headers: keyHeaders(),
      payload: { to: 'bukan-email', subject: 'Halo', text: 'Isi' },
    });
    const noBody = await app.inject({
      method: 'POST',
      url: '/api/v1/email/send',
      headers: keyHeaders(),
      payload: { to: 'user@example.com', subject: 'Halo' },
    });

    expect(badEmail.statusCode).toBe(400);
    expect(noBody.statusCode).toBe(400);
  });
});

describe('EmailService', () => {
  it('SMTP mati melempar 503 EMAIL_GANGGUAN', async () => {
    const dead = new EmailService({ host: '127.0.0.1', port: 9 });

    await expect(dead.sendOtpEmail('user@example.com', '123456')).rejects.toMatchObject({
      statusCode: 503,
      code: 'EMAIL_GANGGUAN',
    });
  });
});
