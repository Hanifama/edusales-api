import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { ConflictError } from '../../shared/errors.js';

/** Representasi user di lapisan aplikasi. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  username: string;
  // null untuk user yang daftar via OAuth (tidak punya password).
  passwordHash: string | null;
  phone: string | null;
  phoneVerifiedAt: Date | null;
  address: string | null;
  createdAt: Date;
}

/** Tambalan identitas user oleh HRD (aktivasi / persetujuan profil). */
export interface UpdateIdentityInput {
  name?: string;
  address?: string;
}

/** Data yang dibutuhkan untuk membuat user baru. */
export interface CreateAuthUserInput {
  name: string;
  email: string;
  username: string;
  passwordHash: string | null;
  phone: string | null;
}

/** Kontrak penyimpanan user; ganti implementasi tanpa mengubah service. */
export interface AuthUserRepository {
  /** Mencari user berdasarkan email (case-insensitive), null bila tidak ada. */
  findByEmail(email: string): Promise<AuthUser | null>;
  /** Mencari user berdasarkan id, null bila tidak ada. */
  findById(id: string): Promise<AuthUser | null>;
  /** Mencari user berdasarkan username, null bila tidak ada. */
  findByUsername(username: string): Promise<AuthUser | null>;
  /** Mencari user berdasarkan nomor HP, null bila tidak ada. */
  findByPhone(phone: string): Promise<AuthUser | null>;
  /** Menyimpan user baru dan mengembalikannya. */
  createUser(input: CreateAuthUserInput): Promise<AuthUser>;
  /** Mengganti password hash user yang sudah ada. */
  updatePasswordHash(userId: string, passwordHash: string): Promise<void>;
  /** Menandai nomor HP user sudah terverifikasi OTP. */
  setPhoneVerified(userId: string): Promise<void>;
  /** Menyimpan nomor HP user (belum terverifikasi). */
  setPhone(userId: string, phone: string): Promise<void>;
  /** Mengganti email user (persetujuan HRD). */
  setEmail(userId: string, email: string): Promise<void>;
  /** Memperbarui nama/alamat user (aktivasi KYC / persetujuan HRD). */
  updateIdentity(userId: string, patch: UpdateIdentityInput): Promise<void>;
}

/** Penyimpanan user di memori untuk tests; hilang saat proses berhenti. */
export class InMemoryAuthUserRepository implements AuthUserRepository {
  private readonly usersById = new Map<string, AuthUser>();
  private readonly idsByEmail = new Map<string, string>();
  private readonly idsByPhone = new Map<string, string>();
  private readonly idsByUsername = new Map<string, string>();

  /** Mencari user di Map berdasarkan email. */
  async findByEmail(email: string): Promise<AuthUser | null> {
    const id = this.idsByEmail.get(email.toLowerCase());
    if (!id) return null;
    return this.usersById.get(id) ?? null;
  }

  /** Mencari user di Map berdasarkan id. */
  async findById(id: string): Promise<AuthUser | null> {
    return this.usersById.get(id) ?? null;
  }

  /** Mencari user di Map berdasarkan nomor HP. */
  async findByPhone(phone: string): Promise<AuthUser | null> {
    const id = this.idsByPhone.get(phone);
    if (!id) return null;
    return this.usersById.get(id) ?? null;
  }

  /** Mencari user di Map berdasarkan username. */
  async findByUsername(username: string): Promise<AuthUser | null> {
    const id = this.idsByUsername.get(username);
    if (!id) return null;
    return this.usersById.get(id) ?? null;
  }

  /** Membuat user baru dengan id UUID acak. */
  async createUser(input: CreateAuthUserInput): Promise<AuthUser> {
    if (input.phone && this.idsByPhone.has(input.phone)) {
      throw new ConflictError('Nomor HP sudah dipakai');
    }
    if (this.idsByUsername.has(input.username)) {
      throw new ConflictError('Username sudah dipakai');
    }
    const user: AuthUser = {
      id: randomUUID(),
      name: input.name,
      email: input.email,
      username: input.username,
      passwordHash: input.passwordHash,
      phone: input.phone,
      phoneVerifiedAt: null,
      address: null,
      createdAt: new Date(),
    };
    this.usersById.set(user.id, user);
    this.idsByEmail.set(user.email.toLowerCase(), user.id);
    this.idsByUsername.set(user.username, user.id);
    if (user.phone) {
      this.idsByPhone.set(user.phone, user.id);
    }
    return user;
  }

