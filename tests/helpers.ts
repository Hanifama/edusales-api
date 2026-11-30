import type { FastifyInstance } from 'fastify';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import type { Env } from '../src/config/env.js';
import {
  InMemoryAccountRepository,
  type SalesProfile,
} from '../src/modules/account/account.repository.js';
import type { GoogleVerifier } from '../src/modules/auth/auth.google.js';
import {
  InMemoryEmailNotifier,
  InMemoryWhatsappNotifier,
} from '../src/modules/auth/auth.notif.js';
import {
  InMemoryAuthUserRepository,
  InMemoryOAuthAccountRepository,
  InMemoryOtpRepository,
  InMemoryRoleRepository,
} from '../src/modules/auth/auth.repository.js';
import { DEFAULT_OTP_OPTIONS, type OtpOptions } from '../src/modules/auth/auth.service.js';
import {
  InMemoryCatalogRepository,
  type Product,
} from '../src/modules/catalog/catalog.repository.js';
import {
  InMemoryKycRepository,
  type KycApplication,
  type KycVersion,
} from '../src/modules/onboarding/onboarding.repository.js';
import {
  InMemoryCommissionRepository,
  type CommissionDispute,
  type CommissionItem,
  type Payout,
} from '../src/modules/commissions/commissions.repository.js';
import { InMemoryDashboardRepository } from '../src/modules/dashboard/dashboard.repository.js';
import {
  InMemoryFollowUpRepository,
  type FollowUp,
} from '../src/modules/follow-ups/follow-ups.repository.js';
import {
  InMemoryNotificationRepository,
  type Notification,
} from '../src/modules/notifications/notifications.repository.js';
import {
  InMemoryOnlineRepository,
  type OnlineActivity,
  type OnlineEvidence,
} from '../src/modules/online/online.repository.js';
import { InMemorySaleRepository, type Sale, type SaleItem } from '../src/modules/sales/sales.repository.js';
import { InMemoryHelpRepository, type HelpEntry } from '../src/modules/help/help.repository.js';
import {
  InMemoryMaterialRepository,
  type SalesMaterial,
} from '../src/modules/materials/materials.repository.js';
import {
  InMemoryRegionRepository,
  type Region,
} from '../src/modules/regions/regions.repository.js';
import {
  InMemoryAppVersionRepository,
  type AppVersionPolicy,
} from '../src/modules/app-versions/app-versions.repository.js';
import {
  InMemoryAuditLogRepository,
  type AuditLog,
} from '../src/modules/audit-logs/audit-logs.repository.js';
import {
  InMemoryTicketRepository,
  type SupportTicket,
  type TicketMessage,
} from '../src/modules/tickets/tickets.repository.js';
import {
  InMemoryTrainingRepository,
  type Agreement,
  type ModuleProgress,
  type QuizQuestion,
  type TrainingModule,
  type TrainingSection,
} from '../src/modules/training/training.repository.js';
import { InMemoryStoreActivityRepository } from '../src/modules/stores/stores.repository.js';
import { InMemoryStoreRepository, type Store } from '../src/modules/stores/stores.repository.js';
import { InMemoryVisitRepository, type Visit } from '../src/modules/visits/visits.repository.js';
import { UnauthorizedError } from '../src/shared/errors.js';

export const testEnv: Env = {
  NODE_ENV: 'test',
  PORT: 0,
  HOST: '127.0.0.1',
  JWT_SECRET: 'rahasia-testing-yang-cukup-panjang-12345',
  JWT_EXPIRES_IN: '1h',
  // Tidak dipakai: tests menyuntik repository in-memory, bukan Postgres.
  DATABASE_URL: 'postgresql://localhost:5432/edusales_test_tidak_dipakai',
  GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
  NOTIF_KEY: 'kunci-testing-tidak-dipakai',
  WA_AUTH_DIR: 'auth_info_tidak_dipakai',
  SMTP_PORT: 587,
  SMTP_SECURE: 'false',
  SMTP_FROM: 'no-reply@edusales.id',
  // Produksi: kanal email mati (hanya WA); tests email opt-in eksplisit.
  OTP_EMAIL_ENABLED: 'false',
  // Upload tests menulis ke folder temp agar repo tidak kotor.
  UPLOAD_DIR: join(tmpdir(), 'edusales-test-uploads'),
};

// Pengganti Google asli: token khusus memetakan ke profil palsu,
// token lain ditolak — tanpa network sama sekali.
export function buildStubGoogleVerifier(): GoogleVerifier {
  return {
    verifyIdToken: async (idToken: string) => {
      if (idToken === 'google-token-baru') {
        return {
          sub: 'google-sub-baru',
          email: 'gnew@example.com',
          name: 'G New',
          picture: 'https://example.com/gnew.png',
        };
      }
      if (idToken === 'google-token-link') {
        return {
          sub: 'google-sub-link',
          email: 'linkme@example.com',
          name: 'Link Me',
          picture: null,
        };
      }
      throw new UnauthorizedError('Token Google tidak valid');
    },
  };
}

/** Opsi OTP tests dengan kanal email dinyalakan eksplisit. */
export const emailOtpOptions: OtpOptions = { ...DEFAULT_OTP_OPTIONS, emailEnabled: true };

