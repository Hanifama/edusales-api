import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryAccountRepository } from '../src/modules/account/account.repository.js';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import { buildAccountTestContext, makeSalesProfile, registerVerifiedUser } from './helpers.js';

let app: FastifyInstance;
let accountRepository: InMemoryAccountRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let token = '';
let userId = '';
let hrdToken = '';

beforeAll(async () => {
  const ctx = await buildAccountTestContext();
  app = ctx.app;
  accountRepository = ctx.accountRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const rizky = await registerVerifiedUser(app, notifier, {
    name: 'Rizky Ramadhan',
    email: 'rizky.ramadhan@example.com',
    username: 'rizky_ramadhan',
    password: 'password123',
    phone: '0812-3456-7890',
  });
  userId = rizky.userId;
  token = rizky.token;
  accountRepository.seedSalesProfile(makeSalesProfile(userId));

  const hrd = await registerVerifiedUser(app, notifier, {
    name: 'HRD Profil',
    email: 'hrdprofil@example.com',
    username: 'hrd_profil',
    password: 'password123',
    phone: '0812-1000-0099',
  });
  roleRepository.seedUserRole(hrd.userId, 'hrd');
  const hrdLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier: 'hrdprofil@example.com', password: 'password123' },
  });
  hrdToken = (hrdLogin.json() as { data: { token: string } }).data.token;
});

afterAll(async () => {
  await app.close();
});

const authHeaders = () => ({ authorization: `Bearer ${token}` });

async function registerFreshUser(email: string, phone: string): Promise<{ userId: string; token: string }> {
  return registerVerifiedUser(app, notifier, {
    name: 'Tanpa Profil',
    email,
    username: (email.split('@')[0] ?? 'fresh').replace(/[^a-z0-9_]/g, '_'),
    password: 'password123',
    phone,
  });
}

describe('GET /api/v1/account/profile', () => {
  it('menolak tanpa token dengan 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/account/profile' });
    expect(res.statusCode).toBe(401);
  });

  it('mengembalikan profil sales lengkap tanpa pending', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { profile: Record<string, unknown>; pendingRequest: unknown };
    };
    expect(body.data.profile).toMatchObject({
      userId,
      salesCode: 'EDU-000123',
      channel: 'FL',
      status: 'active',
      address: 'Jl. Merdeka No. 123, Jakarta',
    });
    expect(body.data.pendingRequest).toBeNull();
  });

  it('mengembalikan 404 bila user belum punya profil sales', async () => {
    const fresh = await registerFreshUser('noprofile@example.com', '0812-1000-0001');
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/account/profile',
      headers: { authorization: `Bearer ${fresh.token}` },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('PATCH /api/v1/account/profile', () => {
  it('menolak tanpa token dengan 401', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      payload: { clientRequestId: 'req-tanpa-token' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('menolak bila tidak ada perubahan dengan 400', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
      payload: { clientRequestId: 'req-kosong' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('menolak nomor HP tidak valid dengan 400', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
      payload: {
        clientRequestId: 'req-hp-salah',
        contact: { email: 'rizky.baru@example.com', phone: '123' },
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      code: 'VALIDATION_ERROR',
      errors: { 'contact.phone': expect.any(Array) },
    });
  });

  it('menolak nomor rekening tidak valid dengan 400', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
      payload: {
        clientRequestId: 'req-rek-salah',
        bank: { bankName: 'Bank Central Asia', accountNumber: 'abc', accountHolder: 'Rizky' },
      },
    });

    expect(res.statusCode).toBe(400);
  });

  it('mencatat pengajuan kontak + rekening', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
      payload: {
        clientRequestId: 'req-pertama',
        contact: { email: 'rizky.baru@example.com', phone: '0812-3456-7890' },
        bank: {
          bankName: 'Bank Central Asia',
          accountNumber: '1234567890',
          accountHolder: 'Rizky Ramadhan',
        },
        address: 'Jl. Merdeka No. 45, Bandung',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { request: { requestId: string; status: string; contact: unknown; bank: unknown; address: unknown } };
    };
    expect(body.data.request.status).toBe('pending');
    expect(body.data.request.contact).toMatchObject({
      email: 'rizky.baru@example.com',
      phone: '081234567890',
    });
    expect(body.data.request.bank).toMatchObject({ bankName: 'Bank Central Asia' });
    expect(body.data.request.address).toBe('Jl. Merdeka No. 45, Bandung');
  });

  it('idempotent: clientRequestId sama mengembalikan pengajuan yang sama', async () => {
    const first = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
      payload: {
        clientRequestId: 'req-pertama',
        contact: { email: 'beda@example.com', phone: '081298765432' },
      },
    });

    expect(first.statusCode).toBe(200);
    const body = first.json() as { data: { request: { requestId: string } } };

    const profile = await app.inject({
      method: 'GET',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
    });
    const profileBody = profile.json() as { data: { pendingRequest: { requestId: string } } };
    expect(body.data.request.requestId).toBe(profileBody.data.pendingRequest.requestId);
  });

  it('menolak pengajuan baru saat masih ada pending dengan 409', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
      payload: {
        clientRequestId: 'req-kedua',
        contact: { email: 'lain@example.com', phone: '081298765432' },
      },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'CONFLICT' });
  });

  it('profil menampilkan pengajuan pending', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { pendingRequest: { status: string; contact: unknown; bank: unknown } };
    };
    expect(body.data.pendingRequest.status).toBe('pending');
    expect(body.data.pendingRequest.contact).toBeDefined();
    expect(body.data.pendingRequest.bank).toBeDefined();
  });

  it('mengembalikan 404 bila user belum punya profil sales', async () => {
    const fresh = await registerFreshUser('noprofile-patch@example.com', '0812-1000-0002');
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: { authorization: `Bearer ${fresh.token}` },
      payload: {
        clientRequestId: 'req-tanpa-profil',
        contact: { email: 'x@example.com', phone: '081234567890' },
      },
    });

    expect(res.statusCode).toBe(404);
  });
});