  /** Mengganti password hash user yang sudah ada. */
  async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    const user = this.usersById.get(userId);
    if (user) {
      this.usersById.set(userId, { ...user, passwordHash });
    }
  }

  /** Menandai nomor HP user sudah terverifikasi OTP. */
  async setPhoneVerified(userId: string): Promise<void> {
    const user = this.usersById.get(userId);
    if (user) {
      this.usersById.set(userId, { ...user, phoneVerifiedAt: new Date() });
    }
  }

  /** Menyimpan nomor HP user (belum terverifikasi). */
  async setPhone(userId: string, phone: string): Promise<void> {
    const user = this.usersById.get(userId);
    if (!user) {
      return;
    }
    if (user.phone) {
      this.idsByPhone.delete(user.phone);
    }
    this.usersById.set(userId, { ...user, phone, phoneVerifiedAt: null });
    this.idsByPhone.set(phone, userId);
  }

  /** Mengganti email user di Map. */
  async setEmail(userId: string, email: string): Promise<void> {
    const user = this.usersById.get(userId);
    if (!user) {
      return;
    }
    this.idsByEmail.delete(user.email.toLowerCase());
    this.usersById.set(userId, { ...user, email });
    this.idsByEmail.set(email.toLowerCase(), userId);
  }

  /** Memperbarui nama/alamat user di Map. */
  async updateIdentity(userId: string, patch: UpdateIdentityInput): Promise<void> {
    const user = this.usersById.get(userId);
    if (!user) {
      return;
    }
    this.usersById.set(userId, {
      ...user,
      name: patch.name ?? user.name,
      address: patch.address ?? user.address,
    });
  }
}

/** Baris mentah tabel users dari driver pg (snake_case). */
interface UserRow {
  user_id: string;
  name: string;
  email: string;
  username: string;
  password_hash: string | null;
  phone: string | null;
  phone_verified_at: Date | null;
  address: string | null;
  created_at: Date;
}

/** Memetakan baris database users menjadi AuthUser aplikasi. */
function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.user_id,
    name: row.name,
    email: row.email,
    username: row.username,
    passwordHash: row.password_hash,
    phone: row.phone,
    phoneVerifiedAt: row.phone_verified_at,
    address: row.address,
    createdAt: row.created_at,
  };
}

/** Kolom standar yang selalu dipilih dari tabel users. */
const SELECT_USER =
  'SELECT user_id, name, email, username, password_hash, phone, phone_verified_at, address, created_at FROM users';

// Implementasi Postgres (dipakai aplikasi). Service selalu menyimpan
// email lowercase, jadi pencocokan case-sensitive bawaan Postgres aman.
/** Penyimpanan user di PostgreSQL memakai pool pg. */
export class PgAuthUserRepository implements AuthUserRepository {
  constructor(private readonly pool: Pool) {}

  /** Mencari user di Postgres berdasarkan email. */
  async findByEmail(email: string): Promise<AuthUser | null> {
    const { rows } = await this.pool.query<UserRow>(`${SELECT_USER} WHERE email = $1`, [
      email.toLowerCase(),
    ]);
    const row = rows[0];
    return row ? toAuthUser(row) : null;
  }

  /** Mencari user di Postgres berdasarkan id. */
  async findById(id: string): Promise<AuthUser | null> {
    const { rows } = await this.pool.query<UserRow>(`${SELECT_USER} WHERE user_id = $1`, [id]);
    const row = rows[0];
    return row ? toAuthUser(row) : null;
  }

  /** Mencari user di Postgres berdasarkan nomor HP. */
  async findByPhone(phone: string): Promise<AuthUser | null> {
    const { rows } = await this.pool.query<UserRow>(`${SELECT_USER} WHERE phone = $1`, [phone]);
    const row = rows[0];
    return row ? toAuthUser(row) : null;
  }