/** Merakit aplikasi untuk tests umum dengan stub in-memory. */
export async function buildTestApp(otpOptions?: OtpOptions): Promise<OtpTestContext> {
  const notifier = new InMemoryWhatsappNotifier();
  const emailNotifier = new InMemoryEmailNotifier();
  const app = await buildApp({
    env: testEnv,
    otpOptions,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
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
    whatsappNotifier: notifier,
    emailNotifier,
  });
  return { app, notifier, emailNotifier };
}

/** Konteks tests alur OTP: aplikasi plus outbox WA dan email yang bisa dibaca. */
export interface OtpTestContext {
  app: FastifyInstance;
  notifier: InMemoryWhatsappNotifier;
  emailNotifier: InMemoryEmailNotifier;
}

/** Merakit aplikasi untuk tests OTP dengan outbox WA dan email terbuka. */
export async function buildOtpTestContext(otpOptions?: OtpOptions): Promise<OtpTestContext> {
  const notifier = new InMemoryWhatsappNotifier();
  const emailNotifier = new InMemoryEmailNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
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
    whatsappNotifier: notifier,
    emailNotifier,
    otpOptions,
  });
  return { app, notifier, emailNotifier };
}

/** Konteks tests modul account: aplikasi plus akses repository untuk seed. */
export interface AccountTestContext {
  app: FastifyInstance;
  accountRepository: InMemoryAccountRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Input registrasi untuk helper tests. */
export interface RegisterTestUserInput {
  name: string;
  email: string;
  username: string;
  password: string;
  phone: string;
}

/**
 * Mendaftarkan user lalu verifikasi OTP-nya; mengembalikan id + token siap pakai.
 */
export async function registerVerifiedUser(
  app: FastifyInstance,
  notifier: InMemoryWhatsappNotifier,
  input: RegisterTestUserInput,
): Promise<{ userId: string; token: string }> {
  const register = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: input,
  });
  if (register.statusCode !== 201) {
    throw new Error(`register gagal: ${register.statusCode}`);
  }
  const code = notifier.outbox[notifier.outbox.length - 1]?.code ?? '';
  const verify = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/verify-otp',
    payload: { phone: input.phone, code },
  });
  if (verify.statusCode !== 200) {
    throw new Error(`verify gagal: ${verify.statusCode}`);
  }
  const body = verify.json() as { data: { user: { user_id: string }; token: string } };
  return { userId: body.data.user.user_id, token: body.data.token };
}

/** Merakit aplikasi untuk tests account dengan repository yang terbuka. */
export async function buildAccountTestContext(): Promise<AccountTestContext> {
  const accountRepository = new InMemoryAccountRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository,
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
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
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, accountRepository, roleRepository, notifier };
}

/** Konteks tests modul admin: aplikasi plus akses repository role. */
export interface AdminTestContext {
  app: FastifyInstance;
  accountRepository: InMemoryAccountRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests admin dengan repository yang terbuka. */
export async function buildAdminTestContext(): Promise<AdminTestContext> {
  const accountRepository = new InMemoryAccountRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository,
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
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
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, accountRepository, roleRepository, notifier };
}

/** Membuat profil sales contoh untuk seed tests. */
export function makeSalesProfile(userId: string, overrides: Partial<SalesProfile> = {}): SalesProfile {
  return {
    userId,
    name: 'Rizky Ramadhan',
    email: 'rizky.ramadhan@example.com',
    phone: '081234567890',
    address: 'Jl. Merdeka No. 123, Jakarta',
    salesCode: 'EDU-000123',
    channel: 'FL',
    channelLabel: 'Sales Lapangan (FL)',
    region: 'Jakarta',
    supervisorName: 'Rina Wijaya',
    supervisorRole: 'Regional Manager',
    status: 'active',
    activatedAt: '2026-11-14',
    bankName: 'Bank Mandiri',
    bankAccountNumber: '1234567890',
    bankAccountHolder: 'Rizky Ramadhan',
    bankVerification: 'verified',
    ...overrides,
  };
}

/** Konteks tests katalog: aplikasi plus akses repository untuk seed. */
export interface CatalogTestContext {
  app: FastifyInstance;
  catalogRepository: InMemoryCatalogRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests katalog dengan repository yang terbuka. */
export async function buildCatalogTestContext(): Promise<CatalogTestContext> {
  const catalogRepository = new InMemoryCatalogRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository: new InMemoryRoleRepository(),
    catalogRepository,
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
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, catalogRepository, notifier };
}

/** Konteks tests toko: aplikasi plus akses repository untuk seed. */
export interface StoreTestContext {
  app: FastifyInstance;
  storeRepository: InMemoryStoreRepository;
  storeActivityRepository: InMemoryStoreActivityRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests toko dengan repository yang terbuka. */
export async function buildStoreTestContext(): Promise<StoreTestContext> {
  const storeRepository = new InMemoryStoreRepository();
  const storeActivityRepository = new InMemoryStoreActivityRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository: new InMemoryCatalogRepository(),
    storeRepository,
    visitRepository: new InMemoryVisitRepository(),
    saleRepository: new InMemorySaleRepository(),
    kycRepository: new InMemoryKycRepository(),
    followUpRepository: new InMemoryFollowUpRepository(),
    onlineRepository: new InMemoryOnlineRepository(),
    storeActivityRepository,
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
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, storeRepository, storeActivityRepository, roleRepository, notifier };
}

