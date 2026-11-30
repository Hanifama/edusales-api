import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { InMemoryAccountRepository } from '../src/modules/account/account.repository.js';
import { InMemoryAppVersionRepository } from '../src/modules/app-versions/app-versions.repository.js';
import { InMemoryAuditLogRepository } from '../src/modules/audit-logs/audit-logs.repository.js';
import {
  InMemoryAuthUserRepository,
  InMemoryOAuthAccountRepository,
  InMemoryOtpRepository,
  InMemoryRoleRepository,
} from '../src/modules/auth/auth.repository.js';
import type { WhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import { EmailService } from '../src/modules/email/email.service.js';
import { WhatsappService } from '../src/modules/whatsapp/whatsapp.service.js';
import { InMemoryCatalogRepository } from '../src/modules/catalog/catalog.repository.js';
import { InMemoryCommissionRepository } from '../src/modules/commissions/commissions.repository.js';
import { InMemoryDashboardRepository } from '../src/modules/dashboard/dashboard.repository.js';
import { InMemoryFollowUpRepository } from '../src/modules/follow-ups/follow-ups.repository.js';
import { InMemoryHelpRepository } from '../src/modules/help/help.repository.js';
import { InMemoryKycRepository } from '../src/modules/onboarding/onboarding.repository.js';
import { InMemoryMaterialRepository } from '../src/modules/materials/materials.repository.js';
import { InMemoryNotificationRepository } from '../src/modules/notifications/notifications.repository.js';
import { InMemoryOnlineRepository } from '../src/modules/online/online.repository.js';
import { InMemoryRegionRepository } from '../src/modules/regions/regions.repository.js';
import { InMemorySaleRepository } from '../src/modules/sales/sales.repository.js';
import {
  InMemoryStoreActivityRepository,
  InMemoryStoreRepository,
} from '../src/modules/stores/stores.repository.js';
import { InMemoryTicketRepository } from '../src/modules/tickets/tickets.repository.js';
import { InMemoryTrainingRepository } from '../src/modules/training/training.repository.js';
import { InMemoryVisitRepository } from '../src/modules/visits/visits.repository.js';
import {
  BadRequestError,
  ServiceUnavailableError,
  mapInfrastructureError,
} from '../src/shared/errors.js';
import {
  buildStubGoogleVerifier,
  buildTestApp,
  registerVerifiedUser,
  testEnv,
} from './helpers.js';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';

let app: FastifyInstance;
let notifier: InMemoryWhatsappNotifier;
let token = '';

beforeAll(async () => {
  const ctx = await buildTestApp();
  app = ctx.app;
  notifier = ctx.notifier;

  const user = await registerVerifiedUser(app, notifier, {
    name: 'Error Probe',
    email: 'errorprobe@example.com',
    username: 'error_probe',
    password: 'password123',
    phone: '0812-9900-0001',
  });
  token = user.token;
});

afterAll(async () => {
  await app.close();
});

const headers = () => ({ authorization: `Bearer ${token}` });

describe('mapInfrastructureError', () => {
  it('memetakan duplikat pg menjadi 409 yang jelas', () => {
    const mapped = mapInfrastructureError({ code: '23505' });

    expect(mapped?.statusCode).toBe(409);
    expect(mapped?.code).toBe('CONFLICT');
  });

  it('memetakan kelebihan panjang pg menjadi 400 yang jelas', () => {
    const mapped = mapInfrastructureError({ code: '22001' });

    expect(mapped?.statusCode).toBe(400);
    expect(mapped?.code).toBe('BAD_REQUEST');
  });

  it('memetakan database tak terjangkau menjadi 503', () => {
    for (const code of ['ECONNREFUSED', 'ENOTFOUND', '3D000', '28P01', '53300']) {
      const mapped = mapInfrastructureError({ code });

      expect(mapped?.statusCode).toBe(503);
      expect(mapped?.code).toBe('DATABASE_GANGGUAN');
    }
  });

  it('memetakan JSON rusak dan 413 fastify ke Bahasa Indonesia', () => {
    const badJson = mapInfrastructureError({ code: 'FST_ERR_CTP_INVALID_JSON_BODY' });
    const tooLarge = mapInfrastructureError({ statusCode: 413 });

    expect(badJson?.statusCode).toBe(400);
    expect(badJson?.message).toBe('Format JSON tidak valid.');
    expect(tooLarge?.statusCode).toBe(413);
    expect(tooLarge?.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('meneruskan AppError dan mengembalikan null untuk yang tak dikenal', () => {
    const appError = new BadRequestError('Contoh.');

    expect(mapInfrastructureError(appError)).toBe(appError);
    expect(mapInfrastructureError(new Error('aneh'))).toBeNull();
    expect(mapInfrastructureError(null)).toBeNull();
    expect(mapInfrastructureError('string')).toBeNull();
  });
});

describe('Respons error HTTP', () => {
  it('JSON rusak dibalas 400 Bahasa Indonesia', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{"identifier": "aha',
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'BAD_REQUEST', message: 'Format JSON tidak valid.' });
  });

  it('berkas di atas 50 MB dibalas 413 yang jelas', async () => {
    const boundary = '----batas-uji-413';
    const big = Buffer.alloc(51 * 1024 * 1024, 0);
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="besar.mp4"\r\n` +
          'Content-Type: video/mp4\r\n\r\n',
      ),
      big,
      Buffer.from(
        `\r\n--${boundary}\r\nContent-Disposition: form-data; name="folder"\r\n\r\nonline\r\n--${boundary}--\r\n`,
      ),
    ]);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  }, 30000);
});

describe('Gangguan notifikasi WhatsApp', () => {
  it('WhatsappService melempar 503 saat belum terhubung', async () => {
    const idle = new WhatsappService({ authDir: 'auth_info_tidak_dipakai' });

    expect(idle.getConnectionStatus()).toBe(false);
    expect(idle.getQRCode()).toBeNull();
    await expect(idle.sendOtp('081200000001', '123456')).rejects.toMatchObject({
      statusCode: 503,
      code: 'WA_NOT_CONNECTED',
    });
  });

  it('register gagal 503 tanpa menjebak cooldown', async () => {
    const throwing: WhatsappNotifier = {
      sendOtp: async () => {
        throw new ServiceUnavailableError('NOTIF_GANGGUAN', 'Layanan WhatsApp sedang gangguan.');
      },
    };
    const authUserRepository = new InMemoryAuthUserRepository();
    const otpRepository = new InMemoryOtpRepository();
    const failingApp = await buildApp({
      env: testEnv,
      authUserRepository,
      oauthAccountRepository: new InMemoryOAuthAccountRepository(),
      accountRepository: new InMemoryAccountRepository(),
      otpRepository,
      roleRepository: new InMemoryRoleRepository(),
      catalogRepository: new InMemoryCatalogRepository(),
      storeRepository: new InMemoryStoreRepository(),
      visitRepository: new InMemoryVisitRepository(),
      saleRepository: new InMemorySaleRepository(),
      kycRepository: new InMemoryKycRepository(),
      followUpRepository: new InMemoryFollowUpRepository(),
      onlineRepository: new InMemoryOnlineRepository(),
      storeActivityRepository: new InMemoryStoreActivityRepository(),
      commissionRepository: new InMemoryCommissionRepository(),
      notificationRepository: new InMemoryNotificationRepository(),
      dashboardRepository: new InMemoryDashboardRepository(),
      trainingRepository: new InMemoryTrainingRepository(),
      ticketRepository: new InMemoryTicketRepository(),
      helpRepository: new InMemoryHelpRepository(),
      materialRepository: new InMemoryMaterialRepository(),
      regionRepository: new InMemoryRegionRepository(),
      appVersionRepository: new InMemoryAppVersionRepository(),
      auditLogRepository: new InMemoryAuditLogRepository(),
      googleVerifier: buildStubGoogleVerifier(),
      whatsappNotifier: throwing,
    });
    try {
      const res = await failingApp.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          name: 'Gagal Kirim',
          email: 'gagalkirim@example.com',
          username: 'gagal_kirim',
          password: 'password123',
          phone: '0812-9900-0002',
        },
      });

      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ code: 'NOTIF_GANGGUAN' });

      // OTP yang gagal terkirim dibatalkan: tidak ada yang aktif menjegal retry.
      const user = await authUserRepository.findByEmail('gagalkirim@example.com');
      const active = user
        ? await otpRepository.findActiveOtpByUser(user.id, 'phone_verification')
        : null;
      expect(active).toBeNull();
    } finally {
      await failingApp.close();
    }
  });
});