  /** Mencari user di Postgres berdasarkan username. */
  async findByUsername(username: string): Promise<AuthUser | null> {
    const { rows } = await this.pool.query<UserRow>(`${SELECT_USER} WHERE username = $1`, [username]);
    const row = rows[0];
    return row ? toAuthUser(row) : null;
  }

  /** Menyimpan user baru ke Postgres; email duplikat menjadi ConflictError. */
  async createUser(input: CreateAuthUserInput): Promise<AuthUser> {
    try {
      const { rows } = await this.pool.query<UserRow>(
        `INSERT INTO users (user_id, name, email, username, password_hash, phone)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING user_id, name, email, username, password_hash, phone, phone_verified_at, address, created_at`,
        [randomUUID(), input.name, input.email, input.username, input.passwordHash, input.phone],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal membuat user');
      }
      return toAuthUser(row);
    } catch (err) {
      // 23505 = unique_violation; bedakan kolom dari nama constraint.
      if ((err as { code?: string }).code === '23505') {
        const constraint = (err as { constraint?: string }).constraint ?? '';
        if (constraint.includes('phone')) {
          throw new ConflictError('Nomor HP sudah dipakai');
        }
        if (constraint.includes('username')) {
          throw new ConflictError('Username sudah dipakai');
        }
        throw new ConflictError('Email sudah terdaftar');
      }
      throw err;
    }
  }

  /** Mengganti password hash user yang sudah ada. */
  async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    await this.pool.query('UPDATE users SET password_hash = $1 WHERE user_id = $2', [
      passwordHash,
      userId,
    ]);
  }

  /** Menandai nomor HP user sudah terverifikasi OTP. */
  async setPhoneVerified(userId: string): Promise<void> {
    await this.pool.query('UPDATE users SET phone_verified_at = now() WHERE user_id = $1', [
      userId,
    ]);
  }

  /** Menyimpan nomor HP user (belum terverifikasi). */
  async setPhone(userId: string, phone: string): Promise<void> {
    await this.pool.query(
      'UPDATE users SET phone = $1, phone_verified_at = NULL WHERE user_id = $2',
      [phone, userId],
    );
  }

  /** Mengganti email user di Postgres; duplikat menjadi ConflictError. */
  async setEmail(userId: string, email: string): Promise<void> {
    try {
      await this.pool.query('UPDATE users SET email = $1 WHERE user_id = $2', [email, userId]);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Email sudah dipakai');
      }
      throw err;
    }
  }

  /** Memperbarui nama/alamat user di Postgres. */
  async updateIdentity(userId: string, patch: UpdateIdentityInput): Promise<void> {
    const sets: string[] = [];
    const values: unknown[] = [];
    if (patch.name !== undefined) {
      values.push(patch.name);
      sets.push(`name = $${values.length}`);
    }
    if (patch.address !== undefined) {
      values.push(patch.address);
      sets.push(`address = $${values.length}`);
    }
    if (sets.length === 0) {
      return;
    }
    values.push(userId);
    await this.pool.query(`UPDATE users SET ${sets.join(', ')} WHERE user_id = $${values.length}`, values);
  }
}

/** Tautan akun OAuth (misal Google) ke user aplikasi. */
export interface OAuthAccount {
  id: string;
  userId: string;
  provider: string;
  providerUserId: string;
  avatarUrl: string | null;
  createdAt: Date;
}

/** Data yang dibutuhkan untuk menautkan akun OAuth baru. */
export interface CreateOAuthAccountInput {
  userId: string;
  provider: string;
  providerUserId: string;
  avatarUrl: string | null;
}

/** Kontrak penyimpanan tautan akun OAuth. */
export interface OAuthAccountRepository {
  /** Mencari tautan berdasarkan provider dan id provider, null bila tidak ada. */
  findByProvider(provider: string, providerUserId: string): Promise<OAuthAccount | null>;
  /** Menyimpan tautan OAuth baru; duplikat menjadi ConflictError. */
  createOAuthAccount(input: CreateOAuthAccountInput): Promise<OAuthAccount>;
}

/** Penyimpanan tautan OAuth di memori untuk tests. */
export class InMemoryOAuthAccountRepository implements OAuthAccountRepository {
  private readonly accountsById = new Map<string, OAuthAccount>();
  private readonly idsByProviderKey = new Map<string, string>();