/** Membuat produk contoh untuk seed tests katalog. */
export function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p-seed-1',
    sku: 'SKU-SEED-1',
    name: 'Madu Hutan Sumbawa',
    tagline: 'Madu murni dari hutan Sumbawa',
    brand: 'EduHerbal',
    categories: ['herbal'],
    unit: 'botol',
    price: 85000,
    rrp: 100000,
    featured: false,
    summary: 'Ringkasan singkat.',
    description: 'Deskripsi lengkap.',
    benefits: ['Manfaat satu'],
    specs: [{ label: 'Isi', value: '500 ml' }],
    terms: null,
    imageUrl: null,
    isActive: true,
    createdAt: new Date('2026-11-20T00:00:00.000Z'),
    ...overrides,
  };
}

/** Membuat toko contoh untuk seed tests toko. */
export function makeStore(ownerUserId: string, overrides: Partial<Store> = {}): Store {
  return {
    id: 's-seed-1',
    ownerUserId,
    clientRequestId: 'req-seed-1',
    name: 'Toko Sejahtera',
    address: 'Jl. Melati No. 12, Jakarta Selatan',
    pic: 'Hendra Gunawan',
    phone: '081234567890',
    region: 'Jakarta Selatan',
    photoUrl: null,
    latitude: -6.2607,
    longitude: 106.8104,
    accuracy: 12,
    status: 'active',
    visitCount: 0,
    salesTotal: 0,
    lastVisitOn: null,
    createdAt: new Date('2026-11-20T00:00:00.000Z'),
    updatedAt: new Date('2026-11-20T00:00:00.000Z'),
    ...overrides,
  };
}

/** Konteks tests kunjungan: aplikasi plus akses repository untuk seed. */
export interface VisitTestContext {
  app: FastifyInstance;
  visitRepository: InMemoryVisitRepository;
  storeRepository: InMemoryStoreRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests kunjungan dengan repository yang terbuka. */
export async function buildVisitTestContext(): Promise<VisitTestContext> {
  const visitRepository = new InMemoryVisitRepository();
  const storeRepository = new InMemoryStoreRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository: new InMemoryCatalogRepository(),
    storeRepository,
    visitRepository,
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
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, visitRepository, storeRepository, roleRepository, notifier };
}

/** Membuat kunjungan contoh untuk seed tests. */
export function makeVisit(
  salesId: string,
  storeId: string,
  overrides: Partial<Visit> = {},
): Visit {
  return {
    id: 'v-seed-1',
    storeId,
    salesId,
    clientRequestId: 'req-visit-seed-1',
    at: new Date('2026-11-25T10:00:00.000Z'),
    result: 'interested',
    note: 'Tertarik paket baru.',
    latitude: -6.2607,
    longitude: 106.8104,
    accuracy: 8,
    status: 'submitted',
    revisionOf: null,
    revisionReason: null,
    version: 1,
    createdAt: new Date('2026-11-25T10:00:00.000Z'),
    updatedAt: new Date('2026-11-25T10:00:00.000Z'),
    ...overrides,
  };
}

/** Konteks tests penjualan: aplikasi plus akses repository untuk seed. */
export interface SaleTestContext {
  app: FastifyInstance;
  saleRepository: InMemorySaleRepository;
  storeRepository: InMemoryStoreRepository;
  catalogRepository: InMemoryCatalogRepository;
  visitRepository: InMemoryVisitRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests penjualan dengan repository yang terbuka. */
export async function buildSaleTestContext(): Promise<SaleTestContext> {
  const saleRepository = new InMemorySaleRepository();
  const storeRepository = new InMemoryStoreRepository();
  const catalogRepository = new InMemoryCatalogRepository();
  const visitRepository = new InMemoryVisitRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository,
    storeRepository,
    visitRepository,
    saleRepository,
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
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, saleRepository, storeRepository, catalogRepository, visitRepository, roleRepository, notifier };
}

/** Membuat penjualan contoh untuk seed tests. */
export function makeSale(
  salesId: string,
  storeId: string,
  overrides: Partial<Sale> = {},
): Sale {
  return {
    id: 'j-seed-1',
    storeId,
    salesId,
    clientRequestId: 'req-sale-seed-1',
    at: new Date('2026-11-25T10:00:00.000Z'),
    reference: 'INV-SEED-001',
    customerName: 'Toko Sejahtera',
    source: 'field',
    activityId: null,
    total: 480000,
    status: 'submitted',
    revisionOf: null,
    reason: null,
    note: '',
    version: 1,
    createdAt: new Date('2026-11-25T10:00:00.000Z'),
    updatedAt: new Date('2026-11-25T10:00:00.000Z'),
    ...overrides,
  };
}

