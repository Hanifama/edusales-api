import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryAccountRepository } from '../src/modules/account/account.repository.js';
import type {
  InMemoryEmailNotifier,
  InMemoryWhatsappNotifier,
} from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryKycRepository } from '../src/modules/onboarding/onboarding.repository.js';
import type { InMemoryRegionRepository } from '../src/modules/regions/regions.repository.js';
import {
  buildOnboardingTestContext,
  emailOtpOptions,
  makeKycApplication,
  makeKycVersion,
  makeRegion,
  makeSalesProfile,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let accountRepository: InMemoryAccountRepository;
let kycRepository: InMemoryKycRepository;
let regionRepository: InMemoryRegionRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let emailNotifier: InMemoryEmailNotifier;
let tokenA = '';
let tokenB = '';
let tokenD = '';
let tokenE = '';
let hrdToken = '';

const headersA = () => ({ authorization: `Bearer ${tokenA}` });
const headersB = () => ({ authorization: `Bearer ${tokenB}` });
const headersD = () => ({ authorization: `Bearer ${tokenD}` });
const headersE = () => ({ authorization: `Bearer ${tokenE}` });

const KTP = 'http://localhost:3001/uploads/kyc/ktp.png';
const SELFIE = 'http://localhost:3001/uploads/kyc/selfie.png';

beforeAll(async () => {
  const ctx = await buildOnboardingTestContext(emailOtpOptions);
  app = ctx.app;
  accountRepository = ctx.accountRepository;
  kycRepository = ctx.kycRepository;
  regionRepository = ctx.regionRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;
  emailNotifier = ctx.emailNotifier;

  regionRepository.seedRegion(makeRegion({ slug: 'jakarta', name: 'Jakarta', sortOrder: 1 }));
  regionRepository.seedRegion(makeRegion({ slug: 'bandung', name: 'Bandung', sortOrder: 2 }));

  const hrd = await registerVerifiedUser(app, notifier, {
    name: 'HRD Reviewer',
    email: 'hrd@example.com',
    username: 'hrd_reviewer',
    password: 'password123',
    phone: '0812-9600-0099',
  });
  roleRepository.seedUserRole(hrd.userId, 'hrd');
  const hrdLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier: 'hrd@example.com', password: 'password123' },
  });
  hrdToken = (hrdLogin.json() as { data: { token: string } }).data.token;

  const userA = await registerVerifiedUser(app, notifier, {
    name: 'Calon Alfa',
    email: 'alfa@example.com',
    username: 'calon_alfa',
    password: 'password123',
    phone: '0812-9600-0001',
  });
  tokenA = userA.token;

  const userB = await registerVerifiedUser(app, notifier, {
    name: 'Calon Beta',
    email: 'beta@example.com',
    username: 'calon_beta',
    password: 'password123',
    phone: '0812-9600-0002',
  });
  tokenB = userB.token;

  const userD = await registerVerifiedUser(app, notifier, {
    name: 'Calon Delta',
    email: 'delta@example.com',
    username: 'calon_delta',
    password: 'password123',
    phone: '0812-9600-0004',
  });
  tokenD = userD.token;

  kycRepository.seedApplication(
    makeKycApplication(userB.userId, {
      nik: '3174010101900002',
      status: 'needs_revision',
      reviewerNote: 'Foto KTP kurang jelas dan NIK tidak terbaca.',
      fixSections: ['ktp'],
      sectionNotes: { ktp: 'Foto buram dan NIK tidak terbaca.' },
      clientRequestId: 'req-kyc-seed-b',
    }),
    [
      makeKycVersion(userB.userId, {
        resultLabel: 'Perlu perbaikan',
        clientRequestId: 'req-kyc-seed-b',
        snapshot: {
          fullName: 'Calon Beta',
          nik: '3174010101900002',
          address: 'Jl. Contoh No. 10, Jakarta',
          bankName: 'Bank Mandiri',
          accountNumber: '1234567890',
          accountHolder: 'Calon Beta',
        },
      }),
    ],
  );

  const userE = await registerVerifiedUser(app, notifier, {
    name: 'Calon Eka',
    email: 'eka@example.com',
    username: 'calon_eka',
    password: 'password123',
    phone: '0812-9600-0005',
  });
  tokenE = userE.token;
  kycRepository.seedApplication(
    makeKycApplication(userE.userId, {
      nik: '3174010101900005',
      status: 'needs_revision',
      reviewerNote: 'Rekening tidak sesuai nama.',
      fixSections: ['bank'],
      sectionNotes: { bank: 'Nama pemilik berbeda dengan KTP.' },
      clientRequestId: 'req-kyc-seed-e',
    }),
    [makeKycVersion(userE.userId, { resultLabel: 'Perlu perbaikan', clientRequestId: 'req-kyc-seed-e' })],
  );
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/v1/onboarding/kyc', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/onboarding/kyc' });
    expect(res.statusCode).toBe(401);
  });

  it('mengajukan KYC baru', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: headersA(),
      payload: {
        clientRequestId: 'req-kyc-baru-1',
        fullName: 'Calon Alfa',
        nik: '3174010101900001',
        address: 'Jl. Contoh No. 10, Jakarta',
        ktpPhoto: KTP,
        selfiePhoto: SELFIE,
        bankName: 'Bank Mandiri',
        accountNumber: '1234567890',
        accountHolder: 'Calon Alfa',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { status: string; version: number; created: boolean } };
    expect(body.data.status).toBe('submitted');
    expect(body.data.version).toBe(1);
    expect(body.data.created).toBe(true);
  });

  it('menolak body yang tidak valid', async () => {
    const base = {
      fullName: 'Calon Delta',
      address: 'Jl. Contoh No. 10, Jakarta',
      ktpPhoto: KTP,
      selfiePhoto: SELFIE,
      bankName: 'Bank Mandiri',
      accountHolder: 'Calon Delta',
    };
    const badNik = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: headersD(),
      payload: { ...base, clientRequestId: 'req-kyc-gagal-1', nik: '123', accountNumber: '1234567890' },
    });
    const badAccount = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: headersD(),
      payload: { ...base, clientRequestId: 'req-kyc-gagal-2', nik: '3174010101900004', accountNumber: '12' },
    });
    const badPhoto = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: headersD(),
      payload: {
        ...base,
        clientRequestId: 'req-kyc-gagal-3',
        nik: '3174010101900004',
        accountNumber: '1234567890',
        ktpPhoto: 'bukan-url',
      },
    });

    expect(badNik.statusCode).toBe(400);
    expect(badAccount.statusCode).toBe(400);
    expect(badPhoto.statusCode).toBe(400);
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: headersA(),
      payload: {
        clientRequestId: 'req-kyc-baru-1',
        fullName: 'Calon Alfa',
        nik: '3174010101900001',
        address: 'Jl. Contoh No. 10, Jakarta',
        ktpPhoto: KTP,
        selfiePhoto: SELFIE,
        bankName: 'Bank Mandiri',
        accountNumber: '1234567890',
        accountHolder: 'Calon Alfa',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { created: boolean; version: number } };
    expect(body.data.created).toBe(false);
    expect(body.data.version).toBe(1);
  });

  it('409 untuk pengajuan kedua dan NIK milik orang lain', async () => {
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: headersA(),
      payload: {
        clientRequestId: 'req-kyc-baru-2',
        fullName: 'Calon Alfa',
        nik: '3174010101900001',
        address: 'Jl. Contoh No. 10, Jakarta',
        ktpPhoto: KTP,
        selfiePhoto: SELFIE,
        bankName: 'Bank Mandiri',
        accountNumber: '1234567890',
        accountHolder: 'Calon Alfa',
      },
    });
    const nikTaken = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: headersD(),
      payload: {
        clientRequestId: 'req-kyc-baru-3',
        fullName: 'Calon Delta',
        nik: '3174010101900001',
        address: 'Jl. Contoh No. 10, Jakarta',
        ktpPhoto: KTP,
        selfiePhoto: SELFIE,
        bankName: 'Bank Mandiri',
        accountNumber: '9876543210',
        accountHolder: 'Calon Delta',
      },
    });

    expect(second.statusCode).toBe(409);
    expect(nikTaken.statusCode).toBe(409);
  });
});

