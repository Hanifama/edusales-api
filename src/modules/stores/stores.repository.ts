import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { toIsoDate, toJakartaDateString } from '../../shared/dates.js';
import { ConflictError } from '../../shared/errors.js';

/** Toko apa adanya dari database. */
export interface Store {
  id: string;
  ownerUserId: string | null;
  clientRequestId: string | null;
  name: string;
  address: string;
  pic: string;
  phone: string;
  region: string;
  photoUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  status: string;
  visitCount: number;
  salesTotal: number;
  lastVisitOn: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Filter daftar toko. */
export interface StoreFilters {
  q?: string;
  status?: string;
  region?: string;
}

/** Urutan daftar toko. */
export type StoreSort = 'recent' | 'name' | 'sales';

/** Input daftar toko plus cakupan, sort, dan jendela halaman. */
export interface ListStoresInput extends StoreFilters {
  /** Id user pembatas; null berarti semua toko (staf). */
  scopeUserId: string | null;
  sort: StoreSort;
  limit: number;
  offset: number;
}

/** Data untuk membuat toko baru. */
export interface CreateStoreInput {
  ownerUserId: string;
  clientRequestId: string;
  name: string;
  address: string;
  pic: string;
  phone: string;
  region: string;
  photoUrl: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

/** Data untuk mengubah toko (foto opsional = dipertahankan). */
export interface UpdateStoreInput {
  name: string;
  address: string;
  pic: string;
  phone: string;
  region: string;
  photoUrl?: string;
}

/** Masukan pencarian kandidat duplikat. */
export interface DuplicateCandidatesInput {
  phoneDigits: string;
  region: string;
  excludeId?: string;
  scopeUserId: string | null;
}

/** Kontrak penyimpanan master toko. */
export interface StoreRepository {
  /** Mengambil toko berdasarkan id, null bila tidak ada. */
  findStoreById(id: string): Promise<Store | null>;
  /** Mengambil toko berdasarkan idempotency key, null bila belum pernah. */
  findStoreByClientRequestId(clientRequestId: string): Promise<Store | null>;
  /** Menghitung total toko yang cocok dengan filter dan cakupan. */
  countStores(filters: StoreFilters, scopeUserId: string | null): Promise<number>;
  /** Mengambil halaman toko yang cocok dengan filter dan cakupan. */
  listStores(input: ListStoresInput): Promise<Store[]>;
  /** Mengambil daftar wilayah unik terurut dalam cakupan. */
  listRegions(scopeUserId: string | null): Promise<string[]>;
  /** Mengambil kandidat duplikat (nomor sama atau wilayah sama). */
  findDuplicateCandidates(input: DuplicateCandidatesInput): Promise<Store[]>;
  /** Menyimpan toko baru. */
  createStore(input: CreateStoreInput): Promise<Store>;
  /** Mengubah toko dan mengembalikannya, null bila tidak ada. */
  updateStore(id: string, input: UpdateStoreInput): Promise<Store | null>;
  /** Mencatat satu kunjungan: visit_count +1 dan last_visit_on termutakhir. */
  recordStoreVisit(storeId: string, visitAt: Date): Promise<void>;
  /** Mengambil pengajuan edit berdasarkan idempotency key, null bila belum pernah. */
  findStoreEditRequestByClientRequestId(clientRequestId: string): Promise<StoreEditRequest | null>;
  /** Mengambil pengajuan edit pending satu toko, null bila tidak ada. */
  findPendingStoreEditRequest(storeId: string): Promise<StoreEditRequest | null>;
  /** Menyimpan pengajuan edit toko baru. */
  createStoreEditRequest(input: CreateStoreEditRequestRecord): Promise<StoreEditRequest>;
}

/** Pengajuan perubahan data toko. */
export interface StoreEditRequest {
  id: string;
  storeId: string;
  salesId: string;
  clientRequestId: string;
  name: string;
  address: string;
  pic: string;
  phone: string;
  region: string;
  photoUrl: string | null;
  reason: string;
  status: string;
  requestedAt: Date;
}

/** Data untuk menyimpan pengajuan edit toko baru. */
export interface CreateStoreEditRequestRecord {
  storeId: string;
  salesId: string;
  clientRequestId: string;
  name: string;
  address: string;
  pic: string;
  phone: string;
  region: string;
  photoUrl: string | null;
  reason: string;
}

/** Satu entri riwayat aktivitas toko (kunjungan atau penjualan). */
export interface StoreActivity {
  id: string;
  kind: 'visit' | 'sale';
  at: Date;
  note: string | null;
  productCount: number | null;
  amount: number | null;
  status: string;
}

/** Filter riwayat aktivitas toko cerminan aplikasi. */
export interface StoreActivityFilters {
  kind?: string;
  group?: string;
  since?: Date | null;
  q?: string;
}

/** Status kunjungan per kelompok cerminan buildFeed aplikasi. */
const VISIT_GROUP_STATUS: Record<string, string[]> = {
  processing: ['submitted', 'rm_review', 'awaiting_sh'],
  needs_revision: ['needs_revision'],
  done: ['approved'],
  closed: ['rejected'],
};

/** Status penjualan per kelompok cerminan buildFeed aplikasi. */
const SALE_GROUP_STATUS: Record<string, string[]> = {
  processing: ['submitted'],
  needs_revision: ['needs_revision'],
  done: ['validated'],
  closed: ['rejected', 'cancelled'],
};

/** Kontrak penyimpanan riwayat aktivitas toko. */
export interface StoreActivityRepository {
  /** Menghitung total kunjungan + penjualan satu toko sesuai filter. */
  countStoreActivities(storeId: string, filters?: StoreActivityFilters): Promise<number>;
  /** Mengambil halaman aktivitas satu toko sesuai filter, terbaru dulu. */
  listStoreActivities(
    storeId: string,
    limit: number,
    offset: number,
    filters?: StoreActivityFilters,
  ): Promise<StoreActivity[]>;
  /** Mengambil waktu penjualan terakhir satu toko, null bila belum ada. */
  findLastStoreSaleAt(storeId: string): Promise<Date | null>;
}

/** Klausa WHERE satu cabang UNION riwayat; draf penjualan selalu dikecualikan ala aplikasi. */
function activityBranchWhere(
  kind: 'visit' | 'sale',
  filters: StoreActivityFilters,
  startAt: number,
): { text: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];
  if (filters.kind && filters.kind !== 'all' && filters.kind !== kind) {
    return { text: ' AND FALSE', values };
  }
  if (kind === 'sale') {
    conditions.push("status <> 'draft'");
  }
  if (filters.group && filters.group !== 'all') {
    const allowed = kind === 'visit' ? VISIT_GROUP_STATUS[filters.group] : SALE_GROUP_STATUS[filters.group];
    if (!allowed) {
      return { text: ' AND FALSE', values };
    }
    const placeholders = allowed.map((_, index) => `$${startAt + values.length + index}`);
    values.push(...allowed);
    conditions.push(`status IN (${placeholders.join(', ')})`);
  }
  if (filters.since) {
    values.push(filters.since);
    conditions.push(`at >= $${startAt + values.length - 1}`);
  }
  const q = filters.q?.trim();
  if (q) {
    values.push(`%${q}%`);
    conditions.push(`note ILIKE $${startAt + values.length - 1}`);
  }
  return { text: conditions.length > 0 ? ` AND ${conditions.join(' AND ')}` : '', values };
}

/** Mengecek satu aktivitas terhadap filter riwayat (dipakai implementasi memori). */
function matchesActivityFilters(
  activity: { kind: 'visit' | 'sale'; at: Date; note: string | null; status: string },
  filters: StoreActivityFilters,
): boolean {
  if (activity.kind === 'sale' && activity.status === 'draft') {
    return false;
  }
  if (filters.kind && filters.kind !== 'all' && activity.kind !== filters.kind) {
    return false;
  }
  if (filters.group && filters.group !== 'all') {
    const allowed =
      activity.kind === 'visit' ? VISIT_GROUP_STATUS[filters.group] : SALE_GROUP_STATUS[filters.group];
    if (!allowed || !allowed.includes(activity.status)) {
      return false;
    }
  }
  if (filters.since && activity.at.getTime() < filters.since.getTime()) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (q && !(activity.note ?? '').toLowerCase().includes(q)) {
    return false;
  }
  return true;
}

/** Mengecek kecocokan filter untuk satu toko (dipakai implementasi memori). */
function matchesFilters(store: Store, filters: StoreFilters, scopeUserId: string | null): boolean {
  if (scopeUserId && store.ownerUserId !== scopeUserId) {
    return false;
  }
  if (filters.status && filters.status !== 'all' && store.status !== filters.status) {
    return false;
  }
  if (filters.region && filters.region !== 'all' && store.region !== filters.region) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (!q) {
    return true;
  }
  const digits = q.replace(/\D/g, '');
  return (
    store.name.toLowerCase().includes(q) ||
    store.region.toLowerCase().includes(q) ||
    (digits.length > 0 && store.phone.replace(/\D/g, '').includes(digits))
  );
}

/** Mengurutkan toko cerminan aplikasi. */
function sortStoresInMemory(stores: Store[], sort: StoreSort): Store[] {
  const copy = [...stores];
  switch (sort) {
    case 'name':
      return copy.sort(
        (a, b) => a.name.localeCompare(b.name, 'id') || a.id.localeCompare(b.id),
      );
    case 'sales':
      return copy.sort((a, b) => b.salesTotal - a.salesTotal || a.id.localeCompare(b.id));
    case 'recent':
      return copy.sort(
        (a, b) => (b.lastVisitOn ?? '').localeCompare(a.lastVisitOn ?? '') || a.id.localeCompare(b.id),
      );
  }
}

/** Penyimpanan toko di memori untuk tests. */
export class InMemoryStoreRepository implements StoreRepository {
  private readonly storesById = new Map<string, Store>();
  private readonly idsByClientRequestId = new Map<string, string>();
  private readonly editRequestsById = new Map<string, StoreEditRequest>();
  private readonly editRequestIdsByClientRequestId = new Map<string, string>();

