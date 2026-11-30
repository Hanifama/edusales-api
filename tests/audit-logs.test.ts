import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryAuditLogRepository } from '../src/modules/audit-logs/audit-logs.repository.js';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import {
  buildAuditLogTestContext,
  makeAuditLog,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let auditLogRepository: InMemoryAuditLogRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let adminToken = '';
let salesToken = '';
let salesUserId = '';

beforeAll(async () => {
  const ctx = await buildAuditLogTestContext();
  app = ctx.app;
  auditLogRepository = ctx.auditLogRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin Audit',
    email: 'adminaudit@example.com',
    username: 'admin_audit',
    password: 'password123',
    phone: '0812-9800-0071',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  const adminLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier: 'adminaudit@example.com', password: 'password123' },
  });
  adminToken = (adminLogin.json() as { data: { token: string } }).data.token;

  const sales = await registerVerifiedUser(app, notifier, {
    name: 'Sales Audit',
    email: 'salesaudit@example.com',
    username: 'sales_audit',
    password: 'password123',
    phone: '0812-9800-0072',
  });
  salesToken = sales.token;
  salesUserId = sales.userId;
});

afterAll(async () => {
  await app.close();
});

const adminHeaders = () => ({ authorization: `Bearer ${adminToken}` });
const salesHeaders = () => ({ authorization: `Bearer ${salesToken}` });

type LogRow = {
  module: string;
  action: string;
  method: string | null;
  path: string | null;
  outcome: string;
  statusCode: number | null;
  userId: string | null;
  targetType: string | null;
  targetId: string | null;
};

async function fetchLogs(query = ''): Promise<LogRow[]> {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/audit-logs${query}`,
    headers: adminHeaders(),
  });
  expect(res.statusCode).toBe(200);
  return (res.json() as { data: LogRow[] }).data;
}

describe('GET /api/v1/audit-logs', () => {
  it('menolak anonim dan non-admin', async () => {
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/audit-logs' });
    const sales = await app.inject({
      method: 'GET',
      url: '/api/v1/audit-logs',
      headers: salesHeaders(),
    });

    expect(anonymous.statusCode).toBe(401);
    expect(sales.statusCode).toBe(403);
  });

  it('hook HTTP mencatat setiap hit beserta modul dan aktor', async () => {
    await app.inject({ method: 'GET', url: '/api/v1/regions' });
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'salesaudit@example.com', password: 'salah-salah' },
    });

    const logs = await fetchLogs();
    const regionsHit = logs.find(
      (row) => row.method === 'GET' && row.path === '/api/v1/regions',
    );
    const failedLogin = logs.find(
      (row) => row.method === 'POST' && row.path === '/api/v1/auth/login' && row.outcome === 'client_error',
    );

    expect(regionsHit).toMatchObject({ module: 'regions', outcome: 'success', statusCode: 200 });
    expect(failedLogin).toMatchObject({ module: 'auth', outcome: 'client_error', statusCode: 401 });
  });

  it('aksi bisnis login tercatat dengan target user', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { identifier: 'salesaudit@example.com', password: 'password123' },
    });

    const logs = await fetchLogs('?module=auth');
    const loginEvent = logs.find((row) => row.action === 'login' && row.method === null);

    expect(loginEvent).toMatchObject({
      module: 'auth',
      outcome: 'success',
      userId: salesUserId,
      targetType: 'user',
      targetId: salesUserId,
    });
  });

  it('filter modul, hasil, user, dan pencarian bekerja', async () => {
    auditLogRepository.seedAuditLog(
      makeAuditLog({ id: 'audit-x1', module: 'sales', action: 'request.correction', outcome: 'success' }),
    );

    const byModule = await fetchLogs('?module=sales');
    const byOutcome = await fetchLogs('?outcome=client_error');
    const byUser = await fetchLogs(`?userId=${salesUserId}`);
    const byQuery = await fetchLogs('?q=request.correction');

    expect(byModule.every((row) => row.module === 'sales')).toBe(true);
    expect(byModule.length).toBeGreaterThanOrEqual(1);
    expect(byOutcome.every((row) => row.outcome === 'client_error')).toBe(true);
    expect(byUser.every((row) => row.userId === salesUserId)).toBe(true);
    expect(byQuery.map((row) => row.action)).toContain('request.correction');
  });

  it('400 untuk rentang tanggal tidak valid', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/audit-logs?from=bukan-tanggal',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(400);
  });
});