describe('GET & PUT /api/v1/account/notification-prefs', () => {
  it('mengembalikan default semua true bila belum pernah disimpan', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/account/notification-prefs',
      headers: authHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: unknown };
    expect(body.data).toEqual({ review: true, revision: true, announcement: true });
  });

  it('menyimpan lalu mengembalikan preferensi baru', async () => {
    const put = await app.inject({
      method: 'PUT',
      url: '/api/v1/account/notification-prefs',
      headers: authHeaders(),
      payload: { review: true, revision: false, announcement: false },
    });

    expect(put.statusCode).toBe(200);
    const putBody = put.json() as { data: unknown };
    expect(putBody.data).toEqual({ review: true, revision: false, announcement: false });

    const get = await app.inject({
      method: 'GET',
      url: '/api/v1/account/notification-prefs',
      headers: authHeaders(),
    });
    const getBody = get.json() as { data: unknown };
    expect(getBody.data).toEqual({ review: true, revision: false, announcement: false });
  });

  it('menolak tanpa token dengan 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/account/notification-prefs' });
    expect(res.statusCode).toBe(401);
  });
});

describe('POST /api/v1/account/change-password', () => {
  it('menolak password lama yang salah dengan 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/account/change-password',
      headers: authHeaders(),
      payload: { currentPassword: 'salah-banget', newPassword: 'password-baru-123' },
    });

    expect(res.statusCode).toBe(401);
  });

  it('menolak password baru yang sama dengan 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/account/change-password',
      headers: authHeaders(),
      payload: { currentPassword: 'password123', newPassword: 'password123' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('menolak akun Google yang belum punya password dengan 400', async () => {
    const google = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'google-token-baru' },
    });
    const googleBody = (google.json() as { data: { token: string } }).data;

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/account/change-password',
      headers: { authorization: `Bearer ${googleBody.token}` },
      payload: { currentPassword: 'apapun123', newPassword: 'password-baru-123' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'PASSWORD_NOT_SET' });
  });

  it('berhasil ganti password dan login lama tidak berlaku', async () => {
    const change = await app.inject({
      method: 'POST',
      url: '/api/v1/account/change-password',
      headers: authHeaders(),
      payload: { currentPassword: 'password123', newPassword: 'password-baru-123' },
    });

    expect(change.statusCode).toBe(200);
    expect(change.json()).toMatchObject({ success: true, message: 'Password berhasil diubah.' });

    const loginNew = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'rizky.ramadhan@example.com', password: 'password-baru-123' },
    });
    expect(loginNew.statusCode).toBe(200);

    const loginOld = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'rizky.ramadhan@example.com', password: 'password123' },
    });
    expect(loginOld.statusCode).toBe(401);
  });

  it('menerima alias current/password ala aplikasi', async () => {
    const fresh = await registerFreshUser('aliasganti@example.com', '0812-1000-0009');
    const change = await app.inject({
      method: 'POST',
      url: '/api/v1/account/change-password',
      headers: { authorization: `Bearer ${fresh.token}` },
      payload: { current: 'password123', password: 'alias-baru-999' },
    });

    expect(change.statusCode).toBe(200);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'aliasganti@example.com', password: 'alias-baru-999' },
    });
    expect(login.statusCode).toBe(200);
  });
});

