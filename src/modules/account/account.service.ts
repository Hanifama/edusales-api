import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PasswordNotSetError,
  UnauthorizedError,
} from '../../shared/errors.js';
import type { Pagination } from '../../shared/envelope.js';
import { hashPassword, verifyPassword } from '../../shared/password.js';
import type { AuthUserRepository } from '../auth/auth.repository.js';
import type {
  ChangeRequestResponseBody,
  DeletionRequestResponseBody,
  ListChangeRequestsQuery,
  ListDeletionRequestsQuery,
  NotificationPrefsInput,
  ProfileResponseBody,
  ReviewChangeRequestInput,
  SalesProfileResponseBody,
  SubmitDeletionRequestInput,
  SubmitProfileChangeInput,
} from './account.schemas.js';
import { normalizePhone } from '../../shared/phone.js';
import { paginate } from '../../shared/pagination.js';
import type { AuditLogService } from '../audit-logs/audit-logs.service.js';
import type {
  AccountDeletionRequest,
  AccountRepository,
  NotificationPrefs,
  ProfileChangeRequest,
  SalesProfile,
} from './account.repository.js';

/** Hasil profil beserta pengajuan pendingnya untuk layar Profil Saya. */
export interface ProfileWithPending {
  profile: SalesProfile;
  pendingRequest: ProfileChangeRequest | null;
}

/** Mengubah profil internal menjadi bentuk respons API. */
export function toProfileResponseBody(profile: SalesProfile): SalesProfileResponseBody {
  return {
    userId: profile.userId,
    name: profile.name,
    salesCode: profile.salesCode,
    channel: profile.channel,
    channelLabel: profile.channelLabel,
    region: profile.region,
    supervisor: { name: profile.supervisorName, role: profile.supervisorRole },
    email: profile.email,
    phone: profile.phone,
    address: profile.address,
    status: profile.status,
    activatedAt: profile.activatedAt,
    bank: {
      bankName: profile.bankName,
      accountNumber: profile.bankAccountNumber,
      accountHolder: profile.bankAccountHolder,
      verification: profile.bankVerification,
    },
  };
}

/** Mengubah pengajuan internal menjadi bentuk respons API. */
export function toChangeRequestResponseBody(request: ProfileChangeRequest): ChangeRequestResponseBody {
  return {
    requestId: request.id,
    status: request.status,
    requestedAt: request.requestedAt.toISOString(),
    reviewerNote: request.reviewerNote,
    contact: request.contact,
    bank: request.bank,
    address: request.address,
  };
}

/** Hasil antrean pengajuan beserta pagination untuk respons. */
export interface ChangeRequestListResult {
  items: ChangeRequestResponseBody[];
  pagination: Pagination;
}

/** Mengubah pengajuan hapus akun internal menjadi bentuk respons API. */
export function toDeletionRequestResponseBody(request: AccountDeletionRequest): DeletionRequestResponseBody {
  return {
    requestId: request.id,
    status: request.status,
    requestedAt: request.requestedAt.toISOString(),
    reviewerNote: request.reviewerNote,
    reason: request.reason as DeletionRequestResponseBody['reason'],
    note: request.note,
  };
}

/** Hasil antrean pengajuan hapus akun beserta pagination untuk respons. */
export interface DeletionRequestListResult {
  items: DeletionRequestResponseBody[];
  pagination: Pagination;
}

/** Role yang boleh mereview pengajuan akun (profil + hapus akun). */
const HRD_REVIEW_ROLES = ['hrd', 'mis_admin'];

/** Menggabungkan profil dan pengajuan menjadi body respons GET /profile. */
export function toProfileWithPendingBody(result: ProfileWithPending): ProfileResponseBody {
  return {
    profile: toProfileResponseBody(result.profile),
    pendingRequest: result.pendingRequest ? toChangeRequestResponseBody(result.pendingRequest) : null,
  };
}

/** Logika bisnis akun: profil, pengajuan perubahan, password, preferensi. */
export class AccountService {
  constructor(
    private readonly users: AuthUserRepository,
    private readonly account: AccountRepository,
    private readonly audit?: AuditLogService,
  ) {}

  /** Mencatat satu peristiwa akun beserta aktor dan targetnya. */
  private async auditAccountEvent(input: {
    action: string;
    actorUserId: string;
    actorRoles: string[];
    targetType: string;
    targetId: string;
    outcome?: string;
    meta?: Record<string, unknown>;
  }): Promise<void> {
    await this.audit?.recordAction({
      userId: input.actorUserId,
      roles: input.actorRoles,
      module: 'account',
      action: input.action,
      outcome: input.outcome ?? 'success',
      targetType: input.targetType,
      targetId: input.targetId,
      meta: input.meta ?? null,
    });
  }

