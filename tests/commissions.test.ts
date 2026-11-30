import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryCommissionRepository } from '../src/modules/commissions/commissions.repository.js';
import { toJakartaPeriod } from '../src/shared/dates.js';
import {
  buildCommissionTestContext,
  makeCommissionItem,
  makeDispute,
  makePayout,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let commissionRepository: InMemoryCommissionRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let salesAToken = '';
let salesBToken = '';
let adminToken = '';
let salesAId = '';
let salesBId = '';
let nextPayoutDate = '';

const salesAHeaders = () => ({ authorization: `Bearer ${salesAToken}` });
const salesBHeaders = () => ({ authorization: `Bearer ${salesBToken}` });
const adminHeaders = () => ({ authorization: `Bearer ${adminToken}` });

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
  const ctx = await buildCommissionTestContext();
  app = ctx.app;
  commissionRepository = ctx.commissionRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const salesA = await registerVerifiedUser(app, notifier, {
    name: 'Sales Alfa',
    email: 'alfa@example.com',
    username: 'sales_alfa',
    password: 'password123',
    phone: '0812-9900-0001',
  });
  roleRepository.seedUserRole(salesA.userId, 'sales_fl');
  salesAToken = await loginAndGetToken('alfa@example.com');
  salesAId = salesA.userId;

  const salesB = await registerVerifiedUser(app, notifier, {
    name: 'Sales Beta',
    email: 'beta@example.com',
    username: 'sales_beta',
    password: 'password123',
    phone: '0812-9900-0002',
  });
  roleRepository.seedUserRole(salesB.userId, 'sales_fl');
  salesBToken = await loginAndGetToken('beta@example.com');
  salesBId = salesB.userId;

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin Komisi',
    email: 'adminkomisi@example.com',
    username: 'admin_komisi',
    password: 'password123',
    phone: '0812-9900-0003',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  adminToken = await loginAndGetToken('adminkomisi@example.com');

  commissionRepository.seedItem(
    makeCommissionItem(salesAId, {
      id: 'comm-a1',
      period: '2026-11',
      referenceNumber: 'INV-A-001',
      status: 'estimated',
      commissionAmount: 24000,
    }),
  );
  commissionRepository.seedItem(
    makeCommissionItem(salesAId, {
      id: 'comm-a2',
      period: '2026-11',
      referenceNumber: 'INV-A-002',
      productName: 'Toner Alami 100 ml',
      status: 'approved',
      commissionAmount: 100000,
    }),
  );
  commissionRepository.seedItem(
    makeCommissionItem(salesAId, {
      id: 'comm-a3',
      period: '2026-10',
      referenceNumber: 'INV-A-000',
      status: 'paid',
      commissionAmount: 1800000,
      payoutId: 'pay-a1',
    }),
  );
  commissionRepository.seedItem(
    makeCommissionItem(salesBId, {
      id: 'comm-b1',
      referenceNumber: 'INV-B-001',
      status: 'estimated',
      commissionAmount: 50000,
    }),
  );

  commissionRepository.seedPayout(
    makePayout(salesAId, { id: 'pay-a1', payoutNumber: 'PAY-A-001' }),
  );
  nextPayoutDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  commissionRepository.seedPayout(
    makePayout(salesAId, {
      id: 'pay-a2',
      payoutNumber: 'PAY-A-002',
      periodLabel: 'Periode November 2026',
      scheduledDate: nextPayoutDate,
      paidAt: null,
      status: 'preparing',
      grossAmount: 124000,
      taxDeduction: 3100,
      adminFee: 2500,
      netAmount: 118400,
      transferReference: null,
    }),
  );

  commissionRepository.seedDispute(makeDispute(salesAId, { id: 'disp-a1' }));
});

afterAll(async () => {
  await app.close();
});

describe('GET /api/v1/commissions/summary', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/commissions/summary' });
    expect(res.statusCode).toBe(401);
  });

  it('menjumlahkan per kelompok status satu periode', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/summary?period=2026-11',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        period: string;
        periodLabel: string;
        estimatedTotal: number;
        approvedTotal: number;
        paidTotal: number;
        nextPayoutDate: string | null;
      };
    };
    expect(body.data.period).toBe('2026-11');
    expect(body.data.periodLabel).toBe('November 2026');
    expect(body.data.estimatedTotal).toBe(24000);
    expect(body.data.approvedTotal).toBe(100000);
    expect(body.data.paidTotal).toBe(0);
    expect(body.data.nextPayoutDate).toBe(nextPayoutDate);
  });

  it('default periode bulan berjalan dan menolak format salah', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/summary',
      headers: salesAHeaders(),
    });
    const bad = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/summary?period=2026-13',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { period: string } };
    expect(body.data.period).toBe(toJakartaPeriod(new Date()));
    expect(bad.statusCode).toBe(400);
  });

  it('filter salesId hanya untuk staf', async () => {
    const staff = await app.inject({
      method: 'GET',
      url: `/api/v1/commissions/summary?period=2026-11&salesId=${salesBId}`,
      headers: adminHeaders(),
    });
    const forbidden = await app.inject({
      method: 'GET',
      url: `/api/v1/commissions/summary?period=2026-11&salesId=${salesBId}`,
      headers: salesAHeaders(),
    });

    expect(staff.statusCode).toBe(200);
    const staffBody = staff.json() as { data: { estimatedTotal: number } };
    expect(staffBody.data.estimatedTotal).toBe(50000);
    expect(forbidden.statusCode).toBe(403);
  });
});