describe('Login akun ditangguhkan', () => {
  it('menolak login dan refresh dengan 403 ACCOUNT_SUSPENDED', async () => {
    const fresh = await registerFreshUser('tangguh@example.com', '0812-1000-0010');
    accountRepository.seedSalesProfile(makeSalesProfile(fresh.userId, { status: 'suspended' }));

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'tangguh@example.com', password: 'password123' },
    });
    const refresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers: { authorization: `Bearer ${fresh.token}` },
    });

    expect(login.statusCode).toBe(403);
    expect(login.json()).toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
    expect(refresh.statusCode).toBe(403);
    expect(refresh.json()).toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
  });
});

describe('GET /api/v1/account/change-requests', () => {
  const hrdHeaders = () => ({ authorization: `Bearer ${hrdToken}` });

  it('menolak tanpa token dan non-HRD', async () => {
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/account/change-requests' });
    const sales = await app.inject({
      method: 'GET',
      url: '/api/v1/account/change-requests',
      headers: authHeaders(),
    });

    expect(anonymous.statusCode).toBe(401);
    expect(sales.statusCode).toBe(403);
  });

  it('HRD melihat antrean pending', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/account/change-requests',
      headers: hrdHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { status: string; contact: unknown }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBeGreaterThanOrEqual(1);
    expect(body.data.every((item) => item.status === 'pending')).toBe(true);
  });
});