  /** Mengambil profil sales beserta pengajuan pending, 404 bila belum ada profil. */
  async getProfileWithPending(userId: string): Promise<ProfileWithPending> {
    const profile = await this.account.findSalesProfileByUserId(userId);
    if (!profile) {
      throw new NotFoundError('Profil sales belum tersedia');
    }
    const pendingRequest = await this.account.findPendingChangeRequestByUserId(userId);
    return { profile, pendingRequest };
  }

  /**
   * Mengajukan perubahan kontak/rekening: idempotent per clientRequestId
   * dan menolak bila sudah ada pengajuan pending lain.
   */
  async submitProfileChange(
    userId: string,
    input: SubmitProfileChangeInput,
  ): Promise<ProfileChangeRequest> {
    if (!input.contact && !input.bank && !input.address) {
      throw new BadRequestError('Minimal ubah kontak, rekening, atau alamat');
    }
    const profile = await this.account.findSalesProfileByUserId(userId);
    if (!profile) {
      throw new NotFoundError('Profil sales belum tersedia');
    }
    const seen = await this.account.findChangeRequestByClientId(input.clientRequestId);
    if (seen) {
      if (seen.userId !== userId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return seen;
    }
    const pending = await this.account.findPendingChangeRequestByUserId(userId);
    if (pending) {
      throw new ConflictError('Sudah ada pengajuan yang menunggu verifikasi');
    }
    const created = await this.account.createChangeRequest({
      userId,
      clientRequestId: input.clientRequestId,
      contact: input.contact
        ? {
            email: input.contact.email.trim().toLowerCase(),
            phone: normalizePhone(input.contact.phone),
          }
        : null,
      bank: input.bank
        ? {
            bankName: input.bank.bankName.trim(),
            accountNumber: input.bank.accountNumber,
            accountHolder: input.bank.accountHolder.trim(),
          }
        : null,
      address: input.address ? input.address.trim() : null,
    });
    await this.auditAccountEvent({
      action: 'profile.submit-change',
      actorUserId: userId,
      actorRoles: [],
      targetType: 'profile_change_request',
      targetId: created.id,
      meta: {
        hasContact: input.contact !== undefined,
        hasBank: input.bank !== undefined,
        hasAddress: input.address !== undefined,
      },
    });
    return created;
  }

  /** Mengambil halaman antrean pengajuan profil HRD, terlama dulu. */
  async listChangeRequests(
    query: ListChangeRequestsQuery,
    viewerRoles: string[],
  ): Promise<ChangeRequestListResult> {
    this.assertHrdReviewer(viewerRoles);
    const total = await this.account.countChangeRequests(query.status);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.account.listChangeRequests(query.status, query.per_page, offset);
    return { items: rows.map(toChangeRequestResponseBody), pagination };
  }

  /**
   * Memutuskan satu pengajuan profil: approved menerapkan perubahan
   * (kontak ke users, rekening ke profil + verified, alamat ke users),
   * rejected hanya menutup pengajuan dengan catatan.
   */
  async reviewChangeRequest(
    requestId: string,
    reviewerUserId: string,
    viewerRoles: string[],
    input: ReviewChangeRequestInput,
  ): Promise<ProfileChangeRequest> {
    this.assertHrdReviewer(viewerRoles);
    const request = await this.account.findChangeRequestById(requestId);
    if (!request) {
      throw new NotFoundError('Pengajuan tidak ditemukan');
    }
    if (request.status !== 'pending') {
      throw new ConflictError('Pengajuan sudah diputuskan HRD.');
    }
    if (input.decision === 'approved') {
      await this.applyApprovedChange(request);
    }
    const reviewed = await this.account.reviewChangeRequest(requestId, {
      status: input.decision,
      reviewerNote: input.reviewerNote?.trim() || null,
      reviewedBy: reviewerUserId,
    });
    await this.auditAccountEvent({
      action: `profile.review.${input.decision}`,
      actorUserId: reviewerUserId,
      actorRoles: viewerRoles,
      targetType: 'user',
      targetId: request.userId,
      meta: { requestId, decision: input.decision },
    });
    return reviewed;
  }

  /** Menerapkan pengajuan yang disetujui ke users dan profil sales. */
  private async applyApprovedChange(request: ProfileChangeRequest): Promise<void> {
    if (request.contact) {
      await this.users.setEmail(request.userId, request.contact.email);
      await this.users.setPhone(request.userId, request.contact.phone);
      await this.users.setPhoneVerified(request.userId);
      await this.account.syncProfileContact(request.userId, {
        email: request.contact.email,
        phone: request.contact.phone,
      });
    }
    if (request.bank) {
      await this.account.updateProfileBank(request.userId, {
        bankName: request.bank.bankName,
        bankAccountNumber: request.bank.accountNumber,
        bankAccountHolder: request.bank.accountHolder,
        bankVerification: 'verified',
      });
    }
    if (request.address) {
      await this.users.updateIdentity(request.userId, { address: request.address });
      await this.account.syncProfileContact(request.userId, { address: request.address });
    }
  }

  /** Menolak bila viewer bukan HRD atau admin. */
  private assertHrdReviewer(viewerRoles: string[]): void {
    if (!viewerRoles.some((role) => HRD_REVIEW_ROLES.includes(role))) {
      throw new ForbiddenError('Hanya HRD yang boleh mereview pengajuan.');
    }
  }

  /**
   * Mengajukan hapus akun: idempotent per clientRequestId dan menolak
   * bila sudah ada pengajuan pending lain. Akun yang sudah dihapus
   * tidak bisa mengajukan lagi.
   */
  async submitDeletionRequest(
    userId: string,
    input: SubmitDeletionRequestInput,
  ): Promise<{ request: AccountDeletionRequest; created: boolean }> {
    const profile = await this.account.findSalesProfileByUserId(userId);
    if (!profile) {
      throw new NotFoundError('Profil sales belum tersedia');
    }
    if (profile.status === 'deleted') {
      throw new ConflictError('Akun Anda sudah dihapus');
    }
    const seen = await this.account.findDeletionRequestByClientId(input.clientRequestId);
    if (seen) {
      if (seen.userId !== userId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return { request: seen, created: false };
    }
    const pending = await this.account.findPendingDeletionRequestByUserId(userId);
    if (pending) {
      throw new ConflictError('Sudah ada pengajuan hapus akun yang menunggu keputusan HRD');
    }
    const created = await this.account.createDeletionRequest({
      userId,
      clientRequestId: input.clientRequestId,
      reason: input.reason ?? null,
      note: input.note?.trim() ? input.note.trim() : null,
    });
    await this.auditAccountEvent({
      action: 'account.submit-deletion',
      actorUserId: userId,
      actorRoles: [],
      targetType: 'account_deletion_request',
      targetId: created.id,
      meta: { reason: created.reason },
    });
    return { request: created, created: true };
  }

  /** Mengambil halaman antrean pengajuan hapus akun HRD, terlama dulu. */
  async listDeletionRequests(
    query: ListDeletionRequestsQuery,
    viewerRoles: string[],
  ): Promise<DeletionRequestListResult> {
    this.assertHrdReviewer(viewerRoles);
    const total = await this.account.countDeletionRequests(query.status);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.account.listDeletionRequests(query.status, query.per_page, offset);
    return { items: rows.map(toDeletionRequestResponseBody), pagination };
  }

  /**
   * Memutuskan satu pengajuan hapus akun: approved menandai profil
   * deleted (login/refresh ditolak 403), rejected hanya menutup
   * pengajuan dengan catatan.
   */
  async reviewDeletionRequest(
    requestId: string,
    reviewerUserId: string,
    viewerRoles: string[],
    input: ReviewChangeRequestInput,
  ): Promise<AccountDeletionRequest> {
    this.assertHrdReviewer(viewerRoles);
    const request = await this.account.findDeletionRequestById(requestId);
    if (!request) {
      throw new NotFoundError('Pengajuan tidak ditemukan');
    }
    if (request.status !== 'pending') {
      throw new ConflictError('Pengajuan sudah diputuskan HRD.');
    }
    if (input.decision === 'approved') {
      await this.account.setProfileStatus(request.userId, 'deleted');
    }
    const reviewed = await this.account.reviewDeletionRequest(requestId, {
      status: input.decision,
      reviewerNote: input.reviewerNote?.trim() || null,
      reviewedBy: reviewerUserId,
    });
    await this.auditAccountEvent({
      action: `account.review-deletion.${input.decision}`,
      actorUserId: reviewerUserId,
      actorRoles: viewerRoles,
      targetType: 'user',
      targetId: request.userId,
      meta: { requestId, decision: input.decision },
    });
    return reviewed;
  }

  /**
   * Mengganti password: memverifikasi password lama dan menolak akun
   * OAuth-only yang belum punya password.
   */
  async changeUserPassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedError('Pengguna tidak ditemukan');
    }
    if (!user.passwordHash) {
      throw new PasswordNotSetError();
    }
    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Password saat ini salah');
    }
    await this.users.updatePasswordHash(userId, await hashPassword(newPassword));
    await this.auditAccountEvent({
      action: 'password.change',
      actorUserId: userId,
      actorRoles: [],
      targetType: 'user',
      targetId: userId,
    });
  }

  /** Mengambil preferensi notifikasi, default semua true bila belum ada. */
  async getNotificationPrefs(userId: string): Promise<NotificationPrefs> {
    const prefs = await this.account.findNotificationPrefsByUserId(userId);
    return prefs ?? { review: true, revision: true, announcement: true };
  }

  /** Menyimpan preferensi notifikasi (buat baru atau timpa). */
  async updateNotificationPrefs(
    userId: string,
    prefs: NotificationPrefsInput,
  ): Promise<NotificationPrefs> {
    return this.account.upsertNotificationPrefs(userId, prefs);
  }
}
