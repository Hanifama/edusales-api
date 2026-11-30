import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  InMemoryEmailNotifier,
  InMemoryWhatsappNotifier,
} from '../src/modules/auth/auth.notif.js';
import { buildOtpTestContext, emailOtpOptions } from './helpers.js';

let app: FastifyInstance;
let notifier: InMemoryWhatsappNotifier;
let emailNotifier: InMemoryEmailNotifier;

beforeAll(async () => {
  // Konteks utama menyalakan kanal email agar jalur email tetap teruji.
  const ctx = await buildOtpTestContext(emailOtpOptions);
  app = ctx.app;
  notifier = ctx.notifier;
  emailNotifier = ctx.emailNotifier;
});

afterAll(async () => {
  await app.close();
});

async function registerWithPhone(email: string, phone = '0812-3456-7890') {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      name: 'Otp User',
      email,
      username: email.split('@')[0] ?? 'otp_user',
      password: 'password123',
      phone,
    },
  });
  const body = res.json() as {
    data: {
      user: { user_id: string; phoneVerified: boolean };
      token: string | null;
    };
  };
  return body.data;
}

describe('POST /api/v1/auth/register dengan HP', () => {
  it('tidak memberi token dan mengirim OTP ke WA', async () => {
    const before = notifier.outbox.length;
    const body = await registerWithPhone('otp1@example.com', '0812-0000-0001');

    expect(body.token).toBeNull();
    expect(body.user.phoneVerified).toBe(false);
    expect(notifier.outbox.length).toBe(before + 1);
    const sent = notifier.outbox[notifier.outbox.length - 1];
    expect(sent?.toPhone).toBe('081200000001');
    expect(sent?.code).toMatch(/^\d{6}$/);
  });

  it('menolak register tanpa HP dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { name: 'Tanpa HP', email: 'nohp@example.com', username: 'nohp_user', password: 'password123' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('menolak nomor HP tidak valid dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Otp User',
        email: 'otphp@example.com',
        username: 'otphp_user',
        password: 'password123',
        phone: '123',
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('menolak nomor HP duplikat dengan 409', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Dup User',
        email: 'otpdup@example.com',
        username: 'otpdup_user',
        password: 'password123',
        phone: '0812-0000-0001',
      },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'CONFLICT' });
  });
});

describe('POST /api/v1/auth/login dengan HP belum verifikasi', () => {
  it('menolak dengan 403 PHONE_NOT_VERIFIED', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'otp1@example.com', password: 'password123' },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'PHONE_NOT_VERIFIED' });
  });
});

describe('POST /api/v1/auth/verify-otp', () => {
  it('verifikasi sukses memberi token dan membuka login', async () => {
    const code = notifier.outbox[notifier.outbox.length - 1]?.code ?? '';
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      payload: { phone: '0812-0000-0001', code },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { token: unknown; user: { phoneVerified: boolean } } };
    expect(typeof body.data.token).toBe('string');
    expect(body.data.user.phoneVerified).toBe(true);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'otp1@example.com', password: 'password123' },
    });
    expect(login.statusCode).toBe(200);
  });

  it('menolak kode salah dengan 401', async () => {
    await registerWithPhone('otp2@example.com', '0812-0000-0002');
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      payload: { phone: '0812-0000-0002', code: '000000' },
    });

    expect(res.statusCode).toBe(401);
  });

  it('menolak kode bekas pakai dengan 401', async () => {
    const code = notifier.outbox[notifier.outbox.length - 1]?.code ?? '';
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      payload: { phone: '0812-0000-0002', code },
    });
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      payload: { phone: '0812-0000-0002', code },
    });

    expect(replay.statusCode).toBe(401);
  });

  it('menolak email tak terdaftar dengan 404', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      payload: { phone: '0899-0000-0111', code: '123456' },
    });

    expect(res.statusCode).toBe(404);
  });

  it('menolak kode bukan 6 digit dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      payload: { phone: '0812-0000-0002', code: '123' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('bisa login dengan nomor HP setelah terverifikasi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: '0812-0000-0001', password: 'password123' },
    });

    expect(res.statusCode).toBe(200);
  });
});

