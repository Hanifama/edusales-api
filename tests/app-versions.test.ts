import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryAppVersionRepository } from '../src/modules/app-versions/app-versions.repository.js';
import { compareSemver } from '../src/modules/app-versions/app-versions.service.js';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import {
  buildAppVersionTestContext,
  makeAppVersionPolicy,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let appVersionRepository: InMemoryAppVersionRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let adminToken = '';
let salesToken = '';

beforeAll(async () => {
  const ctx = await buildAppVersionTestContext();
  app = ctx.app;
  appVersionRepository = ctx.appVersionRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  appVersionRepository.seedPolicy(makeAppVersionPolicy());
  appVersionRepository.seedPolicy(
    makeAppVersionPolicy({
      platform: 'ios',
      minSupportedVersion: '1.0.0',
      latestVersion: '1.0.0',
      storeUrl: 'https://apps.apple.com/app/id000000000',
    }),
  );

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin Versi',
    email: 'adminversi@example.com',
    username: 'admin_versi',
    password: 'password123',
    phone: '0812-9800-0091',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  const adminLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier: 'adminversi@example.com', password: 'password123' },
  });
  adminToken = (adminLogin.json() as { data: { token: string } }).data.token;

  const sales = await registerVerifiedUser(app, notifier, {
    name: 'Sales Versi',
    email: 'salesversi@example.com',
    username: 'sales_versi',
    password: 'password123',
    phone: '0812-9800-0092',
  });
  salesToken = sales.token;
});

afterAll(async () => {
  await app.close();
});

const adminHeaders = () => ({ authorization: `Bearer ${adminToken}` });
const salesHeaders = () => ({ authorization: `Bearer ${salesToken}` });

type CheckData = {
  supported: boolean;
  updateRequired: boolean;
  updateAvailable: boolean;
  currentVersion: string;
  minSupportedVersion: string;
  latestVersion: string;
  message: string | null;
  storeUrl: string | null;
};

describe('compareSemver', () => {
  it('membandingkan mayor, minor, dan patch secara numerik', () => {
    expect(compareSemver('1.4.2', '1.4.2')).toBe(0);
    expect(compareSemver('1.4.10', '1.4.2')).toBeGreaterThan(0);
    expect(compareSemver('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareSemver('2.0.0', '10.0.0')).toBeLessThan(0);
    expect(compareSemver('1.1.9', '1.2.0')).toBeLessThan(0);
  });
});

describe('GET /api/v1/app-versions/check', () => {
  it('publik tanpa token: versi terbaru didukung penuh', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions/check?platform=android&version=1.4.2',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: CheckData };
    expect(body.data).toMatchObject({
      supported: true,
      updateRequired: false,
      updateAvailable: false,
      currentVersion: '1.4.2',
      minSupportedVersion: '1.2.0',
      latestVersion: '1.4.2',
    });
    expect(body.data.storeUrl).toContain('play.google.com');
  });

  it('di antara minimum dan terbaru: didukung + disarankan update', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions/check?platform=android&version=1.3.0',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: CheckData };
    expect(body.data).toMatchObject({
      supported: true,
      updateRequired: false,
      updateAvailable: true,
    });
  });

  it('di bawah minimum: tidak didukung + wajib update', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions/check?platform=android&version=1.1.9',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: CheckData };
    expect(body.data).toMatchObject({
      supported: false,
      updateRequired: true,
      updateAvailable: true,
    });
  });

  it('force_update mewajibkan update walau masih didukung', async () => {
    appVersionRepository.seedPolicy(makeAppVersionPolicy({ forceUpdate: true }));
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions/check?platform=android&version=1.3.0',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: CheckData };
    expect(body.data).toMatchObject({ supported: true, updateRequired: true });
    appVersionRepository.seedPolicy(makeAppVersionPolicy({ forceUpdate: false }));
  });

  it('400 untuk versi dan platform tidak valid', async () => {
    const badVersion = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions/check?platform=android&version=1.4',
    });
    const badPlatform = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions/check?platform=harmonyos&version=1.4.2',
    });

    expect(badVersion.statusCode).toBe(400);
    expect(badPlatform.statusCode).toBe(400);
  });
});

describe('GET /api/v1/app-versions', () => {
  it('menolak anonim dan non-admin', async () => {
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/app-versions' });
    const sales = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions',
      headers: salesHeaders(),
    });

    expect(anonymous.statusCode).toBe(401);
    expect(sales.statusCode).toBe(403);
  });

  it('admin melihat kedua platform terurut', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { platform: string }[] };
    expect(body.data.map((item) => item.platform)).toEqual(['android', 'ios']);
  });
});

describe('GET /api/v1/app-versions/:platform', () => {
  it('admin membaca satu kebijakan', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions/ios',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { platform: string; minSupportedVersion: string; latestVersion: string };
    };
    expect(body.data).toMatchObject({
      platform: 'ios',
      minSupportedVersion: '1.0.0',
      latestVersion: '1.0.0',
    });
  });
});

describe('PUT /api/v1/app-versions/:platform', () => {
  it('menolak non-admin dan minimum lebih baru dari terbaru', async () => {
    const sales = await app.inject({
      method: 'PUT',
      url: '/api/v1/app-versions/android',
      headers: salesHeaders(),
      payload: { minSupportedVersion: '1.2.0', latestVersion: '1.4.2' },
    });
    const invalid = await app.inject({
      method: 'PUT',
      url: '/api/v1/app-versions/android',
      headers: adminHeaders(),
      payload: { minSupportedVersion: '2.0.0', latestVersion: '1.4.2' },
    });

    expect(sales.statusCode).toBe(403);
    expect(invalid.statusCode).toBe(400);
  });

  it('admin memperbarui kebijakan dan berlaku di check', async () => {
    const update = await app.inject({
      method: 'PUT',
      url: '/api/v1/app-versions/android',
      headers: adminHeaders(),
      payload: {
        minSupportedVersion: '1.3.0',
        latestVersion: '1.5.0',
        forceUpdate: true,
        message: 'Wajib update ke 1.5.0.',
        storeUrl: 'https://play.google.com/store/apps/details?id=id.edusales.app',
      },
    });
    expect(update.statusCode).toBe(200);

    const check = await app.inject({
      method: 'GET',
      url: '/api/v1/app-versions/check?platform=android&version=1.4.2',
    });
    const body = check.json() as { data: CheckData };
    expect(body.data).toMatchObject({
      supported: true,
      updateRequired: true,
      updateAvailable: true,
      minSupportedVersion: '1.3.0',
      latestVersion: '1.5.0',
      message: 'Wajib update ke 1.5.0.',
    });
  });
});