  /** Menanam toko untuk kebutuhan tests. */
  seedStore(store: Store): void {
    this.storesById.set(store.id, store);
    if (store.clientRequestId) {
      this.idsByClientRequestId.set(store.clientRequestId, store.id);
    }
  }

  /** Mengambil toko dari Map berdasarkan id. */
  async findStoreById(id: string): Promise<Store | null> {
    return this.storesById.get(id) ?? null;
  }

  /** Mengambil toko dari Map berdasarkan idempotency key. */
  async findStoreByClientRequestId(clientRequestId: string): Promise<Store | null> {
    const id = this.idsByClientRequestId.get(clientRequestId);
    if (!id) return null;
    return this.storesById.get(id) ?? null;
  }

  /** Menghitung toko yang cocok dari Map. */
  async countStores(filters: StoreFilters, scopeUserId: string | null): Promise<number> {
    return [...this.storesById.values()].filter((store) =>
      matchesFilters(store, filters, scopeUserId),
    ).length;
  }

  /** Mengambil halaman toko yang cocok dari Map. */
  async listStores(input: ListStoresInput): Promise<Store[]> {
    const filtered = [...this.storesById.values()].filter((store) =>
      matchesFilters(store, input, input.scopeUserId),
    );
    const sorted = sortStoresInMemory(filtered, input.sort);
    return sorted.slice(input.offset, input.offset + input.limit);
  }