describe('POST /api/v1/auth/resend-otp', () => {
  it('menolak kirim ulang dalam cooldown dengan 429', async () => {
    await registerWithPhone('otp3@example.com', '0812-0000-0003');
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/resend-otp',
      payload: { phone: '0812-0000-0003' },
    });

    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  it('mengembalikan 404 untuk email tak terdaftar', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/resend-otp',
      payload: { phone: '0899-0000-0222' },
    });

    expect(res.statusCode).toBe(404);
  });

  it('tidak mengirim apa pun untuk nomor yang sudah terverifikasi', async () => {
    const before = notifier.outbox.length;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/resend-otp',
      payload: { phone: '0812-0000-0001' },
    });

    expect(res.statusCode).toBe(200);
    expect(notifier.outbox.length).toBe(before);
  });

  it('menolak nomor HP tidak valid dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/resend-otp',
      payload: { phone: '123' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('OTP kedaluwarsa dan batas percobaan', () => {
  it('menolak kode kedaluwarsa dengan 410', async () => {
    const ctx = await buildOtpTestContext({ ttlMinutes: 0, resendCooldownSeconds: 0, maxAttempts: 5 });
    try {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          name: 'Expired User',
          email: 'expired@example.com',
          username: 'expired_user',
          password: 'password123',
          phone: '081234567890',
        },
      });
      const code = ctx.notifier.outbox[0]?.code ?? '';
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-otp',
        payload: { phone: '0812-3456-7890', code },
      });

      expect(res.statusCode).toBe(410);
      expect(res.json()).toMatchObject({ code: 'OTP_EXPIRED' });
    } finally {
      await ctx.app.close();
    }
  });

  it('mengunci setelah salah berulang dengan 429', async () => {
    const ctx = await buildOtpTestContext({
      ttlMinutes: 10,
      resendCooldownSeconds: 0,
      maxAttempts: 2,
    });
    try {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          name: 'Lock User',
          email: 'lock@example.com',
          username: 'lock_user',
          password: 'password123',
          phone: '081234567890',
        },
      });
      const first = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-otp',
        payload: { phone: '0812-3456-7890', code: '000001' },
      });
      expect(first.statusCode).toBe(401);

      const second = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-otp',
        payload: { phone: '0812-3456-7890', code: '000002' },
      });
      expect(second.statusCode).toBe(429);
      expect(second.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    } finally {
      await ctx.app.close();
    }
  });

  it('resend sukses setelah cooldown dengan opsi tanpa cooldown', async () => {
    const ctx = await buildOtpTestContext({
      ttlMinutes: 10,
      resendCooldownSeconds: 0,
      maxAttempts: 5,
    });
    try {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          name: 'Resend User',
          email: 'resend@example.com',
          username: 'resend_user',
          password: 'password123',
          phone: '081234567890',
        },
      });
      const firstCode = ctx.notifier.outbox[0]?.code ?? '';
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/resend-otp',
        payload: { phone: '0812-3456-7890' },
      });

      expect(res.statusCode).toBe(200);
      expect(ctx.notifier.outbox.length).toBe(2);
      const secondCode = ctx.notifier.outbox[1]?.code ?? '';
      expect(secondCode).not.toBe(firstCode);

      const oldCode = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-otp',
        payload: { phone: '0812-3456-7890', code: firstCode },
      });
      expect(oldCode.statusCode).toBe(401);

      const newCode = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-otp',
        payload: { phone: '0812-3456-7890', code: secondCode },
      });
      expect(newCode.statusCode).toBe(200);
    } finally {
      await ctx.app.close();
    }
  });
});

describe('POST /api/v1/auth/phone', () => {
  it('user Google bisa daftar HP lalu verifikasi', async () => {
    const google = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'google-token-baru' },
    });
    const googleBody = (google.json() as { data: { token: string } }).data;

    const submit = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/phone',
      headers: { authorization: `Bearer ${googleBody.token}` },
      payload: { phone: '0812-0000-0009' },
    });
    expect(submit.statusCode).toBe(200);

    const code = notifier.outbox[notifier.outbox.length - 1]?.code ?? '';
    const verify = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      payload: { phone: '0812-0000-0009', code },
    });
    expect(verify.statusCode).toBe(200);
    const verifyBody = verify.json() as { data: { user: { phoneVerified: boolean } } };
    expect(verifyBody.data.user.phoneVerified).toBe(true);
  });

  it('menolak tanpa token dengan 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/phone',
      payload: { phone: '0812-0000-0010' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('menolak nomor milik user lain dengan 409', async () => {
    const google = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'google-token-link' },
    });
    const googleBody = (google.json() as { data: { token: string } }).data;

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/phone',
      headers: { authorization: `Bearer ${googleBody.token}` },
      payload: { phone: '0812-0000-0001' },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'CONFLICT' });
  });

  it('menolak bila HP sudah terverifikasi dengan 409', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'otp1@example.com', password: 'password123' },
    });
    const loginBody = (login.json() as { data: { token: string } }).data;

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/phone',
      headers: { authorization: `Bearer ${loginBody.token}` },
      payload: { phone: '0812-0000-0010' },
    });

    expect(res.statusCode).toBe(409);
  });

  it('menolak HP invalid dengan 400', async () => {
    const google = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'google-token-link' },
    });
    const googleBody = (google.json() as { data: { token: string } }).data;

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/phone',
      headers: { authorization: `Bearer ${googleBody.token}` },
      payload: { phone: '123' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('menolak submit ulang dalam cooldown dengan 429', async () => {
    const google = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'google-token-link' },
    });
    const googleBody = (google.json() as { data: { token: string } }).data;
    const headers = { authorization: `Bearer ${googleBody.token}` };

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/phone',
      headers,
      payload: { phone: '0812-0000-0011' },
    });
    expect(first.statusCode).toBe(200);

    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/phone',
      headers,
      payload: { phone: '0812-0000-0012' },
    });
    expect(second.statusCode).toBe(429);
    expect(second.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });
});

