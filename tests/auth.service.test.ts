import { describe, expect, it } from 'vitest';
import { UnauthorizedError } from '../src/shared/errors.js';
import {
  InMemoryEmailNotifier,
  type WhatsappNotifier,
} from '../src/modules/auth/auth.notif.js';
import type {
  AuthUser,
  AuthUserRepository,
  OAuthAccountRepository,
  OtpRepository,
  RoleRepository,
} from '../src/modules/auth/auth.repository.js';
import { AuthService, DEFAULT_OTP_OPTIONS } from '../src/modules/auth/auth.service.js';

// User OAuth: tidak punya password_hash di database.
const oauthUser: AuthUser = {
  id: 'oauth-user-id',
  name: 'Google User',
  email: 'guser@example.com',
  username: 'guser',
  passwordHash: null,
  phone: null,
  phoneVerifiedAt: null,
  address: null,
  createdAt: new Date(),
};

const stubRepository: AuthUserRepository = {
  findByEmail: async (email: string) => (email === oauthUser.email ? oauthUser : null),
  findById: async (id: string) => (id === oauthUser.id ? oauthUser : null),
  findByPhone: async () => null,
  findByUsername: async () => null,
  createUser: async () => oauthUser,
  updatePasswordHash: async () => {},
  setPhoneVerified: async () => {},
  setPhone: async () => {},
  setEmail: async () => {},
  updateIdentity: async () => {},
};

const stubOAuth: OAuthAccountRepository = {
  findByProvider: async () => null,
  createOAuthAccount: async () => {
    throw new Error('tidak dipakai di test ini');
  },
};

const stubOtp: OtpRepository = {
  findActiveOtpByUser: async () => null,
  createOtp: async () => {
    throw new Error('tidak dipakai di test ini');
  },
  incrementOtpAttempts: async () => 0,
  consumeOtp: async () => {},
  invalidateActiveOtps: async () => {},
};

// Varian stub yang mengizinkan penerbitan kode (hasilnya tidak dibaca service).
const stubOtpIssue: OtpRepository = {
  ...stubOtp,
  createOtp: async (input) => ({
    id: 'otp-stub',
    userId: input.userId,
    purpose: input.purpose,
    codeHash: input.codeHash,
    expiresAt: input.expiresAt,
    attempts: 0,
    consumedAt: null,
    createdAt: new Date(),
  }),
};

const stubNotifier: WhatsappNotifier = {
  sendOtp: async () => {},
};

const stubRoles: RoleRepository = {
  listRoles: async () => [],
  findUserRolesByUserId: async () => [],
  findRoleByCode: async () => null,
  assignRoleToUser: async () => {},
  revokeRoleFromUser: async () => false,
  listRolesWithUserCounts: async () => [],
};

describe('AuthService.login dengan user OAuth', () => {
  it('menolak login password dengan 401 dan pesan yang jelas', async () => {
    const service = new AuthService(stubRepository, stubOAuth, stubOtp, stubNotifier, stubRoles);
    const err = await service
      .loginWithPassword({ identifier: 'guser@example.com', password: 'apapun123' })
      .then(
        () => null,
        (e: unknown) => e,
      );
    expect(err).toBeInstanceOf(UnauthorizedError);
    expect((err as UnauthorizedError).statusCode).toBe(401);
    expect((err as UnauthorizedError).message).toContain('Google');
  });
});

describe('AuthService.getUserRoles', () => {
  it('mengembalikan kode role dari repository', async () => {
    const service = new AuthService(stubRepository, stubOAuth, stubOtp, stubNotifier, {
      ...stubRoles,
      findUserRolesByUserId: async () => ['hrd', 'mis_admin'],
    });
    await expect(service.getUserRoles('user-1')).resolves.toEqual(['hrd', 'mis_admin']);
  });
});

describe('AuthService.requestPasswordReset tanpa HP', () => {
  it('mengirim OTP email untuk identifier email', async () => {
    const passwordUserNoPhone: AuthUser = { ...oauthUser, id: 'u2', passwordHash: 'hash' };
    const emailNotifier = new InMemoryEmailNotifier();
    const service = new AuthService(
      { ...stubRepository, findByEmail: async () => passwordUserNoPhone },
      stubOAuth,
      stubOtpIssue,
      stubNotifier,
      stubRoles,
      { ...DEFAULT_OTP_OPTIONS, emailEnabled: true },
      undefined,
      undefined,
      emailNotifier,
    );
    const result = await service.requestPasswordReset('u2@example.com');

    expect(result.channel).toBe('email');
    expect(result.destination).toBe('g***@example.com');
    expect(emailNotifier.outbox).toHaveLength(1);
  });

  it('503 bila layanan email belum dikonfigurasi', async () => {
    const passwordUserNoPhone: AuthUser = { ...oauthUser, id: 'u2', passwordHash: 'hash' };
    const service = new AuthService(
      { ...stubRepository, findByEmail: async () => passwordUserNoPhone },
      stubOAuth,
      stubOtpIssue,
      stubNotifier,
      stubRoles,
      { ...DEFAULT_OTP_OPTIONS, emailEnabled: true },
    );
    await expect(service.requestPasswordReset('u2@example.com')).rejects.toMatchObject({
      code: 'EMAIL_GANGGUAN',
    });
  });

  it('400 EMAIL_OTP_DISABLED bila kanal email dimatikan', async () => {
    const passwordUserNoPhone: AuthUser = { ...oauthUser, id: 'u2', passwordHash: 'hash' };
    const service = new AuthService(
      { ...stubRepository, findByEmail: async () => passwordUserNoPhone },
      stubOAuth,
      stubOtpIssue,
      stubNotifier,
      stubRoles,
      undefined,
      undefined,
      undefined,
      new InMemoryEmailNotifier(),
    );
    await expect(service.requestPasswordReset('u2@example.com')).rejects.toMatchObject({
      statusCode: 400,
      code: 'EMAIL_OTP_DISABLED',
    });
  });
});