  /** Mengambil wilayah unik terurut dari Map. */
  async listRegions(scopeUserId: string | null): Promise<string[]> {
    const regions = new Set<string>();
    for (const store of this.storesById.values()) {
      if (!scopeUserId || store.ownerUserId === scopeUserId) {
        regions.add(store.region);
      }
    }
    return [...regions].sort((a, b) => a.localeCompare(b, 'id'));
  }

  /** Mengambil kandidat duplikat dari Map. */
  async findDuplicateCandidates(input: DuplicateCandidatesInput): Promise<Store[]> {
    return [...this.storesById.values()].filter((store) => {
      if (input.scopeUserId && store.ownerUserId !== input.scopeUserId) {
        return false;
      }
      if (input.excludeId && store.id === input.excludeId) {
        return false;
      }
      if (input.phoneDigits.length >= 8 && store.phone.replace(/\D/g, '') === input.phoneDigits) {
        return true;
      }
      return store.region === input.region;
    });
  }

  /** Menyimpan toko baru dengan id UUID acak. */
  async createStore(input: CreateStoreInput): Promise<Store> {
    if (this.idsByClientRequestId.has(input.clientRequestId)) {
      throw new ConflictError('Toko sudah pernah dibuat');
    }
    const now = new Date();
    const store: Store = {
      id: randomUUID(),
      ownerUserId: input.ownerUserId,
      clientRequestId: input.clientRequestId,
      name: input.name,
      address: input.address,
      pic: input.pic,
      phone: input.phone,
      region: input.region,
      photoUrl: input.photoUrl,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracy: input.accuracy,
      status: 'active',
      visitCount: 0,
      salesTotal: 0,
      lastVisitOn: null,
      createdAt: now,
      updatedAt: now,
    };
    this.storesById.set(store.id, store);
    this.idsByClientRequestId.set(input.clientRequestId, store.id);
    return store;
  }