  /** Membuat kunci gabungan provider:id untuk index Map. */
  private static key(provider: string, providerUserId: string): string {
    return `${provider}:${providerUserId}`;
  }

  /** Mencari tautan di Map berdasarkan provider dan id provider. */
  async findByProvider(provider: string, providerUserId: string): Promise<OAuthAccount | null> {
    const id = this.idsByProviderKey.get(
      InMemoryOAuthAccountRepository.key(provider, providerUserId),
    );
    if (!id) return null;
    return this.accountsById.get(id) ?? null;
  }

  /** Membuat tautan baru dengan id UUID acak. */
  async createOAuthAccount(input: CreateOAuthAccountInput): Promise<OAuthAccount> {
    const key = InMemoryOAuthAccountRepository.key(input.provider, input.providerUserId);
    if (this.idsByProviderKey.has(key)) {
      throw new ConflictError('Akun OAuth sudah tertaut');
    }
    const account: OAuthAccount = {
      id: randomUUID(),
      userId: input.userId,
      provider: input.provider,
      providerUserId: input.providerUserId,
      avatarUrl: input.avatarUrl,
      createdAt: new Date(),
    };
    this.accountsById.set(account.id, account);
    this.idsByProviderKey.set(key, account.id);
    return account;
  }
}

/** Baris mentah tabel oauth_accounts dari driver pg. */
interface OAuthAccountRow {
  oauth_account_id: string;
  user_id: string;
  provider: string;
  provider_user_id: string;
  avatar_url: string | null;
  created_at: Date;
}

/** Memetakan baris database oauth_accounts menjadi OAuthAccount. */
function toOAuthAccount(row: OAuthAccountRow): OAuthAccount {
  return {
    id: row.oauth_account_id,
    userId: row.user_id,
    provider: row.provider,
    providerUserId: row.provider_user_id,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
  };
}

/** Kolom standar yang selalu dipilih dari tabel oauth_accounts. */
const SELECT_OAUTH_ACCOUNT =
  'SELECT oauth_account_id, user_id, provider, provider_user_id, avatar_url, created_at FROM oauth_accounts';

/** Penyimpanan tautan OAuth di PostgreSQL memakai pool pg. */
export class PgOAuthAccountRepository implements OAuthAccountRepository {
  constructor(private readonly pool: Pool) {}

  /** Mencari tautan di Postgres berdasarkan provider dan id provider. */
  async findByProvider(provider: string, providerUserId: string): Promise<OAuthAccount | null> {
    const { rows } = await this.pool.query<OAuthAccountRow>(
      `${SELECT_OAUTH_ACCOUNT} WHERE provider = $1 AND provider_user_id = $2`,
      [provider, providerUserId],
    );
    const row = rows[0];
    return row ? toOAuthAccount(row) : null;
  }

  /** Menyimpan tautan baru ke Postgres; duplikat menjadi ConflictError. */
  async createOAuthAccount(input: CreateOAuthAccountInput): Promise<OAuthAccount> {
    try {
      const { rows } = await this.pool.query<OAuthAccountRow>(
        `INSERT INTO oauth_accounts (oauth_account_id, user_id, provider, provider_user_id, avatar_url)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING oauth_account_id, user_id, provider, provider_user_id, avatar_url, created_at`,
        [randomUUID(), input.userId, input.provider, input.providerUserId, input.avatarUrl],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menautkan akun OAuth');
      }
      return toOAuthAccount(row);
    } catch (err) {
      // 23505 = unique_violation pada (provider, provider_user_id).
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Akun OAuth sudah tertaut');
      }
      throw err;
    }
  }
}

/** Keperluan kode OTP: verifikasi HP saat register atau lupa password. */
export type OtpPurpose = 'phone_verification' | 'email_verification' | 'password_reset';

/** Kode OTP sekali pakai yang tersimpan. */
export interface OtpCode {
  id: string;
  userId: string;
  purpose: OtpPurpose;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
  createdAt: Date;
}

/** Data untuk menerbitkan kode OTP baru. */
export interface CreateOtpInput {
  userId: string;
  purpose: OtpPurpose;
  codeHash: string;
  expiresAt: Date;
}

