import { randomInt } from 'node:crypto';
import {
  AccountDeletedError,
  AccountSuspendedError,
  AppError,
  BadRequestError,
  ConflictError,
  EmailOtpDisabledError,
  NotFoundError,
  OtpExpiredError,
  PhoneNotVerifiedError,
  ServiceUnavailableError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../../shared/errors.js';
import { hashPassword, verifyPassword } from '../../shared/password.js';
import { maskPhone, normalizePhone } from '../../shared/phone.js';
import { maskEmail } from '../../shared/mask.js';
import type { AccountRepository } from '../account/account.repository.js';
import type { AuditLogService } from '../audit-logs/audit-logs.service.js';
import type { EmailNotifier } from '../email/email.service.js';
import type { GoogleProfile } from './auth.google.js';
import type { WhatsappNotifier } from './auth.notif.js';
import type {
  AuthUser,
  AuthUserRepository,
  OAuthAccountRepository,
  OtpPurpose,
  OtpRepository,
  RoleRepository,
} from './auth.repository.js';
import type { LeanRegisterInput, LoginInput, RegisterInput } from './auth.schemas.js';

/** Opsi perilaku OTP; diinjeksi agar tests bisa mempercepat kedaluwarsa. */
export interface OtpOptions {
  ttlMinutes: number;
  resendCooldownSeconds: number;
  maxAttempts: number;
  /** Kanal OTP email aktif; default mati (hanya WA) bila tidak diisi. */
  emailEnabled?: boolean;
}

/** Nilai default perilaku OTP produksi: kanal email mati, hanya WhatsApp. */
export const DEFAULT_OTP_OPTIONS: OtpOptions = {
  ttlMinutes: 10,
  resendCooldownSeconds: 60,
  maxAttempts: 5,
  emailEnabled: false,
};

/** Nama sementara dari local-part email: titik/garis jadi spasi kapital. */
export function prettifyEmailLocalPart(email: string): string {
  const local = email.split('@')[0] ?? '';
  const words = local.replace(/[._-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return 'Calon Sales';
  }
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

/** Bentuk user yang aman dikirim ke klien. */
export interface PublicUser {
  user_id: string;
  name: string;
  email: string;
  username: string;
  phone: string | null;
  phoneVerified: boolean;
  needsPhone: boolean;
  createdAt: string;
}

/** Mengubah user internal menjadi bentuk publik tanpa password hash. */
export function toPublicUser(user: AuthUser): PublicUser {
  const phoneVerified = user.phone !== null && user.phoneVerifiedAt !== null;
  return {
    user_id: user.id,
    name: user.name,
    email: user.email,
    username: user.username,
    phone: user.phone,
    phoneVerified,
    needsPhone: !phoneVerified,
    createdAt: user.createdAt.toISOString(),
  };
}

/** Hasil registrasi: user, flag akun baru, dan kanal OTP yang dikirim. */
export interface RegisteredUserResult {
  user: AuthUser;
  created: boolean;
  otpChannel: 'whatsapp' | 'email';
}

/** Logika bisnis autentikasi: registrasi, login, Google, OTP, dan role. */
export class AuthService {
  constructor(
    private readonly users: AuthUserRepository,
    private readonly oauth: OAuthAccountRepository,
    private readonly otp: OtpRepository,
    private readonly notifier: WhatsappNotifier,
    private readonly roles: RoleRepository,
    private readonly otpOptions: OtpOptions = DEFAULT_OTP_OPTIONS,
    private readonly profiles?: Pick<AccountRepository, 'findSalesProfileByUserId'>,
    private readonly audit?: AuditLogService,
    private readonly email?: EmailNotifier,
  ) {}

  /** Mencatat satu peristiwa auth (aktor = target = user yang bersangkutan). */
  private async auditAuthEvent(
    action: string,
    userId: string | null,
    outcome: string,
    meta?: Record<string, unknown>,
    errorCode?: string,
  ): Promise<void> {
    await this.audit?.recordAction({
      userId,
      roles: [],
      module: 'auth',
      action,
      outcome,
      targetType: 'user',
      targetId: userId,
      meta: meta ?? null,
      errorCode: errorCode ?? null,
    });
  }

  /**
   * Mendaftarkan user baru: menolak email/username/HP duplikat,
   * menyimpan user, lalu mengirim OTP WhatsApp. Daftar ulang dengan
   * kontak yang sama selagi belum terverifikasi mengirim ulang OTP
   * (ganti kontak pra-verifikasi) alih-alih 409.
   */
  async registerUser(input: RegisterInput): Promise<RegisteredUserResult> {
    const email = input.email.trim().toLowerCase();
    const phone = normalizePhone(input.phone);
    const existing = await this.users.findByEmail(email);
    if (existing) {
      if (existing.phone === phone && !existing.phoneVerifiedAt) {
        await this.assertResendCooldown(existing.id, 'phone_verification');
        await this.issueOtp(existing.id, phone, 'phone_verification');
        await this.auditAuthEvent('register', existing.id, 'success', {
          created: false,
          channel: 'full',
        });
        return { user: existing, created: false, otpChannel: 'whatsapp' };
      }
      throw new ConflictError('Email sudah terdaftar');
    }
    const usernameTaken = await this.users.findByUsername(input.username);
    if (usernameTaken) {
      throw new ConflictError('Username sudah dipakai');
    }
    const phoneTaken = await this.users.findByPhone(phone);
    if (phoneTaken) {
      throw new ConflictError('Nomor HP sudah dipakai');
    }
    const passwordHash = await hashPassword(input.password);
    const user = await this.users.createUser({
      name: input.name.trim(),
      email,
      username: input.username,
      passwordHash,
      phone,
    });
    await this.issueOtp(user.id, phone, 'phone_verification');
    await this.auditAuthEvent('register', user.id, 'success', { created: true, channel: 'full' });
    return { user, created: true, otpChannel: 'whatsapp' };
  }

  /**
   * Mendaftarkan user dari identifier aplikasi (email atau HP saja):
   * username dibuat otomatis, nama dari identifier dan dikoreksi
   * saat aktivasi KYC. Pendaftar HP menerima OTP WhatsApp; pendaftar
   * email wajib melengkapi HP terverifikasi sebelum KYC.
   */
  async registerWithIdentifier(input: LeanRegisterInput): Promise<RegisteredUserResult> {
    const identifier = input.identifier.trim();
    if (identifier.includes('@')) {
      return this.registerEmailOnly(identifier.toLowerCase(), input.password);
    }
    const phone = normalizePhone(identifier);
    const existing = await this.users.findByPhone(phone);
    if (existing) {
      if (!existing.phoneVerifiedAt) {
        await this.assertResendCooldown(existing.id, 'phone_verification');
        await this.issueOtp(existing.id, phone, 'phone_verification');
        await this.auditAuthEvent('register', existing.id, 'success', {
          created: false,
          identifierType: 'phone',
        });
        return { user: existing, created: false, otpChannel: 'whatsapp' };
      }
      throw new ConflictError('Nomor HP sudah dipakai');
    }
    const passwordHash = await hashPassword(input.password);
    const user = await this.users.createUser({
      name: 'Calon Sales',
      email: `${phone}@phone.edusales.id`,
      username: await this.deriveUniqueUsername(`user_${phone}`),
      passwordHash,
      phone,
    });
    await this.issueOtp(user.id, phone, 'phone_verification');
    await this.auditAuthEvent('register', user.id, 'success', {
      created: true,
      identifierType: 'phone',
    });
    return { user, created: true, otpChannel: 'whatsapp' };
  }

  /** Menolak 400 bila kanal OTP email sedang dimatikan operator. */
  private assertEmailOtpEnabled(): void {
    if (this.otpOptions.emailEnabled !== true) {
      throw new EmailOtpDisabledError();
    }
  }

  /**
   * Mendaftarkan pendaftar email-only: OTP dikirim ke email dan token
   * ditahan sampai terverifikasi; HP tetap wajib dilengkapi sebelum KYC.
   * Pendaftar baru ditolak di depan bila kanal email mati agar tidak
   * meninggalkan user tanpa jalan verifikasi; akun yang sudah punya HP
   * tetap menerima OTP WhatsApp.
   */
  private async registerEmailOnly(email: string, password: string): Promise<RegisteredUserResult> {
    const existing = await this.users.findByEmail(email);
    if (existing) {
      if (!existing.passwordHash) {
        throw new ConflictError('Email sudah terdaftar melalui Google. Masuk dengan Google.');
      }
      if (existing.phoneVerifiedAt) {
        throw new ConflictError('Email sudah terdaftar');
      }
      if (existing.phone) {
        await this.assertResendCooldown(existing.id, 'phone_verification');
        await this.issueOtp(existing.id, existing.phone, 'phone_verification');
        await this.auditAuthEvent('register', existing.id, 'success', {
          created: false,
          identifierType: 'email',
        });
        return { user: existing, created: false, otpChannel: 'whatsapp' };
      }
      await this.assertResendCooldown(existing.id, 'email_verification');
      await this.issueEmailOtp(existing.id, email, 'email_verification');
      await this.auditAuthEvent('register', existing.id, 'success', {
        created: false,
        identifierType: 'email',
      });
      return { user: existing, created: false, otpChannel: 'email' };
    }
    // Guard di depan: tanpa ini user tercipta lalu gagal kirim OTP.
    this.assertEmailOtpEnabled();
    const passwordHash = await hashPassword(password);
    const user = await this.users.createUser({
      name: prettifyEmailLocalPart(email),
      email,
      username: await this.deriveUniqueUsername(email),
      passwordHash,
      phone: null,
    });
    await this.issueEmailOtp(user.id, email, 'email_verification');
    await this.auditAuthEvent('register', user.id, 'success', {
      created: true,
      identifierType: 'email',
    });
    return { user, created: true, otpChannel: 'email' };
  }

  /**
   * Masuk dengan identifier (email atau nomor HP) dan password, menolak
   * kredensial salah, akun OAuth-only, akun ditangguhkan, dan HP yang
   * belum terverifikasi OTP.
   */
  async loginWithPassword(input: LoginInput): Promise<AuthUser> {
    const user = await this.findUserByIdentifier(input.identifier);
    if (!user) {
      await this.auditAuthEvent('login', null, 'client_error', {
        identifier: input.identifier,
      }, 'UNAUTHORIZED');
      throw new UnauthorizedError('Email atau nomor HP atau password salah');
    }
    if (!user.passwordHash) {
      await this.auditAuthEvent('login', user.id, 'client_error', {
        identifier: input.identifier,
      }, 'UNAUTHORIZED');
      throw new UnauthorizedError('Akun ini terdaftar melalui Google. Masuk dengan Google.');
    }
    await this.assertAccountActive(user.id);
    if (user.phone && !user.phoneVerifiedAt) {
      await this.auditAuthEvent('login', user.id, 'client_error', {
        identifier: input.identifier,
      }, 'PHONE_NOT_VERIFIED');
      throw new PhoneNotVerifiedError();
    }
    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      await this.auditAuthEvent('login', user.id, 'client_error', {
        identifier: input.identifier,
      }, 'UNAUTHORIZED');
      throw new UnauthorizedError('Email atau password salah');
    }
    await this.auditAuthEvent('login', user.id, 'success', { identifier: input.identifier });
    return user;
  }

  /**
   * Menerbitkan ulang sesi dari token valid: menolak akun yang sudah
   * tidak ada atau ditangguhkan. Dipakai POST /auth/refresh.
   */
  async refreshSession(userId: string): Promise<AuthUser> {
    const user = await this.getUserById(userId);
    await this.assertAccountActive(user.id);
    return user;
  }

  /** Menolak 403 bila profil sales user suspended atau sudah dihapus. */
  private async assertAccountActive(userId: string): Promise<void> {
    if (!this.profiles) {
      return;
    }
    const profile = await this.profiles.findSalesProfileByUserId(userId);
    if (profile?.status === 'suspended') {
      throw new AccountSuspendedError();
    }
    if (profile?.status === 'deleted') {
      throw new AccountDeletedError();
    }
  }

  /**
   * Masuk dengan profil Google terverifikasi: memakai tautan yang ada,
   * menautkan email yang sudah terdaftar, atau membuat user baru.
   */
  async loginWithGoogle(profile: GoogleProfile): Promise<AuthUser> {
    const existing = await this.oauth.findByProvider('google', profile.sub);
    if (existing) {
      const linked = await this.getUserById(existing.userId);
      await this.auditAuthEvent('login.google', linked.id, 'success', { mode: 'existing' });
      return linked;
    }

    const email = profile.email.trim().toLowerCase();
    let user = await this.users.findByEmail(email);
    const created = !user;
    if (!user) {
      const name = profile.name.trim() || email.split('@')[0] || 'Pengguna Google';
      const username = await this.deriveUniqueUsername(email);
      user = await this.users.createUser({
        name,
        email,
        username,
        passwordHash: null,
        phone: null,
      });
    }

    try {
      await this.oauth.createOAuthAccount({
        userId: user.id,
        provider: 'google',
        providerUserId: profile.sub,
        avatarUrl: profile.picture,
      });
    } catch (err) {
      // Balapan: link sudah dibuat request lain, pakai yang ada.
      if (err instanceof ConflictError) {
        const link = await this.oauth.findByProvider('google', profile.sub);
        if (link) {
          const raced = await this.getUserById(link.userId);
          await this.auditAuthEvent('login.google', raced.id, 'success', { mode: 'existing' });
          return raced;
        }
      }
      throw err;
    }
    await this.auditAuthEvent('login.google', user.id, 'success', {
      mode: created ? 'created' : 'linked',
    });
    return user;
  }

  /**
   * Mencari user dari identifier login: email bila mengandung @,
   * selain itu dianggap nomor HP.
   */
  private async findUserByIdentifier(identifier: string): Promise<AuthUser | null> {
    const value = identifier.trim();
    if (value.includes('@')) {
      return this.users.findByEmail(value.toLowerCase());
    }
    return this.users.findByPhone(normalizePhone(value));
  }

  /**
   * Menerbitkan kode OTP baru: kode lama yang belum dipakai dihapus,
   * kode 6 digit dibuat dan dikirim via WhatsApp.
   */
  /**
   * Menerbitkan kode OTP baru: kode lama yang belum dipakai dihapus,
   * kode 6 digit dibuat, disimpan hash, dan dicatat ke log dev.
   */
  private async issueOtpCode(userId: string, purpose: OtpPurpose, toLabel: string): Promise<string> {
    await this.otp.invalidateActiveOtps(userId, purpose);
    const code = String(randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + this.otpOptions.ttlMinutes * 60 * 1000);
    await this.otp.createOtp({ userId, purpose, codeHash: await hashPassword(code), expiresAt });
    if (process.env.NODE_ENV !== 'production') {
      // Dev only: OTP tampil di log agar bisa dicoba tanpa kanal asli.
      console.warn(`[dev] OTP untuk ${toLabel}: ${code}`);
    }
    return code;
  }

  /** Menerbitkan dan mengirim OTP via WhatsApp; gagal kirim membatalkan kode. */
  private async issueOtp(userId: string, toPhone: string, purpose: OtpPurpose): Promise<void> {
    const code = await this.issueOtpCode(userId, purpose, toPhone);
    try {
      await this.notifier.sendOtp(toPhone, code);
    } catch (err) {
      // Kirim gagal: batalkan OTP yang baru dibuat agar percobaan ulang
      // tidak terjegal cooldown padahal tidak ada kode yang terkirim.
      await this.otp.invalidateActiveOtps(userId, purpose);
      throw err;
    }
  }

  /** Menerbitkan dan mengirim OTP via email; gagal kirim membatalkan kode. */
  private async issueEmailOtp(userId: string, toEmail: string, purpose: OtpPurpose): Promise<void> {
    this.assertEmailOtpEnabled();
    if (!this.email) {
      throw new ServiceUnavailableError(
        'EMAIL_GANGGUAN',
        'Layanan email belum dikonfigurasi. Coba lagi nanti.',
      );
    }
    const code = await this.issueOtpCode(userId, purpose, toEmail);
    try {
      await this.email.sendOtpEmail(toEmail, code);
    } catch (err) {
      await this.otp.invalidateActiveOtps(userId, purpose);
      throw err;
    }
  }

  /**
   * Memverifikasi kode OTP: menerima HP atau identifier email,
   * menandai HP terverifikasi dan mengembalikan user bila kode
   * benar dan belum kedaluwarsa.
   */
  async verifyPhoneOtp(contact: string, code: string): Promise<AuthUser> {
    const user = await this.findUserByIdentifier(contact);
    if (!user) {
      throw new NotFoundError('Akun tidak ditemukan');
    }
    if (!user.phone) {
      throw new BadRequestError('Selesaikan verifikasi email dulu.');
    }
    try {
      await this.verifyActiveOtpCode(user.id, code, 'phone_verification');
    } catch (err) {
      await this.auditAuthEvent('otp.verify', user.id, 'client_error', undefined,
        err instanceof AppError ? err.code : undefined);
      throw err;
    }
    await this.users.setPhoneVerified(user.id);
    await this.auditAuthEvent('otp.verify', user.id, 'success');
    return { ...user, phoneVerifiedAt: new Date() };
  }

  /**
   * Memverifikasi kode OTP email pendaftar email-only dan
   * mengembalikan user untuk penerbitan token (HP tetap wajib
   * dilengkapi sebelum KYC). Ditolak 400 bila kanal email mati.
   */
  async verifyEmailOtp(identifier: string, code: string): Promise<AuthUser> {
    this.assertEmailOtpEnabled();
    if (!identifier.includes('@')) {
      throw new BadRequestError('Gunakan alamat email untuk verifikasi ini.');
    }
    const user = await this.users.findByEmail(identifier.trim().toLowerCase());
    if (!user) {
      throw new NotFoundError('Akun tidak ditemukan');
    }
    try {
      await this.verifyActiveOtpCode(user.id, code, 'email_verification');
    } catch (err) {
      await this.auditAuthEvent('otp.verify-email', user.id, 'client_error', undefined,
        err instanceof AppError ? err.code : undefined);
      throw err;
    }
    await this.auditAuthEvent('otp.verify-email', user.id, 'success');
    return user;
  }

  /**
   * Memverifikasi satu kode OTP aktif: memeriksa kedaluwarsa, batas
   * percobaan, dan kecocokan kode, lalu menandai kode sudah dipakai.
   */
  private async verifyActiveOtpCode(
    userId: string,
    code: string,
    purpose: OtpPurpose,
  ): Promise<void> {
    const otp = await this.otp.findActiveOtpByUser(userId, purpose);
    if (!otp) {
      throw new UnauthorizedError('Kode OTP salah atau kedaluwarsa');
    }
    if (otp.expiresAt.getTime() <= Date.now()) {
      throw new OtpExpiredError();
    }
    if (otp.attempts >= this.otpOptions.maxAttempts) {
      throw new TooManyRequestsError('Terlalu banyak salah OTP. Minta kode baru.');
    }
    const valid = await verifyPassword(code, otp.codeHash);
    if (!valid) {
      const attempts = await this.otp.incrementOtpAttempts(otp.id);
      if (attempts >= this.otpOptions.maxAttempts) {
        throw new TooManyRequestsError('Terlalu banyak salah OTP. Minta kode baru.');
      }
      throw new UnauthorizedError('Kode OTP salah');
    }
    await this.otp.consumeOtp(otp.id);
  }

  /**
   * Mengirim ulang kode OTP: akun Google dan HP terverifikasi tidak
   * dikirimi apa pun; pendaftar email-only menerima OTP email, sisanya
   * menerima OTP WhatsApp. Cooldown per kanal masing-masing.
   */
  async resendPhoneOtp(contact: string): Promise<{ sent: boolean }> {
    const user = await this.findUserByIdentifier(contact);
    if (!user) {
      throw new NotFoundError('Akun tidak ditemukan');
    }
    if (!user.passwordHash) {
      return { sent: false };
    }
    if (!user.phone) {
      await this.assertResendCooldown(user.id, 'email_verification');
      await this.issueEmailOtp(user.id, user.email, 'email_verification');
      return { sent: true };
    }
    if (user.phoneVerifiedAt) {
      return { sent: false };
    }
    await this.assertResendCooldown(user.id, 'phone_verification');
    await this.issueOtp(user.id, user.phone, 'phone_verification');
    return { sent: true };
  }

  /**
   * Memulai lupa password: OTP dikirim lewat kanal sesuai identifier
   * (email ke email, HP ke WhatsApp) dan mengembalikan kanal + tujuan
   * tersamar untuk judul layar aplikasi.
   */
  async requestPasswordReset(identifier: string): Promise<{ channel: string; destination: string }> {
    const user = await this.findUserByIdentifier(identifier);
    if (!user) {
      throw new NotFoundError('Akun tidak ditemukan');
    }
    if (!user.passwordHash) {
      throw new BadRequestError('Akun ini masuk dengan Google, tidak perlu password.');
    }
    await this.assertResendCooldown(user.id, 'password_reset');
    if (identifier.trim().includes('@')) {
      await this.issueEmailOtp(user.id, user.email, 'password_reset');
      await this.auditAuthEvent('password.request-reset', user.id, 'success', { channel: 'email' });
      return { channel: 'email', destination: maskEmail(user.email) };
    }
    if (!user.phone) {
      throw new BadRequestError('Akun ini belum punya nomor HP.');
    }
    await this.issueOtp(user.id, user.phone, 'password_reset');
    await this.auditAuthEvent('password.request-reset', user.id, 'success', { channel: 'whatsapp' });
    return { channel: 'whatsapp', destination: maskPhone(user.phone) };
  }

  /**
   * Memverifikasi kode OTP lupa password dan mengembalikan user
   * untuk penerbitan token reset.
   */
  async verifyResetOtp(identifier: string, code: string): Promise<AuthUser> {
    const user = await this.findUserByIdentifier(identifier);
    if (!user) {
      throw new NotFoundError('Akun tidak ditemukan');
    }
    try {
      await this.verifyActiveOtpCode(user.id, code, 'password_reset');
    } catch (err) {
      await this.auditAuthEvent('password.verify-reset-otp', user.id, 'client_error', undefined,
        err instanceof AppError ? err.code : undefined);
      throw err;
    }
    await this.auditAuthEvent('password.verify-reset-otp', user.id, 'success');
    return user;
  }

  /**
   * Mengganti password via token reset sekaligus menandai HP
   * terverifikasi (kepemilikan terbukti lewat OTP).
   */
  async resetUserPassword(userId: string, newPassword: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedError('Pengguna tidak ditemukan');
    }
    await this.users.updatePasswordHash(userId, await hashPassword(newPassword));
    await this.users.setPhoneVerified(userId);
    await this.auditAuthEvent('password.reset', user.id, 'success');
  }

  /**
   * Mendaftarkan nomor HP untuk user yang login (misal via Google):
   * menyimpan nomor lalu mengirim OTP verifikasi.
   */
  async submitPhoneNumber(userId: string, phone: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedError('Pengguna tidak ditemukan');
    }
    if (user.phoneVerifiedAt) {
      throw new ConflictError('Nomor HP sudah terverifikasi, ubah lewat pengajuan profil.');
    }
    const normalized = normalizePhone(phone);
    const taken = await this.users.findByPhone(normalized);
    if (taken && taken.id !== userId) {
      throw new ConflictError('Nomor HP sudah dipakai');
    }
    await this.assertResendCooldown(userId, 'phone_verification');
    await this.users.setPhone(userId, normalized);
    await this.issueOtp(userId, normalized, 'phone_verification');
    await this.auditAuthEvent('phone.submit', user.id, 'success', {
      phone: maskPhone(normalized),
    });
  }

  /** Menolak bila pengiriman OTP terakhir masih dalam masa cooldown. */
  private async assertResendCooldown(userId: string, purpose: OtpPurpose): Promise<void> {
    const active = await this.otp.findActiveOtpByUser(userId, purpose);
    if (!active) {
      return;
    }
    const ageSeconds = (Date.now() - active.createdAt.getTime()) / 1000;
    const remaining = Math.ceil(this.otpOptions.resendCooldownSeconds - ageSeconds);
    if (remaining > 0) {
      throw new TooManyRequestsError(`Tunggu ${remaining} detik sebelum kirim ulang`);
    }
  }

  /**
   * Membuat username unik dari prefix email untuk user Google:
   * disamakan format lalu diberi angka bila bentrok.
   */
  private async deriveUniqueUsername(email: string): Promise<string> {
    const raw = email.split('@')[0] ?? '';
    let base = raw.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 24);
    if (base.length < 3) {
      base = `user_${base}`;
    }
    let username = base;
    let counter = 0;
    while (await this.users.findByUsername(username)) {
      counter += 1;
      username = `${base}_${counter}`;
    }
    return username;
  }

  /** Mengambil kode role milik user untuk klaim JWT dan otorisasi. */
  async getUserRoles(userId: string): Promise<string[]> {
    return this.roles.findUserRolesByUserId(userId);
  }

  /** Mengambil user berdasarkan id, UnauthorizedError bila tidak ditemukan. */
  async getUserById(id: string): Promise<AuthUser> {
    const user = await this.users.findById(id);
    if (!user) {
      throw new UnauthorizedError('Pengguna tidak ditemukan');
    }
    return user;
  }
}
