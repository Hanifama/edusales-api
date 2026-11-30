import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { OAuth2Client } from 'google-auth-library';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Env } from './config/env.js';
import {
  type AccountRepository,
  PgAccountRepository,
} from './modules/account/account.repository.js';
import { createAdminRoutes } from './modules/admin/admin.routes.js';
import { AdminService } from './modules/admin/admin.service.js';
import { createAccountRoutes } from './modules/account/account.routes.js';
import { AccountService } from './modules/account/account.service.js';
import { GoogleAuthService, type GoogleVerifier } from './modules/auth/auth.google.js';
import { type WhatsappNotifier } from './modules/auth/auth.notif.js';
import { createAuthRoutes } from './modules/auth/auth.routes.js';
import {
  type AuthUserRepository,
  type OAuthAccountRepository,
  type OtpRepository,
  PgAuthUserRepository,
  PgOAuthAccountRepository,
  PgOtpRepository,
  PgRoleRepository,
  type RoleRepository,
} from './modules/auth/auth.repository.js';
import { AuthService, DEFAULT_OTP_OPTIONS, type OtpOptions } from './modules/auth/auth.service.js';
import { SessionService } from './modules/auth/auth.session.js';
import {
  PgAuditLogRepository,
  type AuditLogRepository,
} from './modules/audit-logs/audit-logs.repository.js';
import { createAuditLogRoutes } from './modules/audit-logs/audit-logs.routes.js';
import { AuditLogService } from './modules/audit-logs/audit-logs.service.js';
import {
  PgAppVersionRepository,
  type AppVersionRepository,
} from './modules/app-versions/app-versions.repository.js';
import { createAppVersionRoutes } from './modules/app-versions/app-versions.routes.js';
import { AppVersionService } from './modules/app-versions/app-versions.service.js';
import {
  type CatalogRepository,
  PgCatalogRepository,
} from './modules/catalog/catalog.repository.js';
import { createCatalogRoutes } from './modules/catalog/catalog.routes.js';
import {
  PgDashboardRepository,
  type DashboardRepository,
} from './modules/dashboard/dashboard.repository.js';
import { createDashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { DashboardService } from './modules/dashboard/dashboard.service.js';
import {
  PgCommissionRepository,
  type CommissionRepository,
} from './modules/commissions/commissions.repository.js';
import { createCommissionRoutes } from './modules/commissions/commissions.routes.js';
import { CommissionService } from './modules/commissions/commissions.service.js';
import {
  PgFollowUpRepository,
  type FollowUpRepository,
} from './modules/follow-ups/follow-ups.repository.js';
import { createFollowUpRoutes } from './modules/follow-ups/follow-ups.routes.js';
import { PgHelpRepository, type HelpRepository } from './modules/help/help.repository.js';
import { createHelpRoutes } from './modules/help/help.routes.js';
import { HelpService } from './modules/help/help.service.js';
import { FollowUpService } from './modules/follow-ups/follow-ups.service.js';
import { CatalogService } from './modules/catalog/catalog.service.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { OnboardingReviewService } from './modules/onboarding/onboarding.review.js';
import { createOnboardingRoutes } from './modules/onboarding/onboarding.routes.js';
import { PgOnlineRepository, type OnlineRepository } from './modules/online/online.repository.js';
import { createOnlineRoutes } from './modules/online/online.routes.js';
import { OnlineService } from './modules/online/online.service.js';
import { OnboardingService } from './modules/onboarding/onboarding.service.js';
import {
  PgKycRepository,
  type KycRepository,
} from './modules/onboarding/onboarding.repository.js';
import {
  PgNotificationRepository,
  type NotificationRepository,
} from './modules/notifications/notifications.repository.js';
import {
  PgMaterialRepository,
  type MaterialRepository,
} from './modules/materials/materials.repository.js';
import { createMaterialRoutes } from './modules/materials/materials.routes.js';
import { MaterialService } from './modules/materials/materials.service.js';
import {
  PgRegionRepository,
  type RegionRepository,
} from './modules/regions/regions.repository.js';
import { createRegionRoutes } from './modules/regions/regions.routes.js';
import { RegionService } from './modules/regions/regions.service.js';
import { createNotificationRoutes } from './modules/notifications/notifications.routes.js';
import { NotificationService } from './modules/notifications/notifications.service.js';
import { landingRoutes } from './modules/landing/landing.routes.js';
import { docsPlugin } from './plugins/docs.js';
import { jwtPlugin } from './plugins/jwt.js';
import { createStoreRoutes } from './modules/stores/stores.routes.js';
import { StoreService } from './modules/stores/stores.service.js';
import {
  PgSaleRepository,
  type SaleRepository,
} from './modules/sales/sales.repository.js';
import { createSaleRoutes } from './modules/sales/sales.routes.js';
import { SaleService } from './modules/sales/sales.service.js';
import {
  PgStoreActivityRepository,
  PgStoreRepository,
  type StoreActivityRepository,
  type StoreRepository,
} from './modules/stores/stores.repository.js';
import {
  PgTrainingRepository,
  type TrainingRepository,
} from './modules/training/training.repository.js';
import { PgTicketRepository, type TicketRepository } from './modules/tickets/tickets.repository.js';
import { createTicketRoutes } from './modules/tickets/tickets.routes.js';
import { TicketService } from './modules/tickets/tickets.service.js';
import { createTrainingRoutes } from './modules/training/training.routes.js';
import { TrainingService } from './modules/training/training.service.js';
import { createUploadRoutes } from './modules/uploads/uploads.routes.js';
import { UploadService } from './modules/uploads/uploads.service.js';
import {
  PgVisitRepository,
  type VisitRepository,
} from './modules/visits/visits.repository.js';
import { createVisitRoutes } from './modules/visits/visits.routes.js';
import { VisitService } from './modules/visits/visits.service.js';
import { postgresPlugin } from './plugins/postgres.js';
import { notifKeyPlugin } from './plugins/notif-key.js';
import { EmailService, type EmailNotifier } from './modules/email/email.service.js';
import { createEmailRoutes } from './modules/email/email.routes.js';
import { WhatsappService } from './modules/whatsapp/whatsapp.service.js';
import { createWhatsappRoutes } from './modules/whatsapp/whatsapp.routes.js';
import { createPairingRoutes } from './modules/whatsapp/whatsapp.pairing.js';
import { mapInfrastructureError } from './shared/errors.js';
import { errorEnvelope, toFieldErrors } from './shared/envelope.js';

export interface BuildAppOptions {
  env: Env;
  // Diisi di tests agar tidak butuh database / Google beneran.
  // Kalau kosong, aplikasi memakai Postgres + Google asli.
  authUserRepository?: AuthUserRepository;
  oauthAccountRepository?: OAuthAccountRepository;
  accountRepository?: AccountRepository;
  otpRepository?: OtpRepository;
  roleRepository?: RoleRepository;
  catalogRepository?: CatalogRepository;
  storeRepository?: StoreRepository;
  visitRepository?: VisitRepository;
  saleRepository?: SaleRepository;
  kycRepository?: KycRepository;
  followUpRepository?: FollowUpRepository;
  onlineRepository?: OnlineRepository;
  storeActivityRepository?: StoreActivityRepository;
  commissionRepository?: CommissionRepository;
  notificationRepository?: NotificationRepository;
  dashboardRepository?: DashboardRepository;
  trainingRepository?: TrainingRepository;
  ticketRepository?: TicketRepository;
  helpRepository?: HelpRepository;
  materialRepository?: MaterialRepository;
  regionRepository?: RegionRepository;
  appVersionRepository?: AppVersionRepository;
  auditLogRepository?: AuditLogRepository;
  googleVerifier?: GoogleVerifier;
  whatsappNotifier?: WhatsappNotifier;
  emailNotifier?: EmailNotifier;
  otpOptions?: OtpOptions;
}

/**
 * Merakit instance Fastify: validator zod, error handler, plugin global,
 * dan semua modul rute. Dependensi opsional dipakai tests untuk injeksi.
 */
export async function buildApp({
  env,
  authUserRepository,
  oauthAccountRepository,
  accountRepository,
  otpRepository,
  roleRepository,
  catalogRepository,
  storeRepository,
  visitRepository,
  saleRepository,
  kycRepository,
  followUpRepository,
  onlineRepository,
  storeActivityRepository,
  commissionRepository,
  notificationRepository,
  dashboardRepository,
  trainingRepository,
  ticketRepository,
  helpRepository,
  materialRepository,
  regionRepository,
  appVersionRepository,
  auditLogRepository,
  googleVerifier,
  whatsappNotifier,
  emailNotifier,
  otpOptions,
}: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: env.NODE_ENV !== 'test',
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Fastify 5 mengetik `err` sebagai `unknown`, jadi setiap cabang dipersempit dulu.
  // Semua error dibalas dalam envelope standar agar seragam dengan sukses.
  app.setErrorHandler((err, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply
        .code(400)
        .send(errorEnvelope('Validasi gagal', 'VALIDATION_ERROR', toFieldErrors(err.validation)));
    }

    // AppError dipakai apa adanya; error infrastruktur/dependensi yang
    // dikenal dipetakan jujur (409/400/503/413); sisanya 500 generik.
    const mapped = mapInfrastructureError(err);
    if (mapped) {
      return reply.code(mapped.statusCode).send(errorEnvelope(mapped.message, mapped.code));
    }

    const fallback = err as { statusCode?: unknown; code?: unknown; message?: unknown };
    const statusCode = typeof fallback.statusCode === 'number' ? fallback.statusCode : 500;
    const code = typeof fallback.code === 'string' ? fallback.code : 'INTERNAL_ERROR';
    if (statusCode >= 500) {
      request.log.error(err);
    }
    const message =
      statusCode >= 500
        ? 'Terjadi kesalahan pada server'
        : typeof fallback.message === 'string'
          ? fallback.message
          : 'Terjadi kesalahan';
    return reply.code(statusCode).send(errorEnvelope(message, code));
  });

  app.setNotFoundHandler((request, reply) => {
    return reply
      .code(404)
      .send(
        errorEnvelope(`Rute ${request.method} ${request.url} tidak ditemukan`, 'NOT_FOUND'),
      );
  });

  // Plugin global — didaftarkan sebelum rute agar hook-nya menangkap semua rute.
  await app.register(jwtPlugin, {
    secret: env.JWT_SECRET,
    expiresIn: env.JWT_EXPIRES_IN,
  });
  await app.register(docsPlugin);
  // Upload: satu file per request, maksimal 50 MB (batas per tipe di service).
  await app.register(multipart, { limits: { files: 1, fileSize: 50 * 1024 * 1024 } });
  // Serve read-only hasil upload di /uploads/<folder>/<file>.
  mkdirSync(resolve(env.UPLOAD_DIR), { recursive: true });
  await app.register(fastifyStatic, {
    root: resolve(env.UPLOAD_DIR),
    prefix: '/uploads/',
  });

  // Modul-modul API. Modul baru tinggal didaftarkan di sini.
  await app.register(healthRoutes, { prefix: '/health' });

  let users = authUserRepository;
  let oauth = oauthAccountRepository;
  let account = accountRepository;
  let otp = otpRepository;
  let role = roleRepository;
  let catalog = catalogRepository;
  let stores = storeRepository;
  let visits = visitRepository;
  let sales = saleRepository;
  let kyc = kycRepository;
  let followUps = followUpRepository;
  let online = onlineRepository;
  let storeActivities = storeActivityRepository;
  let commissions = commissionRepository;
  let notifications = notificationRepository;
  let dashboard = dashboardRepository;
  let training = trainingRepository;
  let tickets = ticketRepository;
  let help = helpRepository;
  let materials = materialRepository;
  let regions = regionRepository;
  let appVersions = appVersionRepository;
  let auditLogs = auditLogRepository;
  if (!users || !oauth || !account || !otp || !role || !catalog || !stores || !visits || !sales || !kyc || !followUps || !online || !storeActivities || !commissions || !notifications || !dashboard || !training || !tickets || !help || !materials || !regions || !appVersions || !auditLogs) {
    await app.register(postgresPlugin, { connectionString: env.DATABASE_URL });
    users ??= new PgAuthUserRepository(app.pg);
    oauth ??= new PgOAuthAccountRepository(app.pg);
    account ??= new PgAccountRepository(app.pg);
    otp ??= new PgOtpRepository(app.pg);
    role ??= new PgRoleRepository(app.pg);
    catalog ??= new PgCatalogRepository(app.pg);
    stores ??= new PgStoreRepository(app.pg);
    visits ??= new PgVisitRepository(app.pg);
    sales ??= new PgSaleRepository(app.pg);
    kyc ??= new PgKycRepository(app.pg);
    followUps ??= new PgFollowUpRepository(app.pg);
    online ??= new PgOnlineRepository(app.pg);
    storeActivities ??= new PgStoreActivityRepository(app.pg);
    commissions ??= new PgCommissionRepository(app.pg);
    notifications ??= new PgNotificationRepository(app.pg);
    dashboard ??= new PgDashboardRepository(app.pg);
    training ??= new PgTrainingRepository(app.pg);
    tickets ??= new PgTicketRepository(app.pg);
    help ??= new PgHelpRepository(app.pg);
    materials ??= new PgMaterialRepository(app.pg);
    regions ??= new PgRegionRepository(app.pg);
    appVersions ??= new PgAppVersionRepository(app.pg);
    auditLogs ??= new PgAuditLogRepository(app.pg);
  }
  const google = googleVerifier ?? new GoogleAuthService(new OAuth2Client(), env.GOOGLE_CLIENT_ID);
  // Notifikasi WhatsApp + email hidup seproses; OTP memanggil langsung tanpa HTTP.
  const waService = new WhatsappService({ authDir: env.WA_AUTH_DIR });
  const mailService = new EmailService({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.SMTP_FROM,
  });
  await app.register(notifKeyPlugin, { apiKey: env.NOTIF_KEY });
  // Dibuat paling awal agar bisa disuntik ke semua service yang mencatat aksi.
  const auditLogService = new AuditLogService(auditLogs);
  const authService = new AuthService(
    users,
    oauth,
    otp,
    whatsappNotifier ?? waService,
    role,
    // Kanal email default mengikuti env; opsi eksplisit (tests) menang.
    { ...DEFAULT_OTP_OPTIONS, emailEnabled: env.OTP_EMAIL_ENABLED === 'true', ...otpOptions },
    account,
    auditLogService,
    emailNotifier ?? mailService,
  );
  const sessionService = new SessionService(users, role, account, kyc, regions);
  await app.register(createAuthRoutes({ authService, google, sessionService }), {
    prefix: '/api/v1/auth',
  });

  const accountService = new AccountService(users, account, auditLogService);
  await app.register(createAccountRoutes({ accountService }), { prefix: '/api/v1/account' });

  const adminService = new AdminService(users, role, account, auditLogService);
  await app.register(createAdminRoutes({ adminService }), { prefix: '/api/v1/admin' });

  const catalogService = new CatalogService(catalog);
  await app.register(createCatalogRoutes({ catalogService }), { prefix: '/api/v1/catalog' });

  const storeService = new StoreService(stores, users, storeActivities);
  await app.register(createStoreRoutes({ storeService }), { prefix: '/api/v1/stores' });

  const uploadService = new UploadService(env.UPLOAD_DIR, env.PUBLIC_BASE_URL);
  await app.register(createUploadRoutes({ uploadService }), { prefix: '/api/v1/uploads' });

  const visitService = new VisitService(visits, stores);
  await app.register(createVisitRoutes({ visitService }), { prefix: '/api/v1/visits' });

  const saleService = new SaleService(sales, stores, catalog, visits, users, auditLogService);
  await app.register(createSaleRoutes({ saleService }), { prefix: '/api/v1/sales' });

  const onboardingService = new OnboardingService(kyc, regions, users, auditLogService);
  const reviewService = new OnboardingReviewService(kyc, users, role, account, regions, auditLogService);
  await app.register(createOnboardingRoutes({ onboardingService, reviewService }), {
    prefix: '/api/v1/onboarding',
  });

  const followUpService = new FollowUpService(followUps, stores);
  await app.register(createFollowUpRoutes({ followUpService }), {
    prefix: '/api/v1/follow-ups',
  });

  const onlineService = new OnlineService(online, catalog, users, env.UPLOAD_DIR);
  await app.register(createOnlineRoutes({ onlineService }), {
    prefix: '/api/v1/online-activities',
  });

  const commissionService = new CommissionService(commissions, auditLogService);
  await app.register(createCommissionRoutes({ commissionService }), {
    prefix: '/api/v1/commissions',
  });

  const notificationService = new NotificationService(notifications, account, auditLogService);
  await app.register(createNotificationRoutes({ notificationService }), {
    prefix: '/api/v1/notifications',
  });

  const dashboardService = new DashboardService(
    dashboard,
    visits,
    sales,
    online,
    account,
    notifications,
  );
  await app.register(createDashboardRoutes({ dashboardService }), {
    prefix: '/api/v1/dashboard',
  });

  const trainingService = new TrainingService(training, account);
  await app.register(createTrainingRoutes({ trainingService }), {
    prefix: '/api/v1/training',
  });

  const ticketService = new TicketService(tickets, users);
  await app.register(createTicketRoutes({ ticketService }), {
    prefix: '/api/v1/tickets',
  });

  const helpService = new HelpService(help);
  await app.register(createHelpRoutes({ helpService }), {
    prefix: '/api/v1/help',
  });

  const materialService = new MaterialService(materials);
  await app.register(createMaterialRoutes({ materialService }), {
    prefix: '/api/v1/materials',
  });

  const regionService = new RegionService(regions);
  await app.register(createRegionRoutes({ regionService }), {
    prefix: '/api/v1/regions',
  });

  const appVersionService = new AppVersionService(appVersions);
  await app.register(createAppVersionRoutes({ appVersionService }), {
    prefix: '/api/v1/app-versions',
  });

  await app.register(createAuditLogRoutes({ auditLogService }), {
    prefix: '/api/v1/audit-logs',
  });

  await app.register(createWhatsappRoutes({ whatsappService: waService }), {
    prefix: '/api/v1/whatsapp',
  });
  await app.register(createEmailRoutes({ emailService: mailService }), {
    prefix: '/api/v1/email',
  });
  // Halaman pairing WA publik (tanpa prefix, tanpa kunci header).
  await app.register(createPairingRoutes({ whatsappService: waService }));

  // Dipakai server.ts untuk start/stop koneksi WhatsApp di luar tests.
  app.decorate('whatsapp', waService);
  app.addHook('onClose', async () => {
    await waService.stop();
  });

  // Jejak HTTP otomatis: setiap respons dicatat tanpa menunda pengiriman
  // (fire-and-forget) dan tanpa pernah menggagalkan request. Dilewati:
  // health, dokumentasi, pairing (refresh otomatis tiap detik), dan
  // unduh berkas statis agar tidak berisik.
  app.addHook('onResponse', (request, reply, done) => {
    const rawPath = request.url.split('?')[0] ?? request.url;
    const skipAudit =
      rawPath === '/health' ||
      rawPath === '/docs' ||
      rawPath === '/openapi.json' ||
      rawPath === '/pairing' ||
      (request.method === 'GET' && rawPath.startsWith('/uploads/'));
    if (!skipAudit) {
      const route = request.routeOptions as
        | { url?: unknown; schema?: { summary?: unknown; tags?: unknown } }
        | undefined;
      const tags = route?.schema?.tags;
      const module = Array.isArray(tags) && typeof tags[0] === 'string' ? tags[0] : 'unknown';
      const summary = route?.schema?.summary;
      const path = typeof route?.url === 'string' ? route.url : rawPath;
      const user = request.user as { sub?: unknown; roles?: unknown } | undefined;
      const statusCode = reply.statusCode;
      void auditLogService.recordHttpHit({
        userId: typeof user?.sub === 'string' ? user.sub : null,
        roles: Array.isArray(user?.roles) ? user.roles.filter((r): r is string => typeof r === 'string') : [],
        method: request.method,
        path,
        module,
        action: typeof summary === 'string' && summary.length > 0 ? summary : `${request.method} ${path}`,
        statusCode,
        outcome: statusCode < 400 ? 'success' : statusCode < 500 ? 'client_error' : 'server_error',
        requestId: request.id,
        ip: request.ip,
        userAgent: request.headers['user-agent']?.slice(0, 500) ?? null,
        latencyMs: Math.round(reply.elapsedTime),
      });
    }
    done();
  });

  // Landing page di rute root.
  await app.register(landingRoutes);

  return app;
}