describe('POST /api/v1/auth/forgot-password', () => {
  it('mengirim OTP ke nomor WA terdaftar', async () => {
    const before = notifier.outbox.length;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: '0812-0000-0002' },
    });

    expect(res.statusCode).toBe(200);
    expect(notifier.outbox.length).toBe(before + 1);
    expect(notifier.outbox[notifier.outbox.length - 1]?.toPhone).toBe('081200000002');
  });

  it('menerima identifier nomor HP', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: '0812-0000-0003' },
    });

    expect(res.statusCode).toBe(200);
  });

  it('mengembalikan 404 untuk identifier tak dikenal', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: 'tidakada@example.com' },
    });

    expect(res.statusCode).toBe(404);
  });

  it('menolak akun Google dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: 'gnew@example.com' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('menolak identifier tidak valid dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: 'bukan-identifier' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('menolak dalam cooldown dengan 429', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: 'otp2@example.com' },
    });

    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });
});

describe('POST /api/v1/auth/verify-reset-otp + reset-password', () => {
  const email = 'resetflow@example.com';
  const phone = '0812-0000-0101';
  let resetToken = '';

  it('alir penuh: minta, verifikasi, setel password baru', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Reset Flow',
        email,
        username: 'reset_flow',
        password: 'password123',
        phone,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: email },
    });
    const code = emailNotifier.outbox[emailNotifier.outbox.length - 1]?.code ?? '';

    const verify = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-reset-otp',
      payload: { identifier: email, code },
    });
    expect(verify.statusCode).toBe(200);
    const verifyBody = verify.json() as { data: { resetToken: string } };
    expect(verifyBody.data.resetToken.split('.')).toHaveLength(3);
    resetToken = verifyBody.data.resetToken;

    const reset = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: { token: resetToken, newPassword: 'password-baru-456' },
    });
    expect(reset.statusCode).toBe(200);

    const loginNew = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: email, password: 'password-baru-456' },
    });
    expect(loginNew.statusCode).toBe(200);

    const loginOld = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: email, password: 'password123' },
    });
    expect(loginOld.statusCode).toBe(401);
  });

  it('menolak kode salah dengan 401', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Reset Wrong',
        email: 'resetwrong@example.com',
        username: 'reset_wrong',
        password: 'password123',
        phone: '0812-0000-0102',
      },
    });
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: 'resetwrong@example.com' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-reset-otp',
      payload: { identifier: 'resetwrong@example.com', code: '000000' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('menolak token reset palsu dengan 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: { token: `${resetToken.slice(0, -2)}xx`, newPassword: 'password-baru-789' },
    });

    expect(res.statusCode).toBe(401);
  });

  it('menolak token login sebagai token reset dengan 401', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: email, password: 'password-baru-456' },
    });
    const loginBody = (login.json() as { data: { token: string } }).data;

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: { token: loginBody.token, newPassword: 'password-baru-789' },
    });

    expect(res.statusCode).toBe(401);
  });

  it('menolak token reset sebagai token login di /me dengan 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${resetToken}` },
    });

    expect(res.statusCode).toBe(401);
  });

  it('menolak identifier tak dikenal dengan 404', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-reset-otp',
      payload: { identifier: 'tidakada@example.com', code: '123456' },
    });

    expect(res.statusCode).toBe(404);
  });

  it('menolak kode kedaluwarsa dengan 410', async () => {
    const ctx = await buildOtpTestContext({
      ttlMinutes: 0,
      resendCooldownSeconds: 0,
      maxAttempts: 5,
      emailEnabled: true,
    });
    try {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          name: 'Reset Expired',
          email: 'resetexpired@example.com',
          username: 'reset_expired',
          password: 'password123',
          phone: '0812-3456-7890',
        },
      });
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/forgot-password',
        payload: { identifier: 'resetexpired@example.com' },
      });
      const code = ctx.emailNotifier.outbox[ctx.emailNotifier.outbox.length - 1]?.code ?? '';
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-reset-otp',
        payload: { identifier: 'resetexpired@example.com', code },
      });

      expect(res.statusCode).toBe(410);
      expect(res.json()).toMatchObject({ code: 'OTP_EXPIRED' });
    } finally {
      await ctx.app.close();
    }
  });
});