/** Kontrak penyimpanan kode OTP. */
export interface OtpRepository {
  /** Mengambil kode aktif (belum dipakai) terbaru, null bila tidak ada. */
  findActiveOtpByUser(userId: string, purpose: OtpPurpose): Promise<OtpCode | null>;
  /** Menyimpan kode OTP baru. */
  createOtp(input: CreateOtpInput): Promise<OtpCode>;
  /** Menambah hitungan percobaan dan mengembalikan jumlah barunya. */
  incrementOtpAttempts(id: string): Promise<number>;
  /** Menandai kode sudah dipakai agar tidak bisa dipakai lagi. */
  consumeOtp(id: string): Promise<void>;
  /** Menghapus kode aktif yang belum dipakai (untuk kirim ulang). */
  invalidateActiveOtps(userId: string, purpose: OtpPurpose): Promise<void>;
}

/** Penyimpanan OTP di memori untuk tests. */
export class InMemoryOtpRepository implements OtpRepository {
  private readonly codesById = new Map<string, OtpCode>();

  /** Mengambil kode aktif terbaru dari Map. */
  async findActiveOtpByUser(userId: string, purpose: OtpPurpose): Promise<OtpCode | null> {
    let latest: OtpCode | null = null;
    for (const code of this.codesById.values()) {
      if (code.userId !== userId || code.purpose !== purpose || code.consumedAt) {
        continue;
      }
      if (!latest || code.createdAt > latest.createdAt) {
        latest = code;
      }
    }
    return latest;
  }

  /** Menyimpan kode OTP baru dengan id UUID acak. */
  async createOtp(input: CreateOtpInput): Promise<OtpCode> {
    const code: OtpCode = {
      id: randomUUID(),
      userId: input.userId,
      purpose: input.purpose,
      codeHash: input.codeHash,
      expiresAt: input.expiresAt,
      attempts: 0,
      consumedAt: null,
      createdAt: new Date(),
    };
    this.codesById.set(code.id, code);
    return code;
  }

  /** Menambah hitungan percobaan di Map. */
  async incrementOtpAttempts(id: string): Promise<number> {
    const code = this.codesById.get(id);
    if (!code) return 0;
    code.attempts += 1;
    return code.attempts;
  }

  /** Menandai kode di Map sudah dipakai. */
  async consumeOtp(id: string): Promise<void> {
    const code = this.codesById.get(id);
    if (code) {
      code.consumedAt = new Date();
    }
  }

  /** Menghapus kode aktif yang belum dipakai dari Map. */
  async invalidateActiveOtps(userId: string, purpose: OtpPurpose): Promise<void> {
    for (const [id, code] of this.codesById) {
      if (code.userId === userId && code.purpose === purpose && !code.consumedAt) {
        this.codesById.delete(id);
      }
    }
  }
}

/** Baris mentah tabel otp_codes dari driver pg. */
interface OtpCodeRow {
  otp_id: string;
  user_id: string;
  purpose: string;
  code_hash: string;
  expires_at: Date;
  attempts: number;
  consumed_at: Date | null;
  created_at: Date;
}

/** Memetakan baris database menjadi OtpCode aplikasi. */
function toOtpCode(row: OtpCodeRow): OtpCode {
  return {
    id: row.otp_id,
    userId: row.user_id,
    purpose: row.purpose as OtpPurpose,
    codeHash: row.code_hash,
    expiresAt: row.expires_at,
    attempts: row.attempts,
    consumedAt: row.consumed_at,
    createdAt: row.created_at,
  };
}

/** Kolom standar tabel otp_codes. */
const SELECT_OTP =
  'SELECT otp_id, user_id, purpose, code_hash, expires_at, attempts, consumed_at, created_at FROM otp_codes';

