import { isStaffMember } from '../../shared/access.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';
import type { Pagination } from '../../shared/envelope.js';
import { paginate } from '../../shared/pagination.js';
import { normalizePhone } from '../../shared/phone.js';
import type { AuthUserRepository } from '../auth/auth.repository.js';
import type {
  CreateEditRequestInput,
  CreateStoreInput,
  ListActivitiesQuery,
  ListStoresQuery,
  StoreDetailBody,
  StoreSummaryBody,
  UpdateStoreInput,
} from './stores.schemas.js';
import type {
  Store,
  StoreActivity,
  StoreActivityRepository,
  StoreEditRequest,
  StoreRepository,
  StoreSort,
} from './stores.repository.js';

/** Alasan kecocokan duplikat: nomor sama atau nama mirip. */
export type DuplicateReason = 'phone' | 'name';

/** Jumlah hari per periode riwayat cerminan aplikasi. */
const ACTIVITY_PERIOD_DAYS: Record<string, number | null> = { all: null, '7d': 7, '30d': 30 };

/** Batas bawah tanggal dari periode riwayat, null bila semua. */
function periodToSince(period: string): Date | null {
  const days = ACTIVITY_PERIOD_DAYS[period];
  if (!days) {
    return null;
  }
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/** Kandidat duplikat: toko yang mirip plus alasannya. */
export interface DuplicateMatch {
  store: Store;
  reason: DuplicateReason;
}

/** Hasil daftar toko beserta pagination untuk respons. */
export interface StoreListResult {
  items: StoreSummaryBody[];
  pagination: Pagination;
}

/** Hasil buat toko: detail, flag baru, dan kandidat duplikat. */
export interface CreatedStoreResult {
  store: StoreDetailBody;
  created: boolean;
  duplicates: { store: StoreSummaryBody; reason: DuplicateReason }[];
}

/** Hasil daftar aktivitas toko beserta pagination untuk respons. */
export interface StoreActivityListResult {
  items: StoreDetailBody['activities'];
  pagination: Pagination;
}

/** Hasil ajukan edit toko: pengajuan plus flag baru. */
export interface CreatedEditRequestResult {
  request: {
    request_id: string;
    storeId: string;
    status: string;
    reason: string;
    requestedAt: string;
  };
  created: boolean;
}

/** Penonton daftar: id user plus role dari token. */
export interface StoreViewer {
  userId: string;
  roles: string[];
}

/** Mengubah digit HP ke bentuk 0... untuk perbandingan duplikat. */
export function digitsOfPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.startsWith('62') ? `0${digits.slice(2)}` : digits;
}

/** Kata generik yang diabaikan saat membandingkan nama toko. */
const GENERIC_STORE_WORDS = /\b(toko|apotek|kios|warung|pt|cv|ud)\b/g;

/** Menyeragamkan nama toko untuk perbandingan kemiripan. */
export function normalizeStoreName(value: string): string {
  return value.toLowerCase().replace(GENERIC_STORE_WORDS, ' ').replace(/[^a-z0-9]/g, '');
}

/**
 * Mencari toko yang kemungkinan sama dari daftar kandidat.
 * Aturan disalin dari aplikasi: hanya peringatan, tidak memblokir.
 */
export function findDuplicateStores(
  candidates: Store[],
  input: { name: string; phone: string; region: string },
  excludeId?: string,
): DuplicateMatch[] {
  const phone = digitsOfPhone(input.phone);
  const name = normalizeStoreName(input.name);
  const matches: DuplicateMatch[] = [];
  for (const store of candidates) {
    if (store.id === excludeId) {
      continue;
    }
    if (phone.length >= 8 && digitsOfPhone(store.phone) === phone) {
      matches.push({ store, reason: 'phone' });
      continue;
    }
    const other = normalizeStoreName(store.name);
    const similar =
      name.length >= 4 && other.length >= 4 && (other.includes(name) || name.includes(other));
    if (similar && store.region === input.region) {
      matches.push({ store, reason: 'name' });
    }
  }
  return matches;
}

/** Mengubah toko internal menjadi ringkasan kartu daftar. */
export function toStoreSummaryBody(store: Store): StoreSummaryBody {
  return {
    store_id: store.id,
    name: store.name,
    region: store.region,
    phone: store.phone,
    photoUri: store.photoUrl,
    status: store.status,
    visitCount: store.visitCount,
    salesTotal: store.salesTotal,
    lastVisit: store.lastVisitOn,
    createdAt: store.createdAt.toISOString(),
  };
}

/** Data tambahan detail yang diambil dari repository lain. */
export interface StoreDetailExtras {
  activities: StoreDetailBody['activities'];
  pendingEditRequest: StoreDetailBody['pendingEditRequest'];
  lastSaleAt?: string;
}

