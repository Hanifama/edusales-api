import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryAccountRepository } from '../src/modules/account/account.repository.js';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryDashboardRepository } from '../src/modules/dashboard/dashboard.repository.js';
import type { InMemoryNotificationRepository } from '../src/modules/notifications/notifications.repository.js';
import type { InMemoryOnlineRepository } from '../src/modules/online/online.repository.js';
import type { InMemorySaleRepository } from '../src/modules/sales/sales.repository.js';
import type { InMemoryVisitRepository } from '../src/modules/visits/visits.repository.js';
import { remainingDaysInPeriod } from '../src/shared/dates.js';
import {
  buildDashboardTestContext,
  makeNotification,
  makeOnlineActivity,
  makeOnlineEvidence,
  makeSale,
  makeSaleItem,
  makeSalesProfile,
  makeVisit,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let dashboardRepository: InMemoryDashboardRepository;
let accountRepository: InMemoryAccountRepository;
let notificationRepository: InMemoryNotificationRepository;
let visitRepository: InMemoryVisitRepository;
let saleRepository: InMemorySaleRepository;
let onlineRepository: InMemoryOnlineRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let salesAToken = '';
let salesBToken = '';
let salesAId = '';
let salesBId = '';

const salesAHeaders = () => ({ authorization: `Bearer ${salesAToken}` });
const salesBHeaders = () => ({ authorization: `Bearer ${salesBToken}` });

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
  const ctx = await buildDashboardTestContext();
  app = ctx.app;
  dashboardRepository = ctx.dashboardRepository;
  accountRepository = ctx.accountRepository;
  notificationRepository = ctx.notificationRepository;
  visitRepository = ctx.visitRepository;
  saleRepository = ctx.saleRepository;
  onlineRepository = ctx.onlineRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const salesA = await registerVerifiedUser(app, notifier, {
    name: 'Sales Alfa',
    email: 'alfa@example.com',
    username: 'sales_alfa',
    password: 'password123',
    phone: '0812-9920-0001',
  });
  roleRepository.seedUserRole(salesA.userId, 'sales_fl');
  salesAToken = await loginAndGetToken('alfa@example.com');
  salesAId = salesA.userId;
  accountRepository.seedSalesProfile(
    makeSalesProfile(salesAId, { salesCode: 'EDU-000123', channel: 'FL', channelLabel: 'Sales Lapangan (FL)' }),
  );

  const salesB = await registerVerifiedUser(app, notifier, {
    name: 'Sales Beta',
    email: 'beta@example.com',
    username: 'sales_beta',
    password: 'password123',
    phone: '0812-9920-0002',
  });
  roleRepository.seedUserRole(salesB.userId, 'sales_ol');
  salesBToken = await loginAndGetToken('beta@example.com');
  salesBId = salesB.userId;
  accountRepository.seedSalesProfile(
    makeSalesProfile(salesBId, {
      salesCode: 'EDU-000124',
      channel: 'OL',
      channelLabel: 'Sales Online (OL)',
      name: 'Sales Beta',
    }),
  );

  dashboardRepository.seedFixtures({
    visitsToday: 3,
    activeStores: 5,
    unpaidCommissions: 2070000,
    visitsInPeriod: 30,
    validatedSalesInPeriod: 37500000,
    distinctStoresInPeriod: 24,
    onlineCounts: {
      total: 10,
      approved: 7,
      inReview: 2,
      rejected: 1,
      byType: { posting: 4, live: 2, ads: 1, chat: 2, marketplace: 1 },
    },
    onlinePrevious: { total: 8, approved: 6 },
    targets: [
      { metric: 'visits', value: 40, breakdown: null },
      { metric: 'sales', value: 50000000, breakdown: null },
      { metric: 'stores', value: 25, breakdown: null },
      {
        metric: 'activities',
        value: 40,
        breakdown: { posting: 15, live: 8, ads: 5, chat: 6, marketplace: 6 },
      },
    ],
  });

  notificationRepository.seedNotification(
    makeNotification({ id: 'n-a1', salesId: salesAId, channel: 'FL' }),
  );

  visitRepository.storeNames.set('store-a', { name: 'Toko Alfa', region: 'Jakarta Selatan' });
  const now = Date.now();
  visitRepository.seedVisit(
    makeVisit(salesAId, 'store-a', {
      id: 'v-1',
      clientRequestId: 'req-v-1',
      at: new Date(now - 2 * 60 * 60 * 1000),
      status: 'approved',
    }),
    ['http://localhost:3001/uploads/visits/v1.png'],
  );
  saleRepository.seedSale(
    makeSale(salesAId, 'store-a', {
      id: 'j-1',
      clientRequestId: 'req-j-1',
      at: new Date(now - 1 * 60 * 60 * 1000),
      status: 'submitted',
      total: 230000,
    }),
    { items: [makeSaleItem({ quantity: 10 })], evidence: [], events: [] },
  );

  onlineRepository.seedActivity(
    makeOnlineActivity(salesBId, {
      id: 'o-1',
      clientRequestId: 'req-o-1',
      at: new Date(now - 3 * 60 * 60 * 1000),
      status: 'approved',
    }),
    { evidence: [makeOnlineEvidence()], events: [] },
  );
  onlineRepository.seedActivity(
    makeOnlineActivity(salesBId, {
      id: 'o-2',
      clientRequestId: 'req-o-2',
      type: 'live',
      title: 'Live – Madu Hutan Sumbawa',
      platform: 'TikTok Live',
      at: new Date(now - 26 * 60 * 60 * 1000),
      status: 'submitted',
    }),
    { evidence: [], events: [] },
  );
});