describe('OTP dengan identifier email', () => {
  it('verify-otp menerima identifier email', async () => {
    await registerWithPhone('idotp@example.com', '0812-0000-0201');
    const code = notifier.outbox[notifier.outbox.length - 1]?.code ?? '';
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-otp',
      payload: { identifier: 'idotp@example.com', code },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { user: { phoneVerified: boolean } } };
    expect(body.data.user.phoneVerified).toBe(true);
  });

  it('resend-otp menerima identifier email', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/resend-otp',
      payload: { identifier: 'idotp@example.com' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: null };
    expect(body.data).toBeNull();
  });

  it('forgot-password mengembalikan kanal dan tujuan tersamar', async () => {
    await registerWithPhone('kanalotp@example.com', '0812-0000-0202');
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: 'kanalotp@example.com' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { channel: string; destination: string } };
    expect(body.data).toEqual({ channel: 'email', destination: 'k***@example.com' });
  });

  it('reset-password menerima alias password ala aplikasi', async () => {
    await registerWithPhone('aliasreset@example.com', '0812-0000-0203');
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: 'aliasreset@example.com' },
    });
    const code = emailNotifier.outbox[emailNotifier.outbox.length - 1]?.code ?? '';
    const verify = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-reset-otp',
      payload: { identifier: 'aliasreset@example.com', code },
    });
    const resetToken = (verify.json() as { data: { resetToken: string } }).data.resetToken;

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: { token: resetToken, password: 'alias-baru-123' },
    });
    expect(res.statusCode).toBe(200);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'aliasreset@example.com', password: 'alias-baru-123' },
    });
    expect(login.statusCode).toBe(200);
  });
});

describe('Daftar ulang kontak belum terverifikasi', () => {
  it('mengirim ulang OTP dengan 200 tanpa cooldown', async () => {
    const ctx = await buildOtpTestContext({ ttlMinutes: 10, resendCooldownSeconds: 0, maxAttempts: 5 });
    try {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          name: 'Ulangi Diri',
          email: 'ulangi@example.com',
          username: 'ulangi_diri',
          password: 'password123',
          phone: '0812-0000-0301',
        },
      });
      const before = ctx.notifier.outbox.length;
      const full = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          name: 'Ulangi Diri',
          email: 'ulangi@example.com',
          username: 'ulangi_diri',
          password: 'password123',
          phone: '0812-0000-0301',
        },
      });
      const lean = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register/identifier',
        payload: { identifier: '0812-0000-0301', password: 'password123' },
      });

      expect(full.statusCode).toBe(200);
      expect(lean.statusCode).toBe(200);
      expect(ctx.notifier.outbox.length).toBe(before + 2);
    } finally {
      await ctx.app.close();
    }
  });
});

describe('OTP email pendaftar email-only', () => {
  it('register menahan token dan mengirim OTP ke email', async () => {
    const before = emailNotifier.outbox.length;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/identifier',
      payload: { identifier: 'otpemail@example.com', password: 'password123' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { token: string | null } };
    expect(body.data.token).toBeNull();
    expect(emailNotifier.outbox.length).toBe(before + 1);
    const sent = emailNotifier.outbox[emailNotifier.outbox.length - 1];
    expect(sent?.toEmail).toBe('otpemail@example.com');
    expect(sent?.code).toMatch(/^\d{6}$/);
  });

  it('verify-email-otp salah 401 lalu benar memberi token', async () => {
    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email-otp',
      payload: { identifier: 'otpemail@example.com', code: '000000' },
    });
    expect(wrong.statusCode).toBe(401);

    const code = emailNotifier.outbox[emailNotifier.outbox.length - 1]?.code ?? '';
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email-otp',
      payload: { identifier: 'otpemail@example.com', code },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { token: string | null; user: { needsPhone: boolean } };
    };
    expect(typeof body.data.token).toBe('string');
    expect(body.data.user.needsPhone).toBe(true);
  });

  it('verify-email-otp menolak identifier HP dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email-otp',
      payload: { identifier: '0812-0000-0001', code: '123456' },
    });

    expect(res.statusCode).toBe(400);
  });

  it('resend-otp pendaftar email mengirim ulang via email', async () => {
    const ctx = await buildOtpTestContext({
      ttlMinutes: 10,
      resendCooldownSeconds: 0,
      maxAttempts: 5,
      emailEnabled: true,
    });
    try {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register/identifier',
        payload: { identifier: 'resendemail2@example.com', password: 'password123' },
      });
      const before = ctx.emailNotifier.outbox.length;
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/resend-otp',
        payload: { identifier: 'resendemail2@example.com' },
      });

      expect(res.statusCode).toBe(200);
      expect(ctx.emailNotifier.outbox.length).toBe(before + 1);
    } finally {
      await ctx.app.close();
    }
  });
});