/** Membuat baris produk contoh untuk seed tests penjualan. */
export function makeSaleItem(overrides: Partial<SaleItem> = {}): SaleItem {
  return {
    productId: 'p-seed-1',
    name: 'Madu Hutan Sumbawa',
    unit: 'botol',
    quantity: 3,
    price: 85000,
    discount: 25000,
    sortOrder: 1,
    ...overrides,
  };
}

/** Konteks tests onboarding: aplikasi plus akses repository untuk seed. */
export interface OnboardingTestContext {
  app: FastifyInstance;
  accountRepository: InMemoryAccountRepository;
  kycRepository: InMemoryKycRepository;
  regionRepository: InMemoryRegionRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
  emailNotifier: InMemoryEmailNotifier;
}

/** Merakit aplikasi untuk tests onboarding dengan repository yang terbuka. */
export async function buildOnboardingTestContext(
  otpOptions?: OtpOptions,
): Promise<OnboardingTestContext> {
  const accountRepository = new InMemoryAccountRepository();
  const kycRepository = new InMemoryKycRepository();
  const regionRepository = new InMemoryRegionRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const emailNotifier = new InMemoryEmailNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository,
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository: new InMemoryCatalogRepository(),
    storeRepository: new InMemoryStoreRepository(),
    visitRepository: new InMemoryVisitRepository(),
    saleRepository: new InMemorySaleRepository(),
    kycRepository,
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
    regionRepository,
    appVersionRepository: new InMemoryAppVersionRepository(),
    auditLogRepository: new InMemoryAuditLogRepository(),
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier,
    otpOptions,
  });
  return { app, accountRepository, kycRepository, regionRepository, roleRepository, notifier, emailNotifier };
}

/** Membuat pengajuan KYC contoh untuk seed tests. */
export function makeKycApplication(userId: string, overrides: Partial<KycApplication> = {}): KycApplication {
  return {
    userId,
    fullName: 'Calon Sales',
    nik: '3174010101900001',
    address: 'Jl. Contoh No. 10, Jakarta',
    bankName: 'Bank Mandiri',
    accountNumber: '1234567890',
    accountHolder: 'Calon Sales',
    status: 'submitted',
    reviewerNote: null,
    fixSections: [],
    sectionNotes: {},
    version: 1,
    submittedAt: new Date('2026-11-25T10:00:00.000Z'),
    clientRequestId: 'req-kyc-seed-1',
    ...overrides,
  };
}

/** Membuat versi pengajuan contoh untuk seed tests. */
export function makeKycVersion(userId: string, overrides: Partial<KycVersion> = {}): KycVersion {
  return {
    userId,
    version: 1,
    submittedAt: new Date('2026-11-25T10:00:00.000Z'),
    resultLabel: 'Diajukan',
    snapshot: {
      fullName: 'Calon Sales',
      nik: '3174010101900001',
      address: 'Jl. Contoh No. 10, Jakarta',
      bankName: 'Bank Mandiri',
      accountNumber: '1234567890',
      accountHolder: 'Calon Sales',
    },
    clientRequestId: 'req-kyc-seed-1',
    ...overrides,
  };
}

/** Konteks tests follow-up: aplikasi plus akses repository untuk seed. */
export interface FollowUpTestContext {
  app: FastifyInstance;
  followUpRepository: InMemoryFollowUpRepository;
  storeRepository: InMemoryStoreRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests follow-up dengan repository yang terbuka. */
export async function buildFollowUpTestContext(): Promise<FollowUpTestContext> {
  const followUpRepository = new InMemoryFollowUpRepository();
  const storeRepository = new InMemoryStoreRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository: new InMemoryCatalogRepository(),
    storeRepository,
    visitRepository: new InMemoryVisitRepository(),
    saleRepository: new InMemorySaleRepository(),
    kycRepository: new InMemoryKycRepository(),
    followUpRepository,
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
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, followUpRepository, storeRepository, roleRepository, notifier };
}

/** Membuat jadwal follow-up contoh untuk seed tests. */
export function makeFollowUp(
  salesId: string,
  storeId: string,
  overrides: Partial<FollowUp> = {},
): FollowUp {
  return {
    id: 'fu-seed-1',
    storeId,
    salesId,
    clientRequestId: 'req-fu-seed-1',
    scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    remindBeforeMinutes: 15,
    note: 'Konfirmasi ulang penawaran.',
    status: 'scheduled',
    visitId: null,
    notificationId: null,
    completedAt: null,
    createdAt: new Date('2026-11-25T10:00:00.000Z'),
    updatedAt: new Date('2026-11-25T10:00:00.000Z'),
    ...overrides,
  };
}

/** Konteks tests online: aplikasi plus akses repository untuk seed. */
export interface OnlineTestContext {
  app: FastifyInstance;
  onlineRepository: InMemoryOnlineRepository;
  catalogRepository: InMemoryCatalogRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests online dengan repository yang terbuka. */
export async function buildOnlineTestContext(): Promise<OnlineTestContext> {
  const onlineRepository = new InMemoryOnlineRepository();
  const catalogRepository = new InMemoryCatalogRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository,
    storeRepository: new InMemoryStoreRepository(),
    visitRepository: new InMemoryVisitRepository(),
    saleRepository: new InMemorySaleRepository(),
    kycRepository: new InMemoryKycRepository(),
    followUpRepository: new InMemoryFollowUpRepository(),
    onlineRepository,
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
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, onlineRepository, catalogRepository, roleRepository, notifier };
}

