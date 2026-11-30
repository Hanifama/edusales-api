import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryAccountRepository } from '../src/modules/account/account.repository.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import { buildAdminTestContext, makeSalesProfile, registerVerifiedUser } from './helpers.js';

let app: FastifyInstance;
let accountRepository: InMemoryAccountRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let adminToken = '';
let salesToken = '';
let plainToken = '';
let plainUserId = '';
let salesUserId = '';

async function loginAndGetToken(identifier: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier, password: 'password123' },
  });
  const body = res.json() as { data: { token: string } };
  return body.data.token;
}

beforeAll(async () => {
  const ctx = await buildAdminTestContext();
  app = ctx.app;
  accountRepository = ctx.accountRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin Utama',
    email: 'admin@example.com',
    username: 'admin_utama',
    password: 'password123',
    phone: '0812-9000-0001',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  // Login ulang agar token membawa klaim roles terbaru.
  adminToken = await loginAndGetToken('admin@example.com');

  const sales = await registerVerifiedUser(app, notifier, {
    name: 'Sales Satu',
    email: 'sales@example.com',
    username: 'sales_satu',
    password: 'password123',
    phone: '0812-9000-0002',
  });
  roleRepository.seedUserRole(sales.userId, 'sales_fl');
  salesToken = await loginAndGetToken('sales@example.com');
  salesUserId = sales.userId;

  const plain = await registerVerifiedUser(app, notifier, {
    name: 'Tanpa Role',
    email: 'plain@example.com',
    username: 'tanpa_role',
    password: 'password123',
    phone: '0812-9000-0003',
  });
  plainToken = plain.token;
  plainUserId = plain.userId;
});

afterAll(async () => {
  await app.close();
});

const adminHeaders = () => ({ authorization: `Bearer ${adminToken}` });

describe('GET /api/v1/admin/roles', () => {
  it('mengembalikan 8 role master dengan jumlah user', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/roles',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { code: string; userCount: number }[] };
    expect(body.data).toHaveLength(8);
    expect(body.data).toContainEqual(
      expect.objectContaining({ code: 'mis_admin', userCount: 1 }),
    );
    expect(body.data).toContainEqual(
      expect.objectContaining({ code: 'sales_fl', userCount: 1 }),
    );
    expect(body.data).toContainEqual(expect.objectContaining({ code: 'hrd', userCount: 0 }));
  });

  it('menolak role non-admin dengan 403', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/roles',
      headers: { authorization: `Bearer ${salesToken}` },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('menolak tanpa token dengan 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/roles' });
    expect(res.statusCode).toBe(401);
  });
});

describe('GET /api/v1/admin/users/:userId/roles', () => {
  it('mengembalikan role milik user', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/users/${salesUserId}/roles`,
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { userId: string; roles: { code: string }[] } };
    expect(body.data.userId).toBe(salesUserId);
    expect(body.data.roles).toHaveLength(1);
    expect(body.data.roles[0]?.code).toBe('sales_fl');
  });

  it('mengembalikan 404 untuk user tak dikenal', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/users/user-tidak-ada/roles',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('menolak role non-admin dengan 403', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/users/${salesUserId}/roles`,
      headers: { authorization: `Bearer ${salesToken}` },
    });

    expect(res.statusCode).toBe(403);
  });
});

describe('POST /api/v1/admin/users/:userId/roles', () => {
  it('memberi role baru dan mengembalikan daftar terkini', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${plainUserId}/roles`,
      headers: adminHeaders(),
      payload: { roleCode: 'hrd' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { roles: { code: string }[] } };
    expect(body.data.roles.map((role) => role.code)).toContain('hrd');
  });

  it('menolak relasi ganda dengan 409', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${plainUserId}/roles`,
      headers: adminHeaders(),
      payload: { roleCode: 'hrd' },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'CONFLICT' });
  });

  it('mengembalikan 404 untuk role tak dikenal', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${plainUserId}/roles`,
      headers: adminHeaders(),
      payload: { roleCode: 'role_tidak_ada' },
    });

    expect(res.statusCode).toBe(404);
  });

  it('mengembalikan 404 untuk user tak dikenal', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/users/user-tidak-ada/roles',
      headers: adminHeaders(),
      payload: { roleCode: 'hrd' },
    });

    expect(res.statusCode).toBe(404);
  });

  it('menolak role non-admin dengan 403', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${plainUserId}/roles`,
      headers: { authorization: `Bearer ${salesToken}` },
      payload: { roleCode: 'finance' },
    });

    expect(res.statusCode).toBe(403);
  });
});

describe('DELETE /api/v1/admin/users/:userId/roles/:roleCode', () => {
  it('mencabut role dan mengembalikan sisa daftar', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/admin/users/${plainUserId}/roles/hrd`,
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { roles: { code: string }[] } };
    expect(body.data.roles.map((role) => role.code)).not.toContain('hrd');
  });

  it('mengembalikan 404 untuk relasi yang tidak ada', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/admin/users/${plainUserId}/roles/finance`,
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(404);
  });

  it('menolak pencabutan admin diri sendiri dengan 403', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'admin@example.com', password: 'password123' },
    });
    const loginBody = (login.json() as { data: { user: { user_id: string }; token: string } }).data;

    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/admin/users/${loginBody.user.user_id}/roles/mis_admin`,
      headers: { authorization: `Bearer ${loginBody.token}` },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('menolak role non-admin dengan 403', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/admin/users/${plainUserId}/roles/hrd`,
      headers: { authorization: `Bearer ${plainToken}` },
    });

    expect(res.statusCode).toBe(403);
  });
});

describe('PATCH /api/v1/admin/users/:userId/status', () => {
  it('menangguhkan lalu mengaktifkan kembali akun sales', async () => {
    accountRepository.seedSalesProfile(makeSalesProfile(salesUserId));

    const suspend = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${salesUserId}/status`,
      headers: adminHeaders(),
      payload: { status: 'suspended' },
    });
    expect(suspend.statusCode).toBe(200);

    const blocked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'sales@example.com', password: 'password123' },
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json()).toMatchObject({ code: 'ACCOUNT_SUSPENDED' });

    const activate = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${salesUserId}/status`,
      headers: adminHeaders(),
      payload: { status: 'active' },
    });
    expect(activate.statusCode).toBe(200);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'sales@example.com', password: 'password123' },
    });
    expect(login.statusCode).toBe(200);
  });

  it('404 tanpa profil, 403 non-admin, 400 status tak dikenal', async () => {
    const noProfile = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${plainUserId}/status`,
      headers: adminHeaders(),
      payload: { status: 'suspended' },
    });
    const forbidden = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${salesUserId}/status`,
      headers: { authorization: `Bearer ${plainToken}` },
      payload: { status: 'suspended' },
    });
    const invalid = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${salesUserId}/status`,
      headers: adminHeaders(),
      payload: { status: 'banned' },
    });

    expect(noProfile.statusCode).toBe(404);
    expect(forbidden.statusCode).toBe(403);
    expect(invalid.statusCode).toBe(400);
  });
});