describe('GET /api/v1/commissions/items', () => {
  it('sales hanya melihat rincian miliknya sendiri', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/items',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { commission_id: string }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(3);
    expect(body.data.map((item) => item.commission_id)).not.toContain('comm-b1');
  });

  it('staf melihat semua rincian', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/items',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { pagination: { total_items: number } };
    expect(body.pagination.total_items).toBe(4);
  });

  it('menyaring q, status, dan periode', async () => {
    const byQuery = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/items?q=toner',
      headers: salesAHeaders(),
    });
    const byStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/items?status=paid',
      headers: salesAHeaders(),
    });
    const byPeriod = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/items?period=2026-10',
      headers: salesAHeaders(),
    });

    const queryBody = byQuery.json() as { data: { commission_id: string }[] };
    const statusBody = byStatus.json() as { data: { commission_id: string }[] };
    const periodBody = byPeriod.json() as { data: { commission_id: string }[] };
    expect(queryBody.data.map((item) => item.commission_id)).toEqual(['comm-a2']);
    expect(statusBody.data.map((item) => item.commission_id)).toEqual(['comm-a3']);
    expect(periodBody.data.map((item) => item.commission_id)).toEqual(['comm-a3']);
  });
});

describe('GET /api/v1/commissions/payouts', () => {
  it('mengembalikan payout dengan rekening tersamar', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/payouts',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { payout_id: string; maskedAccount: string; itemsCount: number }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(2);
    expect(body.data[0]?.maskedAccount).toBe('1234 •••• 890');
    expect(body.data[0]?.maskedAccount).not.toContain('1234567890');
    const paid = body.data.find((item) => item.payout_id === 'pay-a1');
    expect(paid?.itemsCount).toBe(1);
  });

  it('menyaring status payout', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/payouts?status=success',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { payout_id: string }[] };
    expect(body.data.map((item) => item.payout_id)).toEqual(['pay-a1']);
  });
});

describe('GET /api/v1/commissions/payouts/:id', () => {
  it('mengembalikan detail beserta item transaksinya', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/payouts/pay-a1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { items: { commission_id: string }[]; transferReference: string };
    };
    expect(body.data.items.map((item) => item.commission_id)).toEqual(['comm-a3']);
    expect(body.data.transferReference).toBe('TRX-SEED-001');
  });

  it('include=none mengosongkan item', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/payouts/pay-a1?include=none',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { items: unknown[] } };
    expect(body.data.items).toEqual([]);
  });

  it('404 untuk payout milik sales lain, kecuali staf', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/payouts/pay-a1',
      headers: salesBHeaders(),
    });
    const staff = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/payouts/pay-a1',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(404);
    expect(staff.statusCode).toBe(200);
  });
});

describe('GET /api/v1/commissions/disputes', () => {
  it('mengembalikan sengketa milik sendiri', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/commissions/disputes',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { ticketNumber: string }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(1);
    expect(body.data[0]?.ticketNumber).toBe('DSP-202611-001');
  });
});

describe('POST /api/v1/commissions/disputes', () => {
  it('mengajukan sengketa dengan nomor tiket berurutan', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/commissions/disputes',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-disp-baru-1',
        category: 'wrong_amount',
        saleReference: 'INV-A-001',
        description: 'Nilai komisi terpotong tidak sesuai ketentuan skema.',
        expectedAmount: 30000,
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { dispute: { ticketNumber: string; status: string }; created: boolean };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.dispute.ticketNumber).toMatch(/^DSP-\d{6}-\d{3}$/);
    expect(body.data.dispute.status).toBe('submitted');
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/commissions/disputes',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-disp-baru-1',
        category: 'wrong_amount',
        saleReference: 'INV-A-001',
        description: 'Nilai komisi terpotong tidak sesuai ketentuan skema.',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { created: boolean } };
    expect(body.data.created).toBe(false);
  });

  it('409 bila clientRequestId dipakai user lain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/commissions/disputes',
      headers: salesBHeaders(),
      payload: {
        clientRequestId: 'req-disp-baru-1',
        category: 'other',
        saleReference: '',
        description: 'Kendala komisi lainnya yang cukup panjang.',
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it('menolak body yang tidak valid', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/commissions/disputes',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-disp-gagal-1',
        category: 'other',
        saleReference: '',
        description: 'pendek',
      },
    });

    expect(res.statusCode).toBe(400);
  });
});
