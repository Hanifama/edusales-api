import { isStaffMember } from '../../shared/access.js';
import type { Pagination } from '../../shared/envelope.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { paginate } from '../../shared/pagination.js';
import type { StoreRepository } from '../stores/stores.repository.js';
import type {
  CreateVisitInput,
  ListVisitsQuery,
  VisitDetailBody,
  VisitSummaryBody,
} from './visits.schemas.js';
import type {
  Visit,
  VisitListRow,
  VisitRepository,
  VisitVersionEntry,
} from './visits.repository.js';

/** Hasil daftar kunjungan beserta pagination untuk respons. */
export interface VisitListResult {
  items: VisitSummaryBody[];
  pagination: Pagination;
}

/** Hasil kirim kunjungan: detail plus flag baru. */
export interface CreatedVisitResult {
  visit: VisitDetailBody;
  created: boolean;
}

/** Penonton daftar: id user plus role dari token. */
export interface VisitViewer {
  userId: string;
  roles: string[];
}

/** Jumlah hari per periode tanggal daftar kunjungan. */
const PERIOD_DAYS: Record<string, number | null> = { all: null, '7d': 7, '30d': 30 };

/** Mengubah baris daftar menjadi ringkasan kartu riwayat. */
export function toVisitSummaryBody(row: VisitListRow): VisitSummaryBody {
  return {
    visit_id: row.id,
    storeId: row.storeId,
    storeName: row.storeName,
    region: row.region,
    at: row.at.toISOString(),
    result: row.result as VisitSummaryBody['result'],
    status: row.status as VisitSummaryBody['status'],
    note: row.note,
    photoCount: row.photoCount,
    location: {
      latitude: row.latitude,
      longitude: row.longitude,
      accuracy: row.accuracy,
    },
    version: row.version,
    revisionReason: row.revisionReason,
  };
}

/** Mengubah entri versi database menjadi riwayat versi respons. */
export function toVisitVersionBody(entry: VisitVersionEntry): {
  version: number;
  at: string;
  status: VisitSummaryBody['status'];
  reason?: string;
} {
  return {
    version: entry.version,
    at: entry.at.toISOString(),
    status: entry.status as VisitSummaryBody['status'],
    ...(entry.reason ? { reason: entry.reason } : {}),
  };
}

/** Logika bisnis kunjungan: daftar, detail, dan kirim hasil lapangan. */
export class VisitService {
  constructor(
    private readonly visits: VisitRepository,
    private readonly stores: StoreRepository,
  ) {}

  /** Mengambil halaman kunjungan dalam cakupan penonton. */
  async listVisits(query: ListVisitsQuery, viewer: VisitViewer): Promise<VisitListResult> {
    const staff = isStaffMember(viewer.roles);
    if (query.salesId && !staff && query.salesId !== viewer.userId) {
      throw new ForbiddenError('Filter sales lain hanya untuk staf.');
    }
    const scopeSalesId = staff ? (query.salesId ?? null) : viewer.userId;
    const days = PERIOD_DAYS[query.period] ?? null;
    const filters = {
      status: query.status,
      since: days === null ? null : new Date(Date.now() - days * 24 * 60 * 60 * 1000),
      storeId: query.storeId,
    };
    const total = await this.visits.countVisits(filters, scopeSalesId);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.visits.listVisits({
      ...filters,
      scopeSalesId,
      limit: query.per_page,
      offset,
    });
    return { items: rows.map(toVisitSummaryBody), pagination };
  }

  /** Mengambil detail satu kunjungan; di luar cakupan dibalas 404. */
  async getVisitDetail(id: string, viewer: VisitViewer): Promise<VisitDetailBody> {
    const visit = await this.findScopedVisit(id, viewer);
    if (!visit) {
      throw new NotFoundError('Kunjungan tidak ditemukan');
    }
    return this.buildVisitDetail(visit);
  }

  /**
   * Mengirim kunjungan baru: idempotent per clientRequestId, toko harus
   * dalam cakupan, dan revisionOf menjadi versi baru rantai tersebut.
   */
  async createVisit(viewerUserId: string, viewer: VisitViewer, input: CreateVisitInput): Promise<CreatedVisitResult> {
    const existing = await this.visits.findVisitByClientRequestId(input.clientRequestId);
    if (existing) {
      if (existing.salesId !== viewerUserId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return { visit: await this.buildVisitDetail(existing), created: false };
    }
    const store = await this.stores.findStoreById(input.storeId);
    if (!store) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    if (!isStaffMember(viewer.roles) && store.ownerUserId !== viewerUserId) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    let version = 1;
    if (input.revisionOf) {
      const parent = await this.findScopedVisit(input.revisionOf, viewer);
      if (!parent) {
        throw new NotFoundError('Kunjungan yang diperbaiki tidak ditemukan');
      }
      if (parent.status !== 'needs_revision') {
        throw new ConflictError('Hanya kunjungan yang diminta perbaikan yang bisa direvisi');
      }
      version = parent.version + 1;
    }
    const visit = await this.visits.createVisitFull({
      salesId: viewerUserId,
      clientRequestId: input.clientRequestId,
      storeId: input.storeId,
      at: new Date(input.at),
      result: input.result,
      note: input.note,
      latitude: input.location.latitude,
      longitude: input.location.longitude,
      accuracy: input.location.accuracy,
      status: 'submitted',
      revisionOf: input.revisionOf ?? null,
      version,
      photos: input.photos,
    });
    await this.stores.recordStoreVisit(input.storeId, visit.at);
    return { visit: await this.buildVisitDetail(visit), created: true };
  }

  /** Mengambil kunjungan bila ada dan berada dalam cakupan penonton. */
  private async findScopedVisit(id: string, viewer: VisitViewer): Promise<Visit | null> {
    const visit = await this.visits.findVisitById(id);
    if (!visit) {
      return null;
    }
    if (!isStaffMember(viewer.roles) && visit.salesId !== viewer.userId) {
      return null;
    }
    return visit;
  }

  /** Merakit respons detail lengkap dengan foto dan riwayat versi. */
  private async buildVisitDetail(visit: Visit): Promise<VisitDetailBody> {
    const [photos, ancestors, store] = await Promise.all([
      this.visits.listVisitPhotos(visit.id),
      this.visits.listVisitAncestors(visit.id),
      this.stores.findStoreById(visit.storeId),
    ]);
    return {
      visit_id: visit.id,
      storeId: visit.storeId,
      storeName: store?.name ?? 'Toko tidak diketahui',
      region: store?.region ?? '-',
      at: visit.at.toISOString(),
      result: visit.result as VisitDetailBody['result'],
      status: visit.status as VisitDetailBody['status'],
      note: visit.note,
      photoCount: photos.length,
      location: {
        latitude: visit.latitude,
        longitude: visit.longitude,
        accuracy: visit.accuracy,
      },
      version: visit.version,
      revisionReason: visit.revisionReason,
      photos,
      history: ancestors.map(toVisitVersionBody),
    };
  }
}