describe('GET /api/v1/onboarding/status', () => {
  it('mengembalikan status dan checklist', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/status',
      headers: headersA(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        status: string;
        checklist: { id: string; state: string }[];
      };
    };
    expect(body.data.status).toBe('submitted');
    const states = Object.fromEntries(body.data.checklist.map((item) => [item.id, item.state]));
    expect(states).toMatchObject({
      identity: 'done',
      ktp: 'done',
      selfie: 'done',
      bank: 'done',
      training: 'pending',
      agreement: 'pending',
    });
  });

  it('menandai bagian bermasalah sebagai issue', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/status',
      headers: headersB(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        status: string;
        reviewerNote: string;
        checklist: { id: string; state: string; note?: string }[];
      };
    };
    expect(body.data.status).toBe('needs_revision');
    expect(body.data.reviewerNote).toContain('kurang jelas');
    const ktp = body.data.checklist.find((item) => item.id === 'ktp');
    expect(ktp?.state).toBe('issue');
    expect(ktp?.note).toContain('buram');
  });

  it('404 bila belum pernah mengajukan', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/status',
      headers: headersD(),
    });

    expect(res.statusCode).toBe(404);
  });
});

describe('GET /api/v1/onboarding/revision', () => {
  it('mengembalikan info revisi lengkap', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/revision',
      headers: headersB(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        sections: string[];
        issues: { id: string }[];
        history: { version: number; result: string }[];
        previous: { fullName: string; nik: string };
      };
    };
    expect(body.data.sections).toEqual(['ktp']);
    expect(body.data.issues.map((issue) => issue.id)).toEqual(['ktp']);
    expect(body.data.history).toHaveLength(1);
    expect(body.data.history[0]).toMatchObject({ version: 1, result: 'Perlu perbaikan' });
    expect(body.data.previous.nik).toBe('3174010101900002');
  });

  it('409 bila tidak ada revisi diminta, 404 bila belum mengajukan', async () => {
    const noRevision = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/revision',
      headers: headersA(),
    });
    const none = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/revision',
      headers: headersD(),
    });

    expect(noRevision.statusCode).toBe(409);
    expect(none.statusCode).toBe(404);
  });
});