describe('Lupa password dua kanal', () => {
  it('identifier email memakai kanal email tersamar', async () => {
    await registerWithPhone('lupamail@example.com', '0812-0000-0401');
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: 'lupamail@example.com' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { channel: string; destination: string } };
    expect(body.data).toEqual({ channel: 'email', destination: 'l***@example.com' });
    const sent = emailNotifier.outbox[emailNotifier.outbox.length - 1];
    expect(sent?.toEmail).toBe('lupamail@example.com');
  });

  it('identifier HP memakai kanal WhatsApp tersamar', async () => {
    await registerWithPhone('lupawa@example.com', '0812-0000-0402');
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { identifier: '0812-0000-0402' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { channel: string; destination: string } };
    expect(body.data).toEqual({ channel: 'whatsapp', destination: '0812••••••02' });
  });

  it('reset via OTP email sampai login password baru', async () => {
    const code = emailNotifier.outbox[emailNotifier.outbox.length - 1]?.code ?? '';
    const verify = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-reset-otp',
      payload: { identifier: 'lupamail@example.com', code },
    });
    expect(verify.statusCode).toBe(200);
    const resetToken = (verify.json() as { data: { resetToken: string } }).data.resetToken;

    const reset = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: { token: resetToken, password: 'baru-lewat-email-1' },
    });
    expect(reset.statusCode).toBe(200);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'lupamail@example.com', password: 'baru-lewat-email-1' },
    });
    expect(login.statusCode).toBe(200);
  });
});

describe('Kanal OTP email nonaktif (default)', () => {
  it('register identifier email ditolak 400 EMAIL_OTP_DISABLED', async () => {
    const ctx = await buildOtpTestContext();
    try {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register/identifier',
        payload: { identifier: 'matiemail@example.com', password: 'password123' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'EMAIL_OTP_DISABLED' });
      expect(ctx.emailNotifier.outbox).toHaveLength(0);
      // Daftar ulang HP yang sama tetap 201: user gagal tadi tidak tercipta.
      const retry = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          name: 'Mati Email',
          email: 'matiemail@example.com',
          username: 'mati_email',
          password: 'password123',
          phone: '0812-0000-0501',
        },
      });
      expect(retry.statusCode).toBe(201);
    } finally {
      await ctx.app.close();
    }
  });

  it('verify-email-otp ditolak 400 EMAIL_OTP_DISABLED', async () => {
    const ctx = await buildOtpTestContext();
    try {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-email-otp',
        payload: { identifier: 'matiemail@example.com', code: '123456' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'EMAIL_OTP_DISABLED' });
    } finally {
      await ctx.app.close();
    }
  });

  it('forgot-password identifier email ditolak 400 EMAIL_OTP_DISABLED', async () => {
    const ctx = await buildOtpTestContext();
    try {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          name: 'Lupa Mati',
          email: 'lupamati@example.com',
          username: 'lupa_mati',
          password: 'password123',
          phone: '0812-0000-0502',
        },
      });
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/forgot-password',
        payload: { identifier: 'lupamati@example.com' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'EMAIL_OTP_DISABLED' });
    } finally {
      await ctx.app.close();
    }
  });

  it('alur WhatsApp tetap jalan saat kanal email mati', async () => {
    const ctx = await buildOtpTestContext();
    try {
      const before = ctx.notifier.outbox.length;
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register/identifier',
        payload: { identifier: '0812-0000-0503', password: 'password123' },
      });

      expect(res.statusCode).toBe(201);
      expect(ctx.notifier.outbox.length).toBe(before + 1);
      expect(ctx.emailNotifier.outbox).toHaveLength(0);
    } finally {
      await ctx.app.close();
    }
  });
});