/** Membuat aktivitas digital contoh untuk seed tests. */
export function makeOnlineActivity(salesId: string, overrides: Partial<OnlineActivity> = {}): OnlineActivity {
  return {
    id: 'o-seed-1',
    salesId,
    clientRequestId: 'req-online-seed-1',
    type: 'posting',
    title: 'Posting – Madu Hutan Sumbawa',
    platform: 'Instagram',
    productId: 'p-seed-1',
    productName: 'Madu Hutan Sumbawa',
    productSku: 'SKU-SEED-1',
    at: new Date('2026-11-25T10:00:00.000Z'),
    description: 'Posting konten edukasi.',
    extra: { link: 'https://instagram.com/p/contoh' },
    schemaVersion: 1,
    status: 'submitted',
    revisionOf: null,
    reason: null,
    version: 1,
    createdAt: new Date('2026-11-25T10:00:00.000Z'),
    updatedAt: new Date('2026-11-25T10:00:00.000Z'),
    ...overrides,
  };
}

/** Membuat bukti aktivitas contoh untuk seed tests. */
export function makeOnlineEvidence(overrides: Partial<OnlineEvidence> = {}): OnlineEvidence {
  return {
    id: 'oe-seed-1',
    fileUrl: 'http://localhost:3001/uploads/online/bukti.png',
    kind: 'image',
    name: 'bukti.png',
    sizeBytes: 245000,
    sortOrder: 1,
    ...overrides,
  };
}

/** Konteks tests komisi: aplikasi plus akses repository untuk seed. */
export interface CommissionTestContext {
  app: FastifyInstance;
  commissionRepository: InMemoryCommissionRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests komisi dengan repository yang terbuka. */
export async function buildCommissionTestContext(): Promise<CommissionTestContext> {
  const commissionRepository = new InMemoryCommissionRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository: new InMemoryCatalogRepository(),
    storeRepository: new InMemoryStoreRepository(),
    visitRepository: new InMemoryVisitRepository(),
    saleRepository: new InMemorySaleRepository(),
    kycRepository: new InMemoryKycRepository(),
    followUpRepository: new InMemoryFollowUpRepository(),
    onlineRepository: new InMemoryOnlineRepository(),
    storeActivityRepository: new InMemoryStoreActivityRepository(),
    commissionRepository,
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
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, commissionRepository, roleRepository, notifier };
}

/** Membuat rincian komisi contoh untuk seed tests. */
export function makeCommissionItem(salesId: string, overrides: Partial<CommissionItem> = {}): CommissionItem {
  return {
    id: 'comm-seed-1',
    salesId,
    saleId: null,
    activityId: null,
    period: '2026-11',
    referenceNumber: 'INV-SEED-001',
    transactionType: 'sale',
    sourceLabel: 'Toko Sejahtera',
    productName: 'Serum Herbal 30 ml',
    saleAmount: 480000,
    ratePercent: 5,
    commissionAmount: 24000,
    ruleVersion: 'Skema Reguler FL v2.0',
    at: new Date('2026-11-25T10:00:00.000Z'),
    status: 'estimated',
    note: null,
    payoutId: null,
    ...overrides,
  };
}

/** Membuat payout contoh untuk seed tests. */
export function makePayout(salesId: string, overrides: Partial<Payout> = {}): Payout {
  return {
    id: 'pay-seed-1',
    payoutNumber: 'PAY-SEED-001',
    salesId,
    periodLabel: 'Periode Oktober 2026',
    scheduledDate: '2026-11-10',
    paidAt: new Date('2026-11-10T08:30:00.000Z'),
    status: 'success',
    grossAmount: 5200000,
    taxDeduction: 130000,
    adminFee: 2500,
    netAmount: 5067500,
    bankName: 'Bank Mandiri',
    accountNumber: '1234567890',
    accountHolder: 'Sales Alfa',
    transferReference: 'TRX-SEED-001',
    failedReason: null,
    ...overrides,
  };
}

/** Konteks tests notifikasi: aplikasi plus akses repository untuk seed. */
export interface NotificationTestContext {
  app: FastifyInstance;
  notificationRepository: InMemoryNotificationRepository;
  accountRepository: InMemoryAccountRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests notifikasi dengan repository yang terbuka. */
export async function buildNotificationTestContext(): Promise<NotificationTestContext> {
  const notificationRepository = new InMemoryNotificationRepository();
  const accountRepository = new InMemoryAccountRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository,
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository: new InMemoryCatalogRepository(),
    storeRepository: new InMemoryStoreRepository(),
    visitRepository: new InMemoryVisitRepository(),
    saleRepository: new InMemorySaleRepository(),
    kycRepository: new InMemoryKycRepository(),
    followUpRepository: new InMemoryFollowUpRepository(),
    onlineRepository: new InMemoryOnlineRepository(),
    storeActivityRepository: new InMemoryStoreActivityRepository(),
    commissionRepository: new InMemoryCommissionRepository(),
    notificationRepository,
    dashboardRepository: new InMemoryDashboardRepository(),
    trainingRepository: new InMemoryTrainingRepository(),
    ticketRepository: new InMemoryTicketRepository(),
    helpRepository: new InMemoryHelpRepository(),
    materialRepository: new InMemoryMaterialRepository(),
    regionRepository: new InMemoryRegionRepository(),
    appVersionRepository: new InMemoryAppVersionRepository(),
    auditLogRepository: new InMemoryAuditLogRepository(),
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, notificationRepository, accountRepository, roleRepository, notifier };
}