  /** Mengubah toko di Map. */
  async updateStore(id: string, input: UpdateStoreInput): Promise<Store | null> {
    const existing = this.storesById.get(id);
    if (!existing) {
      return null;
    }
    const updated: Store = {
      ...existing,
      name: input.name,
      address: input.address,
      pic: input.pic,
      phone: input.phone,
      region: input.region,
      photoUrl: input.photoUrl ?? existing.photoUrl,
      updatedAt: new Date(),
    };
    this.storesById.set(id, updated);
    return updated;
  }

  /** Mencatat kunjungan di Map: counter +1 dan tanggal termutakhir. */
  async recordStoreVisit(storeId: string, visitAt: Date): Promise<void> {
    const store = this.storesById.get(storeId);
    if (!store) {
      return;
    }
    const day = toJakartaDateString(visitAt);
    this.storesById.set(storeId, {
      ...store,
      visitCount: store.visitCount + 1,
      lastVisitOn: !store.lastVisitOn || store.lastVisitOn < day ? day : store.lastVisitOn,
      updatedAt: new Date(),
    });
  }

  /** Mengambil pengajuan edit dari Map berdasarkan idempotency key. */
  async findStoreEditRequestByClientRequestId(clientRequestId: string): Promise<StoreEditRequest | null> {
    const id = this.editRequestIdsByClientRequestId.get(clientRequestId);
    if (!id) return null;
    return this.editRequestsById.get(id) ?? null;
  }

  /** Mengambil pengajuan edit pending dari Map. */
  async findPendingStoreEditRequest(storeId: string): Promise<StoreEditRequest | null> {
    for (const request of this.editRequestsById.values()) {
      if (request.storeId === storeId && request.status === 'pending') {
        return request;
      }
    }
    return null;
  }