describe('POST /api/v1/onboarding/revision', () => {
  it('mengirim ulang perbaikan dan menaikkan versi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/revision',
      headers: headersB(),
      payload: {
        clientRequestId: 'req-revisi-1',
        sections: ['ktp'],
        values: { ktpPhoto: 'http://localhost:3001/uploads/kyc/ktp-baru.png' },
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { status: string; version: number; created: boolean } };
    expect(body.data.status).toBe('submitted');
    expect(body.data.version).toBe(2);
    expect(body.data.created).toBe(true);

    const status = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/status',
      headers: headersB(),
    });
    const statusBody = status.json() as {
      data: { checklist: { id: string; state: string }[] };
    };
    const ktp = statusBody.data.checklist.find((item) => item.id === 'ktp');
    expect(ktp?.state).toBe('done');
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/revision',
      headers: headersB(),
      payload: {
        clientRequestId: 'req-revisi-1',
        sections: ['ktp'],
        values: { ktpPhoto: 'http://localhost:3001/uploads/kyc/ktp-baru.png' },
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { created: boolean; version: number } };
    expect(body.data.created).toBe(false);
    expect(body.data.version).toBe(2);
  });

  it('menolak bagian yang tidak diminta HRD', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/revision',
      headers: headersE(),
      payload: {
        clientRequestId: 'req-revisi-2',
        sections: ['ktp'],
        values: { ktpPhoto: KTP },
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('409 bila tidak ada revisi diminta', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/revision',
      headers: headersA(),
      payload: {
        clientRequestId: 'req-revisi-3',
        sections: ['ktp'],
        values: { ktpPhoto: KTP },
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('menolak body yang tidak valid', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/revision',
      headers: headersB(),
      payload: { clientRequestId: 'req-revisi-4', sections: [], values: {} },
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('POST /api/v1/onboarding/channel', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/channel',
      payload: { channel: 'FL', region: 'jakarta' },
    });

    expect(res.statusCode).toBe(401);
  });

  it('menyimpan pilihan lalu menimpa saat dipilih ulang', async () => {
    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/channel',
      headers: headersD(),
      payload: { channel: 'FL', region: 'jakarta' },
    });

    expect(first.statusCode).toBe(200);
    const firstBody = first.json() as {
      data: { channel: string; channelLabel: string; region: string; regionLabel: string };
    };
    expect(firstBody.data).toEqual({
      channel: 'FL',
      channelLabel: 'Sales Lapangan (FL)',
      region: 'jakarta',
      regionLabel: 'Jakarta',
    });

    const repeat = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/channel',
      headers: headersD(),
      payload: { channel: 'HY', region: 'bandung' },
    });
    const repeatBody = repeat.json() as {
      data: { channel: string; channelLabel: string; region: string; regionLabel: string };
    };
    expect(repeatBody.data).toEqual({
      channel: 'HY',
      channelLabel: 'Sales Hybrid (HY)',
      region: 'bandung',
      regionLabel: 'Bandung',
    });
  });

  it('404 untuk wilayah di luar master, 400 untuk channel tak dikenal', async () => {
    const unknownRegion = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/channel',
      headers: headersD(),
      payload: { channel: 'FL', region: 'atlantis' },
    });
    const badChannel = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/channel',
      headers: headersD(),
      payload: { channel: 'XX', region: 'jakarta' },
    });

    expect(unknownRegion.statusCode).toBe(404);
    expect(badChannel.statusCode).toBe(400);
  });

  it('KYC ditolak 403 bila HP belum terverifikasi', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/identifier',
      payload: { identifier: 'belumhp@example.com', password: 'password123' },
    });
    const code = emailNotifier.outbox[emailNotifier.outbox.length - 1]?.code ?? '';
    const verified = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email-otp',
      payload: { identifier: 'belumhp@example.com', code },
    });
    const token = (verified.json() as { data: { token: string } }).data.token;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clientRequestId: 'req-kyc-tanpa-hp',
        fullName: 'Belum HP',
        nik: '3174010101900009',
        address: 'Jl. Contoh No. 9',
        ktpPhoto: KTP,
        selfiePhoto: SELFIE,
        bankName: 'Bank Mandiri',
        accountNumber: '1234567890',
        accountHolder: 'Belum HP',
      },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'PHONE_NOT_VERIFIED' });
  });

  it('status pendaftaran memuat channel yang dipilih', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/channel',
      headers: headersA(),
      payload: { channel: 'OL', region: 'bandung' },
    });
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/status',
      headers: headersA(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { channel: string; channelLabel: string; region: string; regionLabel: string };
    };
    expect(body.data.channel).toBe('OL');
    expect(body.data.channelLabel).toBe('Sales Online (OL)');
    expect(body.data.region).toBe('bandung');
    expect(body.data.regionLabel).toBe('Bandung');
  });
});