/** Konteks tests dashboard: aplikasi plus akses repository untuk seed. */
export interface DashboardTestContext {
  app: FastifyInstance;
  dashboardRepository: InMemoryDashboardRepository;
  accountRepository: InMemoryAccountRepository;
  notificationRepository: InMemoryNotificationRepository;
  visitRepository: InMemoryVisitRepository;
  saleRepository: InMemorySaleRepository;
  onlineRepository: InMemoryOnlineRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests dashboard dengan repository yang terbuka. */
export async function buildDashboardTestContext(): Promise<DashboardTestContext> {
  const dashboardRepository = new InMemoryDashboardRepository();
  const accountRepository = new InMemoryAccountRepository();
  const notificationRepository = new InMemoryNotificationRepository();
  const visitRepository = new InMemoryVisitRepository();
  const saleRepository = new InMemorySaleRepository();
  const onlineRepository = new InMemoryOnlineRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository,
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository: new InMemoryCatalogRepository(),
    storeRepository: new InMemoryStoreRepository(),
    visitRepository,
    saleRepository,
    kycRepository: new InMemoryKycRepository(),
    followUpRepository: new InMemoryFollowUpRepository(),
    onlineRepository,
    storeActivityRepository: new InMemoryStoreActivityRepository(),
    commissionRepository: new InMemoryCommissionRepository(),
    notificationRepository,
    dashboardRepository,
    trainingRepository: new InMemoryTrainingRepository(),
    ticketRepository: new InMemoryTicketRepository(),
    helpRepository: new InMemoryHelpRepository(),
    materialRepository: new InMemoryMaterialRepository(),
    regionRepository: new InMemoryRegionRepository(),
    appVersionRepository: new InMemoryAppVersionRepository(),
    auditLogRepository: new InMemoryAuditLogRepository(),
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return {
    app,
    dashboardRepository,
    accountRepository,
    notificationRepository,
    visitRepository,
    saleRepository,
    onlineRepository,
    roleRepository,
    notifier,
  };
}

/** Membuat notifikasi contoh untuk seed tests. */
export function makeNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 'n-seed-1',
    salesId: null,
    category: 'announcement',
    title: 'Pengumuman contoh',
    message: 'Isi pengumuman.',
    targetRoute: null,
    refId: null,
    channel: 'ALL',
    isRead: false,
    createdAt: new Date('2026-11-25T10:00:00.000Z'),
    ...overrides,
  };
}

/** Membuat sengketa contoh untuk seed tests. */
export function makeDispute(salesId: string, overrides: Partial<CommissionDispute> = {}): CommissionDispute {
  return {
    id: 'disp-seed-1',
    ticketNumber: 'DSP-202611-001',
    salesId,
    clientRequestId: 'req-disp-seed-1',
    category: 'missing_commission',
    saleReference: 'INV-SEED-001',
    description: 'Komisi belum masuk.',
    expectedAmount: 24000,
    status: 'submitted',
    adminNote: null,
    createdAt: new Date('2026-11-25T10:00:00.000Z'),
    ...overrides,
  };
}

/** Konteks tests training: aplikasi plus akses repository untuk seed. */
export interface TrainingTestContext {
  app: FastifyInstance;
  trainingRepository: InMemoryTrainingRepository;
  accountRepository: InMemoryAccountRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests training dengan repository yang terbuka. */
export async function buildTrainingTestContext(): Promise<TrainingTestContext> {
  const trainingRepository = new InMemoryTrainingRepository();
  const accountRepository = new InMemoryAccountRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository,
    otpRepository: new InMemoryOtpRepository(),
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
    trainingRepository,
    ticketRepository: new InMemoryTicketRepository(),
    helpRepository: new InMemoryHelpRepository(),
    materialRepository: new InMemoryMaterialRepository(),
    regionRepository: new InMemoryRegionRepository(),
    appVersionRepository: new InMemoryAppVersionRepository(),
    auditLogRepository: new InMemoryAuditLogRepository(),
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, trainingRepository, accountRepository, notifier };
}

/** Membuat modul training contoh untuk seed tests. */
export function makeTrainingModule(overrides: Partial<TrainingModule> = {}): TrainingModule {
  return {
    id: 'tr-seed-1',
    title: 'Modul Contoh',
    category: 'product',
    durationMinutes: 15,
    summary: 'Ringkasan modul.',
    passingScore: 70,
    sortOrder: 1,
    isActive: true,
    ...overrides,
  };
}