describe('POST /api/v1/account/change-requests/:id/review', () => {
  const hrdHeaders = () => ({ authorization: `Bearer ${hrdToken}` });

  async function pendingRequestId(): Promise<string> {
    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/account/change-requests',
      headers: hrdHeaders(),
    });
    const body = list.json() as { data: { requestId: string }[] };
    return body.data[0]?.requestId ?? '';
  }

  it('approved menerapkan kontak, rekening terverifikasi, dan alamat', async () => {
    const requestId = await pendingRequestId();
    const review = await app.inject({
      method: 'POST',
      url: `/api/v1/account/change-requests/${requestId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'approved', reviewerNote: 'Cocok dengan KTP.' },
    });

    expect(review.statusCode).toBe(200);
    const reviewBody = review.json() as { data: { status: string; reviewerNote: string } };
    expect(reviewBody.data.status).toBe('approved');
    expect(reviewBody.data.reviewerNote).toBe('Cocok dengan KTP.');

    const profile = await app.inject({
      method: 'GET',
      url: '/api/v1/account/profile',
      headers: authHeaders(),
    });
    const profileBody = profile.json() as {
      data: {
        profile: {
          email: string;
          phone: string;
          address: string;
          bank: { bankName: string; verification: string };
        };
        pendingRequest: unknown;
      };
    };
    expect(profileBody.data.profile.email).toBe('rizky.baru@example.com');
    expect(profileBody.data.profile.phone).toBe('081234567890');
    expect(profileBody.data.profile.address).toBe('Jl. Merdeka No. 45, Bandung');
    expect(profileBody.data.profile.bank.bankName).toBe('Bank Central Asia');
    expect(profileBody.data.profile.bank.verification).toBe('verified');
    expect(profileBody.data.pendingRequest).toBeNull();

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'rizky.baru@example.com', password: 'password-baru-123' },
    });
    expect(login.statusCode).toBe(200);

    const repeat = await app.inject({
      method: 'POST',
      url: `/api/v1/account/change-requests/${requestId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'rejected' },
    });
    expect(repeat.statusCode).toBe(409);
  });

  it('rejected menutup pengajuan tanpa mengubah profil', async () => {
    const fresh = await registerFreshUser('tolakprofil@example.com', '0812-1000-0011');
    accountRepository.seedSalesProfile(makeSalesProfile(fresh.userId));
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: { authorization: `Bearer ${fresh.token}` },
      payload: {
        clientRequestId: 'req-tolak-1',
        bank: {
          bankName: 'Bank Asing',
          accountNumber: '999988887777',
          accountHolder: 'Orang Lain',
        },
      },
    });
    const requestId = await pendingRequestId();

    const review = await app.inject({
      method: 'POST',
      url: `/api/v1/account/change-requests/${requestId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'rejected', reviewerNote: 'Nama tidak cocok.' },
    });
    expect(review.statusCode).toBe(200);

    const profile = await app.inject({
      method: 'GET',
      url: '/api/v1/account/profile',
      headers: { authorization: `Bearer ${fresh.token}` },
    });
    const profileBody = profile.json() as {
      data: { profile: { bank: { bankName: string } }; pendingRequest: unknown };
    };
    expect(profileBody.data.profile.bank.bankName).toBe('Bank Mandiri');
    expect(profileBody.data.pendingRequest).toBeNull();

    const forbidden = await app.inject({
      method: 'POST',
      url: `/api/v1/account/change-requests/${requestId}/review`,
      headers: { authorization: `Bearer ${fresh.token}` },
      payload: { decision: 'approved' },
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it('clientRequestId milik user lain ditolak 409', async () => {
    const userA = await registerFreshUser('milik-a@example.com', '0812-1000-0012');
    const userB = await registerFreshUser('milik-b@example.com', '0812-1000-0013');
    accountRepository.seedSalesProfile(makeSalesProfile(userA.userId));
    accountRepository.seedSalesProfile(makeSalesProfile(userB.userId));
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: { authorization: `Bearer ${userA.token}` },
      payload: { clientRequestId: 'req-milik-orang', address: 'Jl. Milik A' },
    });

    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/profile',
      headers: { authorization: `Bearer ${userB.token}` },
      payload: { clientRequestId: 'req-milik-orang', address: 'Jl. Milik B' },
    });

    expect(res.statusCode).toBe(409);
  });
});

describe('POST /api/v1/account/deletion-requests', () => {
  it('mengajukan hapus akun 201 lalu idempotent 200', async () => {
    const fresh = await registerFreshUser('hapus@example.com', '0812-1000-0020');
    accountRepository.seedSalesProfile(makeSalesProfile(fresh.userId));
    const headers = { authorization: `Bearer ${fresh.token}` };
    const payload = {
      clientRequestId: 'req-hapus-1',
      reason: 'switching_account',
      note: 'Pindah ke akun kantor yang baru.',
    };

    const first = await app.inject({ method: 'POST', url: '/api/v1/account/deletion-requests', headers, payload });
    const repeat = await app.inject({ method: 'POST', url: '/api/v1/account/deletion-requests', headers, payload });

    expect(first.statusCode).toBe(201);
    expect(repeat.statusCode).toBe(200);
    const firstBody = first.json() as { data: { request: { requestId: string; status: string } } };
    const repeatBody = repeat.json() as { data: { request: { requestId: string } } };
    expect(firstBody.data.request.status).toBe('pending');
    expect(repeatBody.data.request.requestId).toBe(firstBody.data.request.requestId);
  });

  it('menolak pending ganda dengan 409', async () => {
    const fresh = await registerFreshUser('hapusganda@example.com', '0812-1000-0021');
    accountRepository.seedSalesProfile(makeSalesProfile(fresh.userId));
    const headers = { authorization: `Bearer ${fresh.token}` };
    await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests',
      headers,
      payload: { clientRequestId: 'req-hapus-ganda-1' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests',
      headers,
      payload: { clientRequestId: 'req-hapus-ganda-2', reason: 'other' },
    });

    expect(res.statusCode).toBe(409);
  });

  it('menolak tanpa token, tanpa profil, dan body buruk', async () => {
    const anonymous = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests',
      payload: { clientRequestId: 'req-hapus-x' },
    });
    const noprofile = await registerFreshUser('hapusnoprofil@example.com', '0812-1000-0022');
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests',
      headers: { authorization: `Bearer ${noprofile.token}` },
      payload: { clientRequestId: 'req-hapus-x2' },
    });
    const badReason = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests',
      headers: authHeaders(),
      payload: { clientRequestId: 'req-hapus-x3', reason: 'bukan-alasan' },
    });
    const longNote = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests',
      headers: authHeaders(),
      payload: { clientRequestId: 'req-hapus-x4', note: 'x'.repeat(301) },
    });

    expect(anonymous.statusCode).toBe(401);
    expect(missing.statusCode).toBe(404);
    expect(badReason.statusCode).toBe(400);
    expect(longNote.statusCode).toBe(400);
  });
});

describe('GET /api/v1/account/deletion-requests', () => {
  const hrdHeaders = () => ({ authorization: `Bearer ${hrdToken}` });

  it('menolak tanpa token dan non-HRD', async () => {
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/account/deletion-requests' });
    const sales = await app.inject({
      method: 'GET',
      url: '/api/v1/account/deletion-requests',
      headers: authHeaders(),
    });

    expect(anonymous.statusCode).toBe(401);
    expect(sales.statusCode).toBe(403);
  });

  it('HRD melihat antrean pending', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/account/deletion-requests',
      headers: hrdHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { status: string; reason: string | null }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBeGreaterThanOrEqual(1);
    expect(body.data.every((item) => item.status === 'pending')).toBe(true);
  });
});

describe('POST /api/v1/account/deletion-requests/:id/review', () => {
  const hrdHeaders = () => ({ authorization: `Bearer ${hrdToken}` });

  it('approved menandai deleted dan memblokir login dengan 403', async () => {
    const fresh = await registerFreshUser('dihapus@example.com', '0812-1000-0023');
    accountRepository.seedSalesProfile(makeSalesProfile(fresh.userId));
    const headers = { authorization: `Bearer ${fresh.token}` };
    const submit = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests',
      headers,
      payload: { clientRequestId: 'req-hapus-ok', reason: 'no_longer_partner' },
    });
    const requestId = (submit.json() as { data: { request: { requestId: string } } }).data.request
      .requestId;

    const review = await app.inject({
      method: 'POST',
      url: `/api/v1/account/deletion-requests/${requestId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'approved', reviewerNote: 'Sudah serah terima.' },
    });
    expect(review.statusCode).toBe(200);

    const profile = await app.inject({
      method: 'GET',
      url: '/api/v1/account/profile',
      headers,
    });
    const profileBody = profile.json() as { data: { profile: { status: string } } };
    expect(profileBody.data.profile.status).toBe('deleted');

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'dihapus@example.com', password: 'password123' },
    });
    const refresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      headers,
    });
    expect(login.statusCode).toBe(403);
    expect(login.json()).toMatchObject({ code: 'ACCOUNT_DELETED' });
    expect(refresh.statusCode).toBe(403);
    expect(refresh.json()).toMatchObject({ code: 'ACCOUNT_DELETED' });

    const resubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests',
      headers,
      payload: { clientRequestId: 'req-hapus-ok-2' },
    });
    expect(resubmit.statusCode).toBe(409);

    const repeat = await app.inject({
      method: 'POST',
      url: `/api/v1/account/deletion-requests/${requestId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'rejected' },
    });
    expect(repeat.statusCode).toBe(409);
  });

  it('rejected menutup pengajuan tanpa mengubah status', async () => {
    const fresh = await registerFreshUser('ditolak@example.com', '0812-1000-0024');
    accountRepository.seedSalesProfile(makeSalesProfile(fresh.userId));
    const headers = { authorization: `Bearer ${fresh.token}` };
    const submit = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests',
      headers,
      payload: { clientRequestId: 'req-hapus-no' },
    });
    const requestId = (submit.json() as { data: { request: { requestId: string } } }).data.request
      .requestId;

    const review = await app.inject({
      method: 'POST',
      url: `/api/v1/account/deletion-requests/${requestId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'rejected', reviewerNote: 'Komisi masih berjalan.' },
    });
    expect(review.statusCode).toBe(200);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'ditolak@example.com', password: 'password123' },
    });
    expect(login.statusCode).toBe(200);
  });

  it('404 untuk id tak dikenal dan 403 untuk non-HRD', async () => {
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests/tidak-ada/review',
      headers: hrdHeaders(),
      payload: { decision: 'approved' },
    });
    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/v1/account/deletion-requests/tidak-ada/review',
      headers: authHeaders(),
      payload: { decision: 'approved' },
    });

    expect(missing.statusCode).toBe(404);
    expect(forbidden.statusCode).toBe(403);
  });
});
