import { randomUUID } from 'node:crypto';
import { isStaffMember } from '../../shared/access.js';
import type { Pagination } from '../../shared/envelope.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { paginate } from '../../shared/pagination.js';
import type { StoreRepository } from '../stores/stores.repository.js';
import type {
  CreateFollowUpInput,
  FollowUpBody,
  ListFollowUpsQuery,
  UpdateFollowUpInput,
} from './follow-ups.schemas.js';
import {
  type FollowUp,
  type FollowUpListRow,
  type FollowUpRepository,
  resolveFollowUpStatus,
} from './follow-ups.repository.js';

/** Hasil daftar follow-up beserta pagination untuk respons. */
export interface FollowUpListResult {
  items: FollowUpBody[];
  pagination: Pagination;
}

/** Hasil buat jadwal: item plus flag baru. */
export interface CreatedFollowUpResult {
  followUp: FollowUpBody;
  created: boolean;
}

/** Penonton daftar: id user plus role dari token. */
export interface FollowUpViewer {
  userId: string;
  roles: string[];
}

/** Mengubah baris database menjadi respons dengan status tampil. */
export function toFollowUpBody(row: FollowUpListRow, now: Date): FollowUpBody {
  return {
    follow_up_id: row.id,
    storeId: row.storeId,
    storeName: row.storeName,
    storeRegion: row.storeRegion,
    scheduledAt: row.scheduledAt.toISOString(),
    remindBeforeMinutes: row.remindBeforeMinutes,
    note: row.note,
    status: resolveFollowUpStatus(row.status, row.scheduledAt, now) as FollowUpBody['status'],
    visitId: row.visitId,
    notificationId: row.notificationId,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

/** Logika bisnis follow-up: daftar, buat, ubah, selesaikan. */
export class FollowUpService {
  constructor(
    private readonly followUps: FollowUpRepository,
    private readonly stores: StoreRepository,
  ) {}

  /** Mengambil halaman jadwal dalam cakupan penonton. */
  async listFollowUps(query: ListFollowUpsQuery, viewer: FollowUpViewer): Promise<FollowUpListResult> {
    const staff = isStaffMember(viewer.roles);
    if (query.salesId && !staff && query.salesId !== viewer.userId) {
      throw new ForbiddenError('Filter sales lain hanya untuk staf.');
    }
    const scopeSalesId = staff ? (query.salesId ?? null) : viewer.userId;
    const now = new Date();
    const filters = { q: query.q, status: query.status, storeId: query.storeId };
    const total = await this.followUps.countFollowUps(filters, scopeSalesId, now);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.followUps.listFollowUps(
      { ...filters, scopeSalesId, limit: query.per_page, offset },
      now,
    );
    return { items: rows.map((row) => toFollowUpBody(row, now)), pagination };
  }

  /** Mengambil satu jadwal; di luar cakupan dibalas 404. */
  async getFollowUpDetail(id: string, viewer: FollowUpViewer): Promise<FollowUpBody> {
    const item = await this.findScopedFollowUp(id, viewer);
    if (!item) {
      throw new NotFoundError('Jadwal tidak ditemukan');
    }
    return this.buildFollowUpBody(item);
  }

  /**
   * Membuat jadwal baru: idempotent per clientRequestId, toko harus
   * dalam cakupan.
   */
  async createFollowUp(
    viewerUserId: string,
    viewer: FollowUpViewer,
    input: CreateFollowUpInput,
  ): Promise<CreatedFollowUpResult> {
    // Aplikasi belum mengirim idempotency key: buatkan di server bila absen.
    const clientRequestId = input.clientRequestId ?? randomUUID();
    if (input.clientRequestId) {
      const existing = await this.followUps.findFollowUpByClientRequestId(input.clientRequestId);
      if (existing) {
        if (existing.salesId !== viewerUserId) {
          throw new ConflictError('clientRequestId sudah dipakai');
        }
        return { followUp: await this.buildFollowUpBody(existing), created: false };
      }
    }
    await this.requireScopedStore(input.storeId, viewerUserId, viewer);
    const created = await this.followUps.createFollowUp({
      salesId: viewerUserId,
      clientRequestId,
      storeId: input.storeId,
      scheduledAt: new Date(input.scheduledAt),
      remindBeforeMinutes: input.remindBeforeMinutes,
      note: input.note,
      visitId: input.visitId ?? null,
      notificationId: input.notificationId ?? null,
    });
    return { followUp: await this.buildFollowUpBody(created), created: true };
  }

  /**
   * Mengubah jadwal milik sendiri (atau oleh staf): jadwal ulang,
   * catatan, pengingat, toko, dan status. Completed mengisi
   * completedAt; keluar dari completed mengosongkannya.
   */
  async updateFollowUp(
    id: string,
    viewer: FollowUpViewer,
    input: UpdateFollowUpInput,
  ): Promise<FollowUpBody> {
    const item = await this.findScopedFollowUp(id, viewer);
    if (!item) {
      throw new NotFoundError('Jadwal tidak ditemukan');
    }
    if (input.storeId && input.storeId !== item.storeId) {
      await this.requireScopedStore(input.storeId, viewer.userId, viewer);
    }
    const status = input.status ?? item.status;
    const updated = await this.followUps.updateFollowUp(id, {
      storeId: input.storeId,
      scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : undefined,
      remindBeforeMinutes: input.remindBeforeMinutes,
      note: input.note,
      notificationId: input.notificationId,
      status: input.status,
      completedAt:
        input.status === undefined
          ? undefined
          : status === 'completed'
            ? (item.completedAt ?? new Date())
            : null,
    });
    if (!updated) {
      throw new NotFoundError('Jadwal tidak ditemukan');
    }
    return this.buildFollowUpBody(updated);
  }

  /** Mengambil jadwal bila ada dan berada dalam cakupan penonton. */
  private async findScopedFollowUp(id: string, viewer: FollowUpViewer): Promise<FollowUp | null> {
    const item = await this.followUps.findFollowUpById(id);
    if (!item) {
      return null;
    }
    if (!isStaffMember(viewer.roles) && item.salesId !== viewer.userId) {
      return null;
    }
    return item;
  }

  /** Memastikan toko ada dan berada dalam cakupan penonton. */
  private async requireScopedStore(
    storeId: string,
    viewerUserId: string,
    viewer: FollowUpViewer,
  ): Promise<void> {
    const store = await this.stores.findStoreById(storeId);
    if (!store) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    if (!isStaffMember(viewer.roles) && store.ownerUserId !== viewerUserId) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
  }

  /** Merakit respons satu jadwal dengan nama toko. */
  private async buildFollowUpBody(item: FollowUp): Promise<FollowUpBody> {
    const store = await this.stores.findStoreById(item.storeId);
    return toFollowUpBody(
      {
        ...item,
        storeName: store?.name ?? 'Toko tidak diketahui',
        storeRegion: store?.region ?? '-',
      },
      new Date(),
    );
  }
}
