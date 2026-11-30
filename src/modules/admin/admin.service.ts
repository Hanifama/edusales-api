import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors.js';
import type { AccountRepository } from '../account/account.repository.js';
import type { AuditLogService } from '../audit-logs/audit-logs.service.js';

/** Identitas aktor admin untuk jejak audit (dikirim dari route). */
export interface AuditActor {
  actorUserId: string;
  actorRoles: string[];
}
import type {
  AuthUserRepository,
  Role,
  RoleRepository,
} from '../auth/auth.repository.js';
import type { UserStatusInput } from './admin.schemas.js';

/** Daftar role milik satu user beserta detailnya. */
export interface UserRolesDetail {
  userId: string;
  roles: Role[];
}

/** Logika bisnis administrasi: kelola relasi user-role (BRD W02). */
export class AdminService {
  constructor(
    private readonly users: AuthUserRepository,
    private readonly roles: RoleRepository,
    private readonly account?: AccountRepository,
    private readonly audit?: AuditLogService,
  ) {}

  /** Mencatat satu peristiwa admin beserta aktor dan targetnya. */
  private async auditAdminEvent(input: {
    action: string;
    actor: AuditActor;
    targetType: string;
    targetId: string;
    meta?: Record<string, unknown>;
  }): Promise<void> {
    await this.audit?.recordAction({
      userId: input.actor.actorUserId,
      roles: input.actor.actorRoles,
      module: 'admin',
      action: input.action,
      outcome: 'success',
      targetType: input.targetType,
      targetId: input.targetId,
      meta: input.meta ?? null,
    });
  }

  /** Mengambil semua role master beserta jumlah user per role. */
  async listRolesWithUserCounts(): Promise<(Role & { userCount: number })[]> {
    return this.roles.listRolesWithUserCounts();
  }

  /** Mengambil daftar role milik satu user, 404 bila user tidak ada. */
  async getUserRolesDetail(userId: string): Promise<UserRolesDetail> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new NotFoundError('Pengguna tidak ditemukan');
    }
    return { userId, roles: await this.collectUserRoles(userId) };
  }

  /**
   * Memberikan role ke user: menolak role tak dikenal dan
   * relasi yang sudah ada.
   */
  async assignRoleToUser(
    userId: string,
    roleCode: string,
    actor?: AuditActor,
  ): Promise<UserRolesDetail> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new NotFoundError('Pengguna tidak ditemukan');
    }
    const role = await this.roles.findRoleByCode(roleCode);
    if (!role) {
      throw new NotFoundError('Role tidak ditemukan');
    }
    const current = await this.roles.findUserRolesByUserId(userId);
    if (current.includes(roleCode)) {
      throw new ConflictError('User sudah memiliki role tersebut');
    }
    await this.roles.assignRoleToUser(userId, roleCode);
    if (actor) {
      await this.auditAdminEvent({
        action: 'role.assign',
        actor,
        targetType: 'user',
        targetId: userId,
        meta: { roleCode },
      });
    }
    return { userId, roles: await this.collectUserRoles(userId) };
  }

  /**
   * Mencabut role dari user: menolak pencabutan admin diri sendiri
   * agar tidak mengunci diri keluar.
   */
  async revokeRoleFromUser(
    requesterUserId: string,
    targetUserId: string,
    roleCode: string,
    actorRoles: string[] = [],
  ): Promise<UserRolesDetail> {
    if (requesterUserId === targetUserId && roleCode === 'mis_admin') {
      throw new ForbiddenError('Tidak dapat mencabut role admin diri sendiri.');
    }
    const user = await this.users.findById(targetUserId);
    if (!user) {
      throw new NotFoundError('Pengguna tidak ditemukan');
    }
    const removed = await this.roles.revokeRoleFromUser(targetUserId, roleCode);
    if (!removed) {
      throw new NotFoundError('User tidak memiliki role tersebut');
    }
    await this.auditAdminEvent({
      action: 'role.revoke',
      actor: { actorUserId: requesterUserId, actorRoles },
      targetType: 'user',
      targetId: targetUserId,
      meta: { roleCode },
    });
    return { userId: targetUserId, roles: await this.collectUserRoles(targetUserId) };
  }

  /**
   * Mengubah status akun sales (tangguhkan/aktifkan kembali):
   * akun suspended ditolak login dengan 403 ACCOUNT_SUSPENDED.
   */
  async setUserStatus(
    userId: string,
    input: UserStatusInput,
    actor?: AuditActor,
  ): Promise<{ userId: string; status: string }> {
    if (!this.account) {
      throw new NotFoundError('Profil sales belum tersedia');
    }
    const user = await this.users.findById(userId);
    if (!user) {
      throw new NotFoundError('Pengguna tidak ditemukan');
    }
    const profile = await this.account.findSalesProfileByUserId(userId);
    if (!profile) {
      throw new NotFoundError('Profil sales belum tersedia');
    }
    await this.account.setProfileStatus(userId, input.status);
    if (actor) {
      await this.auditAdminEvent({
        action: `user.${input.status === 'suspended' ? 'suspend' : 'activate'}`,
        actor,
        targetType: 'user',
        targetId: userId,
        meta: { status: input.status },
      });
    }
    return { userId, status: input.status };
  }

  /** Merakit detail role milik user dari daftar kodenya. */
  private async collectUserRoles(userId: string): Promise<Role[]> {
    const codes = await this.roles.findUserRolesByUserId(userId);
    const all = await this.roles.listRoles();
    return codes
      .map((code) => all.find((role) => role.code === code))
      .filter((role): role is Role => role !== undefined);
  }
}
