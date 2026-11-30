import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryAccountRepository } from '../src/modules/account/account.repository.js';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryKycRepository } from '../src/modules/onboarding/onboarding.repository.js';
import type { InMemoryRegionRepository } from '../src/modules/regions/regions.repository.js';
import {
  buildSessionTestContext,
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
let token = '';
let userId = '';

const KTP = 'http://localhost:3001/uploads/kyc/ktp.png';
const SELFIE = 'http://localhost:3001/uploads/kyc/selfie.png';

beforeAll(async () => {
  const ctx = await buildSessionTestContext();
  app = ctx.app;
  accountRepository = ctx.accountRepository;
  kycRepository = ctx.kycRepository;
  regionRepository = ctx.regionRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  regionRepository.seedRegion(makeRegion({ slug: 'jakarta', name: 'Jakarta', sortOrder: 1 }));

  const fresh = await registerVerifiedUser(app, notifier, {
    name: 'Calon Sesi',
    email: 'sesi@example.com',
    username: 'calon_sesi',
    password: 'password123',
    phone: '0812-9700-0001',
  });
  userId = fresh.userId;
  token = fresh.token;
});

afterAll(async () => {
  await app.close();
});

const headers = () => ({ authorization: `Bearer ${token}` });

type SessionData = {
  user: { email: string; needsPhone: boolean };
  roles: string[];
  account: string;
  registration: string;
  channel: string | null;
  channelLabel: string | null;
  region: string | null;
  regionLabel: string | null;
  salesCode: string | null;
};

async function fetchSession(): Promise<SessionData> {
  const res = await app.inject({ method: 'GET', url: '/api/v1/auth/session', headers: headers() });
  expect(res.statusCode).toBe(200);
  return (res.json() as { data: SessionData }).data;
}

describe('GET /api/v1/auth/session', () => {
  it('menolak tanpa token dengan 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/session' });

    expect(res.statusCode).toBe(401);
  });

  it('pengguna baru: inactive/none tanpa channel', async () => {
    const session = await fetchSession();

    expect(session.user.email).toBe('sesi@example.com');
    expect(session.user.needsPhone).toBe(false);
    expect(session.roles).toEqual([]);
    expect(session.account).toBe('inactive');
    expect(session.registration).toBe('none');
    expect(session.channel).toBeNull();
    expect(session.salesCode).toBeNull();
  });

  it('setelah pilih channel: draft dengan label wilayah', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/channel',
      headers: headers(),
      payload: { channel: 'FL', region: 'jakarta' },
    });
    const session = await fetchSession();

    expect(session.registration).toBe('draft');
    expect(session.channel).toBe('FL');
    expect(session.channelLabel).toBe('Sales Lapangan (FL)');
    expect(session.region).toBe('jakarta');
    expect(session.regionLabel).toBe('Jakarta');
  });

  it('setelah ajukan KYC: submitted', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/onboarding/kyc',
      headers: headers(),
      payload: {
        clientRequestId: 'req-kyc-sesi-1',
        fullName: 'Calon Sesi',
        nik: '3174010101900007',
        address: 'Jl. Sesi No. 7',
        ktpPhoto: KTP,
        selfiePhoto: SELFIE,
        bankName: 'Bank Mandiri',
        accountNumber: '1234567890',
        accountHolder: 'Calon Sesi',
      },
    });
    const session = await fetchSession();

    expect(session.registration).toBe('submitted');
  });

  it('setelah aktivasi: active dengan salesCode dan role', async () => {
    accountRepository.seedSalesProfile(makeSalesProfile(userId));
    roleRepository.seedUserRole(userId, 'sales_fl');
    await kycRepository.updateReview(userId, {
      status: 'approved',
      fixSections: [],
      sectionNotes: {},
      reviewerNote: null,
    });
    const session = await fetchSession();

    expect(session.account).toBe('active');
    expect(session.registration).toBe('approved');
    expect(session.roles).toEqual(['sales_fl']);
    expect(session.salesCode).toBe('EDU-000123');
    expect(session.channel).toBe('FL');
  });
});