/** Penyimpanan kode OTP di PostgreSQL memakai pool pg. */
export class PgOtpRepository implements OtpRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil kode aktif terbaru di Postgres. */
  async findActiveOtpByUser(userId: string, purpose: OtpPurpose): Promise<OtpCode | null> {
    const { rows } = await this.pool.query<OtpCodeRow>(
      `${SELECT_OTP} WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
      [userId, purpose],
    );
    const row = rows[0];
    return row ? toOtpCode(row) : null;
  }

  /** Menyimpan kode OTP baru ke Postgres. */
  async createOtp(input: CreateOtpInput): Promise<OtpCode> {
    const { rows } = await this.pool.query<OtpCodeRow>(
      `INSERT INTO otp_codes (otp_id, user_id, purpose, code_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING otp_id, user_id, purpose, code_hash, expires_at, attempts, consumed_at, created_at`,
      [randomUUID(), input.userId, input.purpose, input.codeHash, input.expiresAt],
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan kode OTP');
    }
    return toOtpCode(row);
  }

  /** Menambah hitungan percobaan di Postgres. */
  async incrementOtpAttempts(id: string): Promise<number> {
    const { rows } = await this.pool.query<{ attempts: number }>(
      'UPDATE otp_codes SET attempts = attempts + 1 WHERE otp_id = $1 RETURNING attempts',
      [id],
    );
    return rows[0]?.attempts ?? 0;
  }

  /** Menandai kode di Postgres sudah dipakai. */
  async consumeOtp(id: string): Promise<void> {
    await this.pool.query('UPDATE otp_codes SET consumed_at = now() WHERE otp_id = $1', [id]);
  }

  /** Menghapus kode aktif yang belum dipakai di Postgres. */
  async invalidateActiveOtps(userId: string, purpose: OtpPurpose): Promise<void> {
    await this.pool.query(
      'DELETE FROM otp_codes WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL',
      [userId, purpose],
    );
  }
}

/** Role pengguna mengikuti BRD section 02. */
export interface Role {
  code: string;
  name: string | null;
  description: string | null;
}

/** Kontrak penyimpanan role dan relasi user-role. */
export interface RoleRepository {
  /** Mengambil semua role master. */
  listRoles(): Promise<Role[]>;
  /** Mengambil kode role milik user. */
  findUserRolesByUserId(userId: string): Promise<string[]>;
  /** Mencari satu role master berdasarkan kode, null bila tidak ada. */
  findRoleByCode(code: string): Promise<Role | null>;
  /** Menautkan role ke user; relasi ganda menjadi ConflictError. */
  assignRoleToUser(userId: string, roleCode: string): Promise<void>;
  /** Melepas role dari user; true bila relasi memang ada. */
  revokeRoleFromUser(userId: string, roleCode: string): Promise<boolean>;
  /** Mengambil semua role master beserta jumlah user per role. */
  listRolesWithUserCounts(): Promise<(Role & { userCount: number })[]>;
}

/** Kode 8 role master sesuai BRD section 02. */
const MASTER_ROLE_CODES = [
  'sales_fl',
  'sales_ol',
  'sales_hy',
  'regional_manager',
  'sales_head',
  'hrd',
  'mis_admin',
  'finance',
] as const;

/** Penyimpanan role di memori untuk tests, sudah berisi 8 role master. */
export class InMemoryRoleRepository implements RoleRepository {
  private readonly rolesByCode = new Map<string, Role>();
  private readonly roleCodesByUserId = new Map<string, Set<string>>();

  constructor() {
    for (const code of MASTER_ROLE_CODES) {
      this.rolesByCode.set(code, { code, name: null, description: null });
    }
  }

  /** Menanam role ke user untuk kebutuhan tests. */
  seedUserRole(userId: string, roleCode: string): void {
    let codes = this.roleCodesByUserId.get(userId);
    if (!codes) {
      codes = new Set<string>();
      this.roleCodesByUserId.set(userId, codes);
    }
    codes.add(roleCode);
    if (!this.rolesByCode.has(roleCode)) {
      this.rolesByCode.set(roleCode, { code: roleCode, name: null, description: null });
    }
  }

  /** Mengambil semua role master dari Map. */
  async listRoles(): Promise<Role[]> {
    return [...this.rolesByCode.values()].sort((a, b) => a.code.localeCompare(b.code));
  }

  /** Mengambil kode role milik user dari Map. */
  async findUserRolesByUserId(userId: string): Promise<string[]> {
    return [...(this.roleCodesByUserId.get(userId) ?? [])].sort();
  }

  /** Mencari satu role master di Map berdasarkan kode. */
  async findRoleByCode(code: string): Promise<Role | null> {
    return this.rolesByCode.get(code) ?? null;
  }

  /** Menautkan role ke user di Map. */
  async assignRoleToUser(userId: string, roleCode: string): Promise<void> {
    const existing = await this.findUserRolesByUserId(userId);
    if (existing.includes(roleCode)) {
      throw new ConflictError('User sudah memiliki role tersebut');
    }
    this.seedUserRole(userId, roleCode);
  }

  /** Melepas role dari user di Map. */
  async revokeRoleFromUser(userId: string, roleCode: string): Promise<boolean> {
    return this.roleCodesByUserId.get(userId)?.delete(roleCode) ?? false;
  }

  /** Menghitung jumlah user per role dari Map. */
  async listRolesWithUserCounts(): Promise<(Role & { userCount: number })[]> {
    const counts = new Map<string, number>();
    for (const codes of this.roleCodesByUserId.values()) {
      for (const code of codes) {
        counts.set(code, (counts.get(code) ?? 0) + 1);
      }
    }
    const roles = await this.listRoles();
    return roles.map((role) => ({ ...role, userCount: counts.get(role.code) ?? 0 }));
  }
}

/** Baris mentah tabel roles dari driver pg. */
interface RoleRow {
  role_code: string;
  name: string | null;
  description: string | null;
}

/** Penyimpanan role di PostgreSQL memakai pool pg. */
export class PgRoleRepository implements RoleRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil semua role master di Postgres. */
  async listRoles(): Promise<Role[]> {
    const { rows } = await this.pool.query<RoleRow>(
      'SELECT role_code, name, description FROM roles ORDER BY role_code',
    );
    return rows.map((row) => ({ code: row.role_code, name: row.name, description: row.description }));
  }

  /** Mengambil kode role milik user di Postgres. */
  async findUserRolesByUserId(userId: string): Promise<string[]> {
    const { rows } = await this.pool.query<{ role_code: string }>(
      'SELECT role_code FROM user_roles WHERE user_id = $1 ORDER BY role_code',
      [userId],
    );
    return rows.map((row) => row.role_code);
  }

  /** Mencari satu role master di Postgres berdasarkan kode. */
  async findRoleByCode(code: string): Promise<Role | null> {
    const { rows } = await this.pool.query<RoleRow>(
      'SELECT role_code, name, description FROM roles WHERE role_code = $1',
      [code],
    );
    const row = rows[0];
    if (!row) {
      return null;
    }
    return { code: row.role_code, name: row.name, description: row.description };
  }

  /** Menautkan role ke user di Postgres. */
  async assignRoleToUser(userId: string, roleCode: string): Promise<void> {
    try {
      await this.pool.query(
        'INSERT INTO user_roles (user_role_id, user_id, role_code) VALUES ($1, $2, $3)',
        [randomUUID(), userId, roleCode],
      );
    } catch (err) {
      // 23505 = relasi sudah ada (balapan dengan pengecekan service).
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('User sudah memiliki role tersebut');
      }
      throw err;
    }
  }

  /** Melepas role dari user di Postgres. */
  async revokeRoleFromUser(userId: string, roleCode: string): Promise<boolean> {
    const result = await this.pool.query(
      'DELETE FROM user_roles WHERE user_id = $1 AND role_code = $2',
      [userId, roleCode],
    );
    return (result.rowCount ?? 0) > 0;
  }

  /** Menghitung jumlah user per role di Postgres dalam satu query. */
  async listRolesWithUserCounts(): Promise<(Role & { userCount: number })[]> {
    const { rows } = await this.pool.query<RoleRow & { user_count: string }>(
      `SELECT r.role_code, r.name, r.description, COUNT(u.user_id) AS user_count
       FROM roles r LEFT JOIN user_roles u ON u.role_code = r.role_code
       GROUP BY r.role_code, r.name, r.description
       ORDER BY r.role_code`,
    );
    return rows.map((row) => ({
      code: row.role_code,
      name: row.name,
      description: row.description,
      userCount: Number(row.user_count),
    }));
  }
}