afterAll(async () => {
  await app.close();
});

describe('GET /api/v1/dashboard/home', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/dashboard/home' });
    expect(res.statusCode).toBe(401);
  });

  it('mengembalikan beranda lapangan sesuai profil', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/home',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        channel: string;
        data: {
          salesCode: string;
          hasUnreadNotifications: boolean;
          visitsToday: number;
          activeStores: number;
          targetPercent: number;
          estimatedCommission: number;
          recent: { id: string; kind: string; subtitle: string; status: string }[];
        };
      };
    };
    expect(body.data.channel).toBe('FL');
    expect(body.data.data.salesCode).toBe('EDU-000123');
    expect(body.data.data.hasUnreadNotifications).toBe(true);
    expect(body.data.data.visitsToday).toBe(3);
    expect(body.data.data.activeStores).toBe(5);
    expect(body.data.data.targetPercent).toBe(82);
    expect(body.data.data.estimatedCommission).toBe(2070000);
    expect(body.data.data.recent.map((item) => item.id)).toEqual(['j-1', 'v-1']);
    expect(body.data.data.recent[0]).toMatchObject({
      kind: 'sale',
      subtitle: 'Madu Hutan Sumbawa 10 botol',
      status: 'review',
    });
    expect(body.data.data.recent[1]).toMatchObject({
      kind: 'visit',
      subtitle: 'Toko Alfa',
      status: 'approved',
    });
  });

  it('mengembalikan beranda online sesuai profil', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/home',
      headers: salesBHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        channel: string;
        data: {
          name: string;
          hasUnreadNotifications: boolean;
          summary: {
            total: number;
            approved: number;
            target: number;
            targetPercent: number;
            totalTrend: { percent: number; direction: string } | null;
            approvedTrend: { percent: number; direction: string } | null;
          };
          recent: { activity_id: string }[];
        };
      };
    };
    expect(body.data.channel).toBe('OL');
    expect(body.data.data.name).toBe('Sales Beta');
    expect(body.data.data.hasUnreadNotifications).toBe(false);
    expect(body.data.data.summary.total).toBe(10);
    expect(body.data.data.summary.approved).toBe(7);
    expect(body.data.data.summary.target).toBe(40);
    expect(body.data.data.summary.targetPercent).toBe(18);
    expect(body.data.data.summary.totalTrend).toEqual({ percent: 25, direction: 'up' });
    expect(body.data.data.summary.approvedTrend).toEqual({ percent: 17, direction: 'up' });
    expect(body.data.data.recent.map((item) => item.activity_id)).toEqual(['o-1', 'o-2']);
  });

  it('channel eksplisit menimpa profil', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/home?channel=OL',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { channel: string } };
    expect(body.data.channel).toBe('OL');
  });
});

describe('GET /api/v1/dashboard/online-summary', () => {
  it('mengembalikan ringkasan periode berjalan', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/online-summary',
      headers: salesBHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { total: number; inReview: number; rejected: number; byType: Record<string, number> };
    };
    expect(body.data.total).toBe(10);
    expect(body.data.inReview).toBe(2);
    expect(body.data.rejected).toBe(1);
    expect(body.data.byType).toEqual({ posting: 4, live: 2, ads: 1, chat: 2, marketplace: 1 });
  });
});

describe('GET /api/v1/dashboard/target', () => {
  it('mengembalikan target lapangan satu periode', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/target?period=2026-11',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        periodName: string;
        dateRange: string;
        remainingDays: number;
        overallPercent: number;
        channel: string;
        metrics: { id: string; achieved: number; target: number }[];
        notes: string;
      };
    };
    expect(body.data.periodName).toBe('November 2026');
    expect(body.data.dateRange).toBe('1 Nov 2026 – 30 Nov 2026');
    expect(body.data.remainingDays).toBe(remainingDaysInPeriod('2026-11', new Date()));
    expect(body.data.overallPercent).toBe(82);
    expect(body.data.channel).toBe('FL');
    expect(body.data.metrics).toHaveLength(3);
    expect(body.data.metrics[0]).toMatchObject({ id: 'visits', achieved: 30, target: 40 });
    expect(body.data.notes).toContain('Tervalidasi');
  });

  it('mengembalikan target online plus breakdown jenis', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/target?period=2026-11',
      headers: salesBHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        channel: string;
        metrics: { id: string; achieved: number; target: number }[];
        onlineTypeBreakdown: { type: string; label: string; target: number }[];
      };
    };
    expect(body.data.channel).toBe('OL');
    expect(body.data.metrics).toHaveLength(1);
    expect(body.data.onlineTypeBreakdown).toHaveLength(5);
    expect(body.data.onlineTypeBreakdown[0]).toMatchObject({
      type: 'posting',
      label: 'Posting Media Sosial',
      target: 15,
    });
  });

  it('menolak periode salah format', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/target?period=November',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(400);
  });
});