  /** Menyimpan pengajuan edit baru dengan id UUID acak. */
  async createStoreEditRequest(input: CreateStoreEditRequestRecord): Promise<StoreEditRequest> {
    if (this.editRequestIdsByClientRequestId.has(input.clientRequestId)) {
      throw new ConflictError('Pengajuan sudah pernah dikirim');
    }
    const request: StoreEditRequest = {
      id: randomUUID(),
      storeId: input.storeId,
      salesId: input.salesId,
      clientRequestId: input.clientRequestId,
      name: input.name,
      address: input.address,
      pic: input.pic,
      phone: input.phone,
      region: input.region,
      photoUrl: input.photoUrl,
      reason: input.reason,
      status: 'pending',
      requestedAt: new Date(),
    };
    this.editRequestsById.set(request.id, request);
    this.editRequestIdsByClientRequestId.set(request.clientRequestId, request.id);
    return request;
  }
}

/** Baris mentah tabel stores dari driver pg. */
interface StoreRow {
  store_id: string;
  owner_user_id: string | null;
  client_request_id: string | null;
  name: string;
  address: string;
  pic: string;
  phone: string;
  region: string;
  photo_url: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  status: string;
  visit_count: number;
  sales_total: string | number;
  last_visit_on: Date | string | null;
  created_at: Date;
  updated_at: Date;
}

/** Memetakan baris database menjadi Store aplikasi. */
function toStore(row: StoreRow): Store {
  return {
    id: row.store_id,
    ownerUserId: row.owner_user_id,
    clientRequestId: row.client_request_id,
    name: row.name,
    address: row.address,
    pic: row.pic,
    phone: row.phone,
    region: row.region,
    photoUrl: row.photo_url,
    latitude: row.latitude,
    longitude: row.longitude,
    accuracy: row.accuracy,
    status: row.status,
    visitCount: Number(row.visit_count),
    salesTotal: Number(row.sales_total),
    lastVisitOn: toIsoDate(row.last_visit_on),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Kolom standar tabel stores. */
const SELECT_STORE = `SELECT store_id, owner_user_id, client_request_id, name, address,
  pic, phone, region, photo_url, latitude, longitude, accuracy, status,
  visit_count, sales_total, last_visit_on, created_at, updated_at FROM stores`;

/** Klausa WHERE daftar toko; urutan parameter mengikuti argumen. */
function storeFilterWhere(
  filters: StoreFilters,
  scopeUserId: string | null,
  startAt: number,
): { text: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];
  // Nomor placeholder diambil SEBELUM push agar $1 merujuk values[0].
  const next = (): string => `$${startAt + values.length}`;
  if (scopeUserId) {
    const param = next();
    values.push(scopeUserId);
    conditions.push(`owner_user_id = ${param}`);
  }
  if (filters.status && filters.status !== 'all') {
    const param = next();
    values.push(filters.status);
    conditions.push(`status = ${param}`);
  }
  if (filters.region && filters.region !== 'all') {
    const param = next();
    values.push(filters.region);
    conditions.push(`region = ${param}`);
  }
  const q = filters.q?.trim();
  if (q) {
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const namePattern = next();
    values.push(`%${escaped}%`);
    const orParts = [`name ILIKE ${namePattern}`, `region ILIKE ${namePattern}`];
    // Klausa digit HP hanya ditambah bila q mengandung digit; pola '%%'
    // (q tanpa digit) cocok ke semua baris dan mengabaikan filter q.
    const digits = q.replace(/\D/g, '');
    if (digits.length > 0) {
      const digitsPattern = next();
      values.push(`%${digits}%`);
      orParts.push(`regexp_replace(phone, '\\D', '', 'g') LIKE ${digitsPattern}`);
    }
    conditions.push(`(${orParts.join(' OR ')})`);
  }
  return { text: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', values };
}

/** Klausa ORDER BY yang aman (allowlist, bukan interpolasi mentah). */
function storeOrderBy(sort: StoreSort): string {
  switch (sort) {
    case 'name':
      return 'ORDER BY name ASC, store_id ASC';
    case 'sales':
      return 'ORDER BY sales_total DESC, store_id ASC';
    case 'recent':
      return 'ORDER BY last_visit_on DESC NULLS LAST, store_id ASC';
  }
}

/** Penyimpanan toko di PostgreSQL memakai pool pg. */
export class PgStoreRepository implements StoreRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil toko di Postgres berdasarkan id. */
  async findStoreById(id: string): Promise<Store | null> {
    const { rows } = await this.pool.query<StoreRow>(`${SELECT_STORE} WHERE store_id = $1`, [id]);
    const row = rows[0];
    return row ? toStore(row) : null;
  }

  /** Mengambil toko di Postgres berdasarkan idempotency key. */
  async findStoreByClientRequestId(clientRequestId: string): Promise<Store | null> {
    const { rows } = await this.pool.query<StoreRow>(
      `${SELECT_STORE} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toStore(row) : null;
  }

  /** Menghitung toko yang cocok di Postgres. */
  async countStores(filters: StoreFilters, scopeUserId: string | null): Promise<number> {
    const where = storeFilterWhere(filters, scopeUserId, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM stores ${where.text}`,
      where.values as unknown[],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman toko yang cocok di Postgres. */
  async listStores(input: ListStoresInput): Promise<Store[]> {
    const where = storeFilterWhere(input, input.scopeUserId, 1);
    const values = [...where.values, input.limit, input.offset];
    const { rows } = await this.pool.query<StoreRow>(
      `${SELECT_STORE} ${where.text} ${storeOrderBy(input.sort)} LIMIT $${where.values.length + 1} OFFSET $${where.values.length + 2}`,
      values,
    );
    return rows.map(toStore);
  }

  /** Mengambil wilayah unik terurut di Postgres. */
  async listRegions(scopeUserId: string | null): Promise<string[]> {
    const where = scopeUserId ? 'WHERE owner_user_id = $1' : '';
    const values = scopeUserId ? [scopeUserId] : [];
    const { rows } = await this.pool.query<{ region: string }>(
      `SELECT DISTINCT region FROM stores ${where} ORDER BY region ASC`,
      values,
    );
    return rows.map((row) => row.region);
  }

  /** Mengambil kandidat duplikat di Postgres (nomor sama atau wilayah sama). */
  async findDuplicateCandidates(input: DuplicateCandidatesInput): Promise<Store[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (input.scopeUserId) {
      values.push(input.scopeUserId);
      conditions.push(`owner_user_id = $${values.length}`);
    }
    if (input.excludeId) {
      values.push(input.excludeId);
      conditions.push(`store_id <> $${values.length}`);
    }
    values.push(input.phoneDigits);
    const phoneParam = `$${values.length}`;
    values.push(input.region);
    const regionParam = `$${values.length}`;
    conditions.push(
      `((char_length(${phoneParam}) >= 8 AND regexp_replace(phone, '\\D', '', 'g') = ${phoneParam}) OR region = ${regionParam})`,
    );
    const { rows } = await this.pool.query<StoreRow>(
      `${SELECT_STORE} WHERE ${conditions.join(' AND ')} LIMIT 50`,
      values,
    );
    return rows.map(toStore);
  }

  /** Menyimpan toko baru ke Postgres. */
  async createStore(input: CreateStoreInput): Promise<Store> {
    try {
      const { rows } = await this.pool.query<StoreRow>(
        `INSERT INTO stores (store_id, owner_user_id, client_request_id, name, address,
           pic, phone, region, photo_url, latitude, longitude, accuracy)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING store_id, owner_user_id, client_request_id, name, address,
           pic, phone, region, photo_url, latitude, longitude, accuracy, status,
           visit_count, sales_total, last_visit_on, created_at, updated_at`,
        [
          randomUUID(),
          input.ownerUserId,
          input.clientRequestId,
          input.name,
          input.address,
          input.pic,
          input.phone,
          input.region,
          input.photoUrl,
          input.latitude,
          input.longitude,
          input.accuracy,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan toko');
      }
      return toStore(row);
    } catch (err) {
      // 23505 = client_request_id dipakai request lain yang balapan.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Toko sudah pernah dibuat');
      }
      throw err;
    }
  }

  /** Mengubah toko di Postgres; foto kosong berarti dipertahankan. */
  async updateStore(id: string, input: UpdateStoreInput): Promise<Store | null> {
    const { rows } = await this.pool.query<StoreRow>(
      `UPDATE stores SET name = $1, address = $2, pic = $3, phone = $4, region = $5,
         photo_url = COALESCE($6, photo_url), updated_at = now()
       WHERE store_id = $7
       RETURNING store_id, owner_user_id, client_request_id, name, address,
         pic, phone, region, photo_url, latitude, longitude, accuracy, status,
         visit_count, sales_total, last_visit_on, created_at, updated_at`,
      [input.name, input.address, input.pic, input.phone, input.region, input.photoUrl ?? null, id],
    );
    const row = rows[0];
    return row ? toStore(row) : null;
  }

  /**
   * Mencatat kunjungan di Postgres atomik per baris: counter +1 dan
   * tanggal terakhir termutakhir (kalender Jakarta); dipanggil
   * setelah visit tersimpan.
   */
  async recordStoreVisit(storeId: string, visitAt: Date): Promise<void> {
    await this.pool.query(
      `UPDATE stores SET visit_count = COALESCE(visit_count, 0) + 1,
         last_visit_on = GREATEST(
           last_visit_on, ($2::timestamptz AT TIME ZONE 'Asia/Jakarta')::date
         ), updated_at = now()
       WHERE store_id = $1`,
      [storeId, visitAt.toISOString()],
    );
  }

  /** Mengambil pengajuan edit di Postgres berdasarkan idempotency key. */
  async findStoreEditRequestByClientRequestId(clientRequestId: string): Promise<StoreEditRequest | null> {
    const { rows } = await this.pool.query<StoreEditRequestRow>(
      `${SELECT_STORE_EDIT_REQUEST} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toStoreEditRequest(row) : null;
  }

  /** Mengambil pengajuan edit pending di Postgres. */
  async findPendingStoreEditRequest(storeId: string): Promise<StoreEditRequest | null> {
    const { rows } = await this.pool.query<StoreEditRequestRow>(
      `${SELECT_STORE_EDIT_REQUEST} WHERE store_id = $1 AND status = 'pending' LIMIT 1`,
      [storeId],
    );
    const row = rows[0];
    return row ? toStoreEditRequest(row) : null;
  }

  /** Menyimpan pengajuan edit baru ke Postgres. */
  async createStoreEditRequest(input: CreateStoreEditRequestRecord): Promise<StoreEditRequest> {
    try {
      const { rows } = await this.pool.query<StoreEditRequestRow>(
        `INSERT INTO store_edit_requests (request_id, store_id, sales_id, client_request_id,
           name, address, pic, phone, region, photo_url, reason, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending')
         RETURNING request_id, store_id, sales_id, client_request_id, name,
           address, pic, phone, region, photo_url, reason, status, created_at`,
        [
          randomUUID(),
          input.storeId,
          input.salesId,
          input.clientRequestId,
          input.name,
          input.address,
          input.pic,
          input.phone,
          input.region,
          input.photoUrl,
          input.reason,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan pengajuan');
      }
      return toStoreEditRequest(row);
    } catch (err) {
      // 23505 = clientRequestId dipakai request lain yang balapan.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Pengajuan sudah pernah dikirim');
      }
      throw err;
    }
  }
}

/** Baris mentah tabel store_edit_requests dari driver pg. */
interface StoreEditRequestRow {
  request_id: string;
  store_id: string;
  sales_id: string;
  client_request_id: string;
  name: string;
  address: string;
  pic: string;
  phone: string;
  region: string;
  photo_url: string | null;
  reason: string;
  status: string;
  created_at: Date;
}

/** Memetakan baris database menjadi StoreEditRequest. */
function toStoreEditRequest(row: StoreEditRequestRow): StoreEditRequest {
  return {
    id: row.request_id,
    storeId: row.store_id,
    salesId: row.sales_id,
    clientRequestId: row.client_request_id,
    name: row.name,
    address: row.address,
    pic: row.pic,
    phone: row.phone,
    region: row.region,
    photoUrl: row.photo_url,
    reason: row.reason,
    status: row.status,
    requestedAt: row.created_at,
  };
}

/** Kolom standar tabel store_edit_requests. */
const SELECT_STORE_EDIT_REQUEST = `SELECT request_id, store_id, sales_id,
  client_request_id, name, address, pic, phone, region, photo_url, reason,
  status, created_at FROM store_edit_requests`;

/** Riwayat aktivitas toko di PostgreSQL: UNION kunjungan + penjualan. */
export class PgStoreActivityRepository implements StoreActivityRepository {
  constructor(private readonly pool: Pool) {}

  /** Menghitung kunjungan + penjualan satu toko di Postgres. */
  async countStoreActivities(storeId: string, filters: StoreActivityFilters = {}): Promise<number> {
    const visitWhere = activityBranchWhere('visit', filters, 2);
    const saleWhere = activityBranchWhere('sale', filters, 2 + visitWhere.values.length);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT (SELECT COUNT(*) FROM visits WHERE store_id = $1${visitWhere.text})
         + (SELECT COUNT(*) FROM sales WHERE store_id = $1${saleWhere.text}) AS count`,
      [storeId, ...visitWhere.values, ...saleWhere.values],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /**
   * Mengambil halaman aktivitas di Postgres: satu query UNION dengan
   * hitungan item per penjualan (index sale_items_sale membuat tiap
   * hitungan satu index lookup, bukan N+1 round-trip).
   */
  async listStoreActivities(
    storeId: string,
    limit: number,
    offset: number,
    filters: StoreActivityFilters = {},
  ): Promise<StoreActivity[]> {
    const visitWhere = activityBranchWhere('visit', filters, 2);
    const saleWhere = activityBranchWhere('sale', filters, 2 + visitWhere.values.length);
    const values = [storeId, ...visitWhere.values, ...saleWhere.values, limit, offset];
    const limitParam = values.length - 1;
    const offsetParam = values.length;
    const { rows } = await this.pool.query<{
      id: string;
      kind: 'visit' | 'sale';
      at: Date;
      note: string | null;
      product_count: string | null;
      amount: string | number | null;
      status: string;
    }>(
      `SELECT id, kind, at, note, product_count, amount, status FROM (
         (SELECT visit_id AS id, 'visit' AS kind, at, note,
             NULL::int AS product_count, NULL::numeric AS amount, status
           FROM visits WHERE store_id = $1${visitWhere.text})
         UNION ALL
         (SELECT s.sale_id AS id, 'sale' AS kind, s.at, s.note,
             (SELECT COUNT(*) FROM sale_items i WHERE i.sale_id = s.sale_id) AS product_count,
             s.total AS amount, s.status
           FROM sales s WHERE s.store_id = $1${saleWhere.text})
       ) AS activities
       ORDER BY at DESC, id ASC LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      at: row.at,
      note: row.note,
      productCount: row.product_count === null ? null : Number(row.product_count),
      amount: row.amount === null ? null : Number(row.amount),
      status: row.status,
    }));
  }

  /** Mengambil waktu penjualan terakhir satu toko di Postgres. */
  async findLastStoreSaleAt(storeId: string): Promise<Date | null> {
    const { rows } = await this.pool.query<{ at: Date | null }>(
      'SELECT MAX(at) AS at FROM sales WHERE store_id = $1',
      [storeId],
    );
    return rows[0]?.at ?? null;
  }
}

/** Riwayat aktivitas toko di memori untuk tests (di-seed langsung). */
export class InMemoryStoreActivityRepository implements StoreActivityRepository {
  private readonly activitiesByStoreId = new Map<string, StoreActivity[]>();

  /** Menanam aktivitas untuk kebutuhan tests. */
  seedStoreActivity(storeId: string, activity: StoreActivity): void {
    const list = this.activitiesByStoreId.get(storeId) ?? [];
    list.push(activity);
    this.activitiesByStoreId.set(storeId, list);
  }

  /** Menghitung aktivitas dari Map. */
  async countStoreActivities(storeId: string, filters: StoreActivityFilters = {}): Promise<number> {
    return (this.activitiesByStoreId.get(storeId) ?? []).filter((activity) =>
      matchesActivityFilters(activity, filters),
    ).length;
  }

  /** Mengambil halaman aktivitas dari Map sesuai filter, terbaru dulu. */
  async listStoreActivities(
    storeId: string,
    limit: number,
    offset: number,
    filters: StoreActivityFilters = {},
  ): Promise<StoreActivity[]> {
    const sorted = [...(this.activitiesByStoreId.get(storeId) ?? [])]
      .filter((activity) => matchesActivityFilters(activity, filters))
      .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
    return sorted.slice(offset, offset + limit);
  }

  /** Mengambil waktu penjualan terakhir dari Map. */
  async findLastStoreSaleAt(storeId: string): Promise<Date | null> {
    let latest: Date | null = null;
    for (const activity of this.activitiesByStoreId.get(storeId) ?? []) {
      if (activity.kind !== 'sale') continue;
      if (!latest || activity.at.getTime() > latest.getTime()) {
        latest = activity.at;
      }
    }
    return latest;
  }
}