/** Membuat section materi contoh untuk seed tests. */
export function makeTrainingSection(overrides: Partial<TrainingSection> = {}): TrainingSection {
  return {
    heading: 'Judul Bagian',
    body: 'Isi materi.',
    bullets: ['Poin satu'],
    sortOrder: 1,
    ...overrides,
  };
}

/** Membuat soal kuis contoh untuk seed tests. */
export function makeQuizQuestion(overrides: Partial<QuizQuestion> = {}): QuizQuestion {
  return {
    id: 'q-seed-1',
    question: 'Soal contoh?',
    options: ['A', 'B', 'C'],
    correctIndex: 1,
    explanation: 'Karena B benar.',
    sortOrder: 1,
    ...overrides,
  };
}

/** Membuat progres modul contoh untuk seed tests. */
export function makeModuleProgress(moduleId: string, overrides: Partial<ModuleProgress> = {}): ModuleProgress {
  return {
    moduleId,
    materialRead: false,
    status: 'not_started',
    bestAttempt: null,
    lastAttempt: null,
    ...overrides,
  };
}

/** Membuat perjanjian contoh untuk seed tests. */
export function makeAgreement(overrides: Partial<Agreement> = {}): Agreement {
  return {
    version: 'v1.2',
    title: 'Perjanjian Kemitraan Sales eduSales',
    effectiveDate: '1 November 2026',
    firstParty: 'PT Edunomic Edukasi Indonesia (eduSales)',
    secondPartyRole: 'Mitra Sales',
    summary: 'Ringkasan perjanjian.',
    clauses: [{ title: '1. Klausul', content: 'Isi klausul.' }],
    ...overrides,
  };
}

/** Konteks tests tiket: aplikasi plus akses repository untuk seed. */
export interface TicketTestContext {
  app: FastifyInstance;
  ticketRepository: InMemoryTicketRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests tiket dengan repository yang terbuka. */
export async function buildTicketTestContext(): Promise<TicketTestContext> {
  const ticketRepository = new InMemoryTicketRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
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
    ticketRepository,
    helpRepository: new InMemoryHelpRepository(),
    materialRepository: new InMemoryMaterialRepository(),
    regionRepository: new InMemoryRegionRepository(),
    appVersionRepository: new InMemoryAppVersionRepository(),
    auditLogRepository: new InMemoryAuditLogRepository(),
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, ticketRepository, roleRepository, notifier };
}

/** Membuat tiket contoh untuk seed tests. */
export function makeTicket(salesId: string, overrides: Partial<SupportTicket> = {}): SupportTicket {
  return {
    id: 'tkt-seed-1',
    ticketNumber: 'TKT-202611-001',
    salesId,
    clientRequestId: 'req-tkt-seed-1',
    category: 'app_technical',
    subject: 'Kendala contoh',
    description: 'Penjelasan kendala yang cukup panjang.',
    status: 'submitted',
    attachmentUrl: null,
    attachmentName: null,
    createdAt: new Date('2026-11-25T10:00:00.000Z'),
    updatedAt: new Date('2026-11-25T10:00:00.000Z'),
    ...overrides,
  };
}

/** Membuat pesan tiket contoh untuk seed tests. */
export function makeTicketMessage(overrides: Partial<TicketMessage> = {}): TicketMessage {
  return {
    id: 'msg-seed-1',
    sender: 'support',
    senderName: 'Tim Support',
    message: 'Balasan contoh.',
    createdAt: new Date('2026-11-25T11:00:00.000Z'),
    ...overrides,
  };
}

/** Konteks tests help/materials: aplikasi plus akses repository untuk seed. */
export interface HelpMaterialTestContext {
  app: FastifyInstance;
  helpRepository: InMemoryHelpRepository;
  materialRepository: InMemoryMaterialRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests help/materials dengan repository terbuka. */
export async function buildHelpMaterialTestContext(): Promise<HelpMaterialTestContext> {
  const helpRepository = new InMemoryHelpRepository();
  const materialRepository = new InMemoryMaterialRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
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
    helpRepository,
    materialRepository,
    regionRepository: new InMemoryRegionRepository(),
    appVersionRepository: new InMemoryAppVersionRepository(),
    auditLogRepository: new InMemoryAuditLogRepository(),
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, helpRepository, materialRepository, notifier };
}

/** Membuat entri bantuan contoh untuk seed tests. */
export function makeHelpEntry(overrides: Partial<HelpEntry> = {}): HelpEntry {
  return {
    id: 'h-seed-1',
    channels: ['FL', 'HY'],
    category: 'visit',
    type: 'faq',
    question: 'Pertanyaan contoh?',
    answer: 'Jawaban contoh.',
    steps: null,
    sortOrder: 1,
    isActive: true,
    ...overrides,
  };
}

/** Konteks tests wilayah: aplikasi plus akses repository untuk seed. */
export interface RegionTestContext {
  app: FastifyInstance;
  regionRepository: InMemoryRegionRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests wilayah dengan repository terbuka. */
export async function buildRegionTestContext(): Promise<RegionTestContext> {
  const regionRepository = new InMemoryRegionRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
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
    regionRepository,
    appVersionRepository: new InMemoryAppVersionRepository(),
    auditLogRepository: new InMemoryAuditLogRepository(),
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, regionRepository, notifier };
}