/** Mengubah toko internal menjadi detail lengkap. */
export function toStoreDetailBody(
  store: Store,
  ownerName: string,
  extras: StoreDetailExtras = { activities: [], pendingEditRequest: null },
): StoreDetailBody {
  return {
    ...toStoreSummaryBody(store),
    address: store.address,
    pic: store.pic,
    whatsapp: store.phone,
    location:
      store.latitude === null || store.longitude === null
        ? null
        : { latitude: store.latitude, longitude: store.longitude, accuracy: store.accuracy },
    relationship: {
      assignedSince: store.createdAt.toISOString().slice(0, 10),
      region: store.region,
      assignedSalesName: ownerName,
      ...(store.lastVisitOn ? { lastVisitAt: store.lastVisitOn } : {}),
      ...(extras.lastSaleAt ? { lastSaleAt: extras.lastSaleAt } : {}),
    },
    activities: extras.activities,
    pendingEditRequest: extras.pendingEditRequest,
  };
}

/** Mengubah aktivitas database menjadi respons. */
export function toStoreActivityBody(activity: StoreActivity): StoreDetailBody['activities'][number] {
  return {
    id: activity.id,
    kind: activity.kind,
    at: activity.at.toISOString(),
    ...(activity.note ? { note: activity.note } : {}),
    ...(activity.productCount === null ? {} : { productCount: activity.productCount }),
    ...(activity.amount === null ? {} : { amount: activity.amount }),
    status: activity.status,
  };
}

/** Mengubah pengajuan edit database menjadi respons. */
export function toEditRequestBody(request: StoreEditRequest): CreatedEditRequestResult['request'] {
  return {
    request_id: request.id,
    storeId: request.storeId,
    status: request.status,
    reason: request.reason,
    requestedAt: request.requestedAt.toISOString(),
  };
}

/** Logika bisnis toko: daftar, detail, tambah, ubah, cek duplikat, aktivitas. */
export class StoreService {
  constructor(
    private readonly stores: StoreRepository,
    private readonly users: AuthUserRepository,
    private readonly activities: StoreActivityRepository,
  ) {}

  /** Mengambil halaman toko dalam cakupan penonton. */
  async listStores(query: ListStoresQuery, viewer: StoreViewer): Promise<StoreListResult> {
    const scopeUserId = isStaffMember(viewer.roles) ? null : viewer.userId;
    const total = await this.stores.countStores(query, scopeUserId);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const items = await this.stores.listStores({
      q: query.q,
      status: query.status,
      region: query.region,
      scopeUserId,
      sort: query.sort as StoreSort,
      limit: query.per_page,
      offset,
    });
    return { items: items.map(toStoreSummaryBody), pagination };
  }

  /** Mengambil daftar wilayah unik terurut dalam cakupan penonton. */
  async listRegions(viewer: StoreViewer): Promise<string[]> {
    const scopeUserId = isStaffMember(viewer.roles) ? null : viewer.userId;
    return this.stores.listRegions(scopeUserId);
  }

  /** Mengambil detail satu toko; di luar cakupan dibalas 404. */
  async getStoreDetail(id: string, viewer: StoreViewer): Promise<StoreDetailBody> {
    const store = await this.findScopedStore(id, viewer);
    if (!store) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    return this.buildStoreDetail(store);
  }