describe('GET /api/v1/onboarding/applications', () => {
  const hrdHeaders = () => ({ authorization: `Bearer ${hrdToken}` });

  it('menolak tanpa token dan non-HRD', async () => {
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/onboarding/applications' });
    const sales = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/applications',
      headers: headersA(),
    });

    expect(anonymous.statusCode).toBe(401);
    expect(sales.statusCode).toBe(403);
  });

  it('HRD melihat antrean dengan channel pemohon', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/applications?status=submitted',
      headers: hrdHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { fullName: string; channel: string | null; status: string }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBeGreaterThanOrEqual(1);
    expect(body.data.some((item) => item.status === 'submitted')).toBe(true);
  });
});

describe('POST /api/v1/onboarding/applications/:userId/review', () => {
  const hrdHeaders = () => ({ authorization: `Bearer ${hrdToken}` });

  async function registerCandidate(tag: string, num: number): Promise<{ userId: string; token: string }> {
    return registerVerifiedUser(app, notifier, {
      name: `Calon ${tag}`,
      email: `calon-${tag}@example.com`,
      username: `calon_${tag}`,
      password: 'password123',
      phone: `0812-9610-0${String(num).padStart(3, '0')}`,
    });
  }

  async function submitFullKyc(token: string, tag: string, nik: string): Promise<void> {
    await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/channel',
      headers: { authorization: `Bearer ${token}` },
      payload: { channel: 'FL', region: 'jakarta' },
    });
    await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clientRequestId: `req-kyc-review-${tag}`,
        fullName: `Calon ${tag}`,
        nik,
        address: `Jl. Review No. ${tag}`,
        ktpPhoto: KTP,
        selfiePhoto: SELFIE,
        bankName: 'Bank Mandiri',
        accountNumber: '1234567890',
        accountHolder: `Calon ${tag}`,
      },
    });
  }

  it('needs_revision membuka info revisi pemohon', async () => {
    const candidate = await registerCandidate('revisi', 11);
    await submitFullKyc(candidate.token, 'revisi', '3174010101900011');

    const review = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/applications/${candidate.userId}/review`,
      headers: hrdHeaders(),
      payload: {
        decision: 'needs_revision',
        fixSections: ['ktp'],
        sectionNotes: { ktp: 'Foto buram.' },
        reviewerNote: 'Unggah ulang KTP.',
      },
    });
    expect(review.statusCode).toBe(200);

    const info = await app.inject({
      method: 'GET',
      url: '/api/v1/onboarding/revision',
      headers: { authorization: `Bearer ${candidate.token}` },
    });
    const infoBody = info.json() as { data: { sections: string[]; reviewerNote: string } };
    expect(infoBody.data.sections).toEqual(['ktp']);
    expect(infoBody.data.reviewerNote).toBe('Unggah ulang KTP.');
  });

  it('approved mengaktivasi: profil, role, dan kode sales', async () => {
    const candidate = await registerCandidate('aktif', 12);
    await submitFullKyc(candidate.token, 'aktif', '3174010101900012');

    const review = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/applications/${candidate.userId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'approved', reviewerNote: 'Lengkap.' },
    });

    expect(review.statusCode).toBe(200);
    const reviewBody = review.json() as {
      data: { status: string; salesCode: string; channel: string; region: string; activatedAt: string };
    };
    expect(reviewBody.data.status).toBe('approved');
    expect(reviewBody.data.salesCode).toMatch(/^EDU-\d{6}$/);
    expect(reviewBody.data.channel).toBe('FL');
    expect(reviewBody.data.region).toBe('Jakarta');

    const profile = await app.inject({
      method: 'GET',
      url: '/api/v1/account/profile',
      headers: { authorization: `Bearer ${candidate.token}` },
    });
    const profileBody = profile.json() as {
      data: { profile: { salesCode: string; status: string; bank: { verification: string } } };
    };
    expect(profileBody.data.profile.salesCode).toBe(reviewBody.data.salesCode);
    expect(profileBody.data.profile.status).toBe('active');
    expect(profileBody.data.profile.bank.verification).toBe('verified');

    const session = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      headers: { authorization: `Bearer ${candidate.token}` },
    });
    const sessionBody = session.json() as {
      data: { account: string; registration: string; roles: string[] };
    };
    expect(sessionBody.data.account).toBe('active');
    expect(sessionBody.data.registration).toBe('approved');
    expect(sessionBody.data.roles).toEqual(['sales_fl']);

    const repeat = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/applications/${candidate.userId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'rejected' },
    });
    expect(repeat.statusCode).toBe(409);
  });

  it('approved tanpa channel ditolak 409; sales ditolak 403', async () => {
    const candidate = await registerVerifiedUser(app, notifier, {
      name: 'Calon Tanpa Channel',
      email: 'calon-tanpachannel@example.com',
      username: 'calon_tanpachannel',
      password: 'password123',
      phone: '0812-9610-0099',
    });
    await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: { authorization: `Bearer ${candidate.token}` },
      payload: {
        clientRequestId: 'req-kyc-tanpa-channel',
        fullName: 'Calon Tanpa Channel',
        nik: '3174010101900013',
        address: 'Jl. Tanpa Channel',
        ktpPhoto: KTP,
        selfiePhoto: SELFIE,
        bankName: 'Bank Mandiri',
        accountNumber: '1234567890',
        accountHolder: 'Calon Tanpa Channel',
      },
    });

    const noIntent = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/applications/${candidate.userId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'approved' },
    });
    const forbidden = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/applications/${candidate.userId}/review`,
      headers: headersA(),
      payload: { decision: 'approved' },
    });
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/applications/user-tidak-ada/review',
      headers: hrdHeaders(),
      payload: { decision: 'approved' },
    });
    const noSections = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/applications/${candidate.userId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'needs_revision' },
    });

    expect(noIntent.statusCode).toBe(409);
    expect(forbidden.statusCode).toBe(403);
    expect(missing.statusCode).toBe(404);
    expect(noSections.statusCode).toBe(400);
  });

  it('approved dapat diulang aman bila profil sudah terbentuk', async () => {
    const candidate = await registerCandidate('cejah', 13);
    await submitFullKyc(candidate.token, 'cejah', '3174010101900014');
    // Simulasi percobaan sebelumnya yang berhenti setelah profil terbentuk.
    accountRepository.seedSalesProfile(
      makeSalesProfile(candidate.userId, { salesCode: 'EDU-000999' }),
    );

    const review = await app.inject({
      method: 'POST',
      url: `/api/v1/onboarding/applications/${candidate.userId}/review`,
      headers: hrdHeaders(),
      payload: { decision: 'approved' },
    });

    expect(review.statusCode).toBe(200);
    const reviewBody = review.json() as { data: { status: string; salesCode: string } };
    expect(reviewBody.data.status).toBe('approved');
    expect(reviewBody.data.salesCode).toBe('EDU-000999');

    const session = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      headers: { authorization: `Bearer ${candidate.token}` },
    });
    const sessionBody = session.json() as {
      data: { account: string; registration: string; roles: string[] };
    };
    expect(sessionBody.data.account).toBe('active');
    expect(sessionBody.data.roles).toEqual(['sales_fl']);
  });
});