/** Konteks tests sesi: aplikasi plus akses repository untuk seed. */
export interface SessionTestContext {
  app: FastifyInstance;
  accountRepository: InMemoryAccountRepository;
  kycRepository: InMemoryKycRepository;
  regionRepository: InMemoryRegionRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests sesi dengan repository terbuka. */
export async function buildSessionTestContext(): Promise<SessionTestContext> {
  const accountRepository = new InMemoryAccountRepository();
  const kycRepository = new InMemoryKycRepository();
  const regionRepository = new InMemoryRegionRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository,
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
    catalogRepository: new InMemoryCatalogRepository(),
    storeRepository: new InMemoryStoreRepository(),
    visitRepository: new InMemoryVisitRepository(),
    saleRepository: new InMemorySaleRepository(),
    kycRepository,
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
    regionRepository,
    appVersionRepository: new InMemoryAppVersionRepository(),
    auditLogRepository: new InMemoryAuditLogRepository(),
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, accountRepository, kycRepository, regionRepository, roleRepository, notifier };
}

/** Konteks tests versi aplikasi: app plus akses repository untuk seed. */
export interface AppVersionTestContext {
  app: FastifyInstance;
  appVersionRepository: InMemoryAppVersionRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests versi aplikasi dengan repository terbuka. */
export async function buildAppVersionTestContext(): Promise<AppVersionTestContext> {
  const appVersionRepository = new InMemoryAppVersionRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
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
    appVersionRepository,
    auditLogRepository: new InMemoryAuditLogRepository(),
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, appVersionRepository, roleRepository, notifier };
}

/** Membuat kebijakan versi contoh untuk seed tests. */
export function makeAppVersionPolicy(overrides: Partial<AppVersionPolicy> = {}): AppVersionPolicy {
  return {
    platform: 'android',
    minSupportedVersion: '1.2.0',
    latestVersion: '1.4.2',
    forceUpdate: false,
    message: 'Versi baru tersedia.',
    storeUrl: 'https://play.google.com/store/apps/details?id=id.edusales.app',
    updatedAt: new Date('2026-11-30T00:00:00.000Z'),
    ...overrides,
  };
}

/** Konteks tests jejak audit: app plus akses repository untuk seed. */
export interface AuditLogTestContext {
  app: FastifyInstance;
  auditLogRepository: InMemoryAuditLogRepository;
  roleRepository: InMemoryRoleRepository;
  notifier: InMemoryWhatsappNotifier;
}

/** Merakit aplikasi untuk tests jejak audit dengan repository terbuka. */
export async function buildAuditLogTestContext(): Promise<AuditLogTestContext> {
  const auditLogRepository = new InMemoryAuditLogRepository();
  const roleRepository = new InMemoryRoleRepository();
  const notifier = new InMemoryWhatsappNotifier();
  const app = await buildApp({
    env: testEnv,
    authUserRepository: new InMemoryAuthUserRepository(),
    oauthAccountRepository: new InMemoryOAuthAccountRepository(),
    accountRepository: new InMemoryAccountRepository(),
    otpRepository: new InMemoryOtpRepository(),
    roleRepository,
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
    auditLogRepository,
    googleVerifier: buildStubGoogleVerifier(),
    whatsappNotifier: notifier,
    emailNotifier: new InMemoryEmailNotifier(),
  });
  return { app, auditLogRepository, roleRepository, notifier };
}

/** Membuat jejak audit contoh untuk seed tests. */
export function makeAuditLog(overrides: Partial<AuditLog> = {}): AuditLog {
  return {
    id: 'audit-seed-1',
    at: new Date('2026-11-30T00:00:00.000Z'),
    userId: null,
    roles: [],
    method: 'POST',
    path: '/api/v1/auth/login',
    module: 'auth',
    action: 'Login dan dapatkan token JWT',
    statusCode: 200,
    outcome: 'success',
    targetType: null,
    targetId: null,
    meta: null,
    errorCode: null,
    requestId: 'req-seed-1',
    ip: '127.0.0.1',
    userAgent: 'vitest',
    latencyMs: 5,
    ...overrides,
  };
}

/** Membuat wilayah contoh untuk seed tests. */
export function makeRegion(overrides: Partial<Region> = {}): Region {
  return {
    slug: 'jakarta',
    name: 'Jakarta',
    sortOrder: 1,
    isActive: true,
    ...overrides,
  };
}

/** Membuat materi contoh untuk seed tests. */
export function makeMaterial(overrides: Partial<SalesMaterial> = {}): SalesMaterial {
  return {
    id: 'm-seed-1',
    title: 'Banner Contoh',
    kind: 'social',
    category: 'herbal',
    format: 'JPG',
    spec: '1080 × 1080',
    sizeBytes: 1258291,
    durationLabel: null,
    publishedAt: '2026-11-16',
    expiresAt: null,
    canDownload: true,
    canShare: true,
    fileUrl: 'http://localhost:3001/uploads/materials/contoh.jpg',
    ...overrides,
  };
}