  /**
   * Membuat toko baru: idempotent per clientRequestId dan mengembalikan
   * kandidat duplikat sebagai peringatan.
   */
  async createStore(
    viewerUserId: string,
    input: CreateStoreInput,
  ): Promise<CreatedStoreResult> {
    const existing = await this.stores.findStoreByClientRequestId(input.clientRequestId);
    if (existing) {
      if (existing.ownerUserId !== viewerUserId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return {
        store: await this.buildStoreDetail(existing),
        created: false,
        duplicates: await this.collectDuplicates(existing),
      };
    }
    const store = await this.stores.createStore({
      ownerUserId: viewerUserId,
      clientRequestId: input.clientRequestId,
      name: input.name.trim(),
      address: input.address.trim(),
      pic: input.pic.trim(),
      phone: normalizePhone(input.phone),
      region: input.region.trim(),
      photoUrl: input.photoUrl?.trim() || null,
      latitude: input.location.latitude,
      longitude: input.location.longitude,
      accuracy: input.location.accuracy,
    });
    return {
      store: await this.buildStoreDetail(store),
      created: true,
      duplicates: await this.collectDuplicates(store),
    };
  }

  /**
   * Mengubah toko milik sendiri (atau oleh staf); alasan perubahan
   * diterima untuk kompatibilitas aplikasi dan diabaikan sampai
   * alur review tersedia.
   */
  async updateStore(
    id: string,
    viewer: StoreViewer,
    input: UpdateStoreInput,
  ): Promise<StoreDetailBody> {
    const store = await this.findScopedStore(id, viewer);
    if (!store) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    if (!isStaffMember(viewer.roles) && store.ownerUserId !== viewer.userId) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    const updated = await this.stores.updateStore(id, {
      name: input.name.trim(),
      address: input.address.trim(),
      pic: input.pic.trim(),
      phone: normalizePhone(input.phone),
      region: input.region.trim(),
      photoUrl: input.photoUrl?.trim(),
    });
    if (!updated) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    return this.buildStoreDetail(updated);
  }

  /** Mencari kandidat duplikat dalam cakupan penonton. */
  async findDuplicates(
    viewer: StoreViewer,
    input: { name: string; phone: string; region: string; excludeId?: string },
  ): Promise<{ store: StoreSummaryBody; reason: DuplicateReason }[]> {
    const scopeUserId = isStaffMember(viewer.roles) ? null : viewer.userId;
    const candidates = await this.stores.findDuplicateCandidates({
      phoneDigits: digitsOfPhone(input.phone),
      region: input.region,
      excludeId: input.excludeId,
      scopeUserId,
    });
    return findDuplicateStores(candidates, input, input.excludeId).map((match) => ({
      store: toStoreSummaryBody(match.store),
      reason: match.reason,
    }));
  }

  /** Mengambil halaman aktivitas toko; di luar cakupan dibalas 404. */
  async listStoreActivities(
    id: string,
    viewer: StoreViewer,
    query: ListActivitiesQuery,
  ): Promise<StoreActivityListResult> {
    const store = await this.findScopedStore(id, viewer);
    if (!store) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    const filters = {
      kind: query.kind,
      group: query.group,
      since: periodToSince(query.period),
      q: query.q,
    };
    const total = await this.activities.countStoreActivities(id, filters);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.activities.listStoreActivities(id, query.per_page, offset, filters);
    return { items: rows.map(toStoreActivityBody), pagination };
  }

  /**
   * Mengajukan perubahan data toko: idempotent per clientRequestId,
   * satu pending per toko. Berlaku setelah direview (modul review
   * menyusul); PUT langsung tetap untuk koreksi staf.
   */
  async createEditRequest(
    viewerUserId: string,
    viewer: StoreViewer,
    storeId: string,
    input: CreateEditRequestInput,
  ): Promise<CreatedEditRequestResult> {
    const store = await this.findScopedStore(storeId, viewer);
    if (!store) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    const existing = await this.stores.findStoreEditRequestByClientRequestId(input.clientRequestId);
    if (existing) {
      if (existing.salesId !== viewerUserId || existing.storeId !== storeId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return { request: toEditRequestBody(existing), created: false };
    }
    const pending = await this.stores.findPendingStoreEditRequest(storeId);
    if (pending) {
      throw new ConflictError('Sudah ada pengajuan yang menunggu review');
    }
    const request = await this.stores.createStoreEditRequest({
      storeId,
      salesId: viewerUserId,
      clientRequestId: input.clientRequestId,
      name: input.name.trim(),
      address: input.address.trim(),
      pic: input.pic.trim(),
      phone: normalizePhone(input.phone),
      region: input.region.trim(),
      photoUrl: input.photoUrl?.trim() || null,
      reason: input.reason.trim(),
    });
    return { request: toEditRequestBody(request), created: true };
  }

  /** Mengambil toko bila ada dan berada dalam cakupan penonton. */
  private async findScopedStore(id: string, viewer: StoreViewer): Promise<Store | null> {
    const store = await this.stores.findStoreById(id);
    if (!store) {
      return null;
    }
    if (!isStaffMember(viewer.roles) && store.ownerUserId !== viewer.userId) {
      return null;
    }
    return store;
  }

  /** Merakit respons detail lengkap dengan aktivitas terbaru. */
  private async buildStoreDetail(store: Store): Promise<StoreDetailBody> {
    let ownerName = 'Tidak diketahui';
    if (store.ownerUserId) {
      const owner = await this.users.findById(store.ownerUserId);
      if (owner) {
        ownerName = owner.name;
      }
    }
    const [recent, pending, lastSaleAt] = await Promise.all([
      this.activities.listStoreActivities(store.id, 5, 0),
      this.stores.findPendingStoreEditRequest(store.id),
      this.activities.findLastStoreSaleAt(store.id),
    ]);
    return toStoreDetailBody(store, ownerName, {
      activities: recent.map(toStoreActivityBody),
      pendingEditRequest: pending
        ? { requestedAt: pending.requestedAt.toISOString(), reason: pending.reason }
        : null,
      ...(lastSaleAt ? { lastSaleAt: lastSaleAt.toISOString().slice(0, 10) } : {}),
    });
  }

  /** Menghitung kandidat duplikat milik owner yang sama. */
  private async collectDuplicates(
    store: Store,
  ): Promise<{ store: StoreSummaryBody; reason: DuplicateReason }[]> {
    const candidates = await this.stores.findDuplicateCandidates({
      phoneDigits: digitsOfPhone(store.phone),
      region: store.region,
      excludeId: store.id,
      scopeUserId: store.ownerUserId,
    });
    return findDuplicateStores(candidates, store, store.id).map((match) => ({
      store: toStoreSummaryBody(match.store),
      reason: match.reason,
    }));
  }
}
