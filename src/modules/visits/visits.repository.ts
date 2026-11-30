import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { ConflictError } from '../../shared/errors.js';

/** Kunjungan apa adanya dari database. */
export interface Visit {
  id: string;
  storeId: string;
  salesId: string;
  clientRequestId: string;
  at: Date;
  result: string;
  note: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  status: string;
  revisionOf: string | null;
  revisionReason: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Baris daftar kunjungan: kunjungan + nama toko + hitungan foto. */
export interface VisitListRow extends Visit {
  storeName: string;
  region: string;
  photoCount: number;
}

/** Satu entri riwayat versi (versi lama dalam rantai revisi). */
export interface VisitVersionEntry {
  version: number;
  at: Date;
  status: string;
  reason?: string;
}

/** Filter daftar kunjungan. */
export interface VisitFilters {
  status?: string;
  /** Batas bawah waktu (periode 7d/30d); null berarti semua. */
  since?: Date | null;
  storeId?: string;
}

/** Input daftar kunjungan plus cakupan dan jendela halaman. */
export interface ListVisitsInput extends VisitFilters {
  /** Id sales pembatas; null berarti semua kunjungan (staf). */
  scopeSalesId: string | null;
  limit: number;
  offset: number;
}

/** Data untuk menyimpan kunjungan baru beserta fotonya. */
export interface CreateVisitRecord {
  salesId: string;
  clientRequestId: string;
  storeId: string;
  at: Date;
  result: string;
  note: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  status: string;
  revisionOf: string | null;
  version: number;
  photos: string[];
}

/** Kontrak penyimpanan kunjungan. */
export interface VisitRepository {
  /** Mengambil kunjungan berdasarkan id, null bila tidak ada. */
  findVisitById(id: string): Promise<Visit | null>;
  /** Mengambil kunjungan berdasarkan idempotency key, null bila belum pernah. */
  findVisitByClientRequestId(clientRequestId: string): Promise<Visit | null>;
  /** Menghitung total kunjungan yang cocok dengan filter dan cakupan. */
  countVisits(filters: VisitFilters, scopeSalesId: string | null): Promise<number>;
  /** Mengambil halaman kunjungan yang cocok dengan filter dan cakupan. */
  listVisits(input: ListVisitsInput): Promise<VisitListRow[]>;
  /** Mengambil URL foto satu kunjungan terurut. */
  listVisitPhotos(visitId: string): Promise<string[]>;
  /** Mengambil versi lama dalam rantai revisi, terurut menaik. */
  listVisitAncestors(visitId: string): Promise<VisitVersionEntry[]>;
  /** Menyimpan kunjungan baru beserta fotonya secara atomik. */
  createVisitFull(input: CreateVisitRecord): Promise<Visit>;
}

/** Cakupan + filter untuk satu kunjungan (dipakai implementasi memori). */
function matchesVisitFilters(
  visit: Visit,
  filters: VisitFilters,
  scopeSalesId: string | null,
): boolean {
  if (scopeSalesId && visit.salesId !== scopeSalesId) {
    return false;
  }
  if (filters.status && filters.status !== 'all' && visit.status !== filters.status) {
    return false;
  }
  if (filters.storeId && visit.storeId !== filters.storeId) {
    return false;
  }
  if (filters.since && visit.at.getTime() < filters.since.getTime()) {
    return false;
  }
  return true;
}

/** Penyimpanan kunjungan di memori untuk tests. */
export class InMemoryVisitRepository implements VisitRepository {
  private readonly visitsById = new Map<string, Visit>();
  private readonly photosByVisitId = new Map<string, string[]>();
  private readonly idsByClientRequestId = new Map<string, string>();
  /** Nama toko per id agar daftar tak perlu JOIN (diisi tests). */
  readonly storeNames = new Map<string, { name: string; region: string }>();

  /** Menanam kunjungan untuk kebutuhan tests. */
  seedVisit(visit: Visit, photos: string[] = []): void {
    this.visitsById.set(visit.id, visit);
    this.photosByVisitId.set(visit.id, photos);
    this.idsByClientRequestId.set(visit.clientRequestId, visit.id);
  }

  /** Mengambil kunjungan dari Map berdasarkan id. */
  async findVisitById(id: string): Promise<Visit | null> {
    return this.visitsById.get(id) ?? null;
  }

  /** Mengambil kunjungan dari Map berdasarkan idempotency key. */
  async findVisitByClientRequestId(clientRequestId: string): Promise<Visit | null> {
    const id = this.idsByClientRequestId.get(clientRequestId);
    if (!id) return null;
    return this.visitsById.get(id) ?? null;
  }

  /** Menghitung kunjungan yang cocok dari Map. */
  async countVisits(filters: VisitFilters, scopeSalesId: string | null): Promise<number> {
    return [...this.visitsById.values()].filter((visit) =>
      matchesVisitFilters(visit, filters, scopeSalesId),
    ).length;
  }

  /** Mengambil halaman kunjungan yang cocok dari Map. */
  async listVisits(input: ListVisitsInput): Promise<VisitListRow[]> {
    const filtered = [...this.visitsById.values()]
      .filter((visit) => matchesVisitFilters(visit, input, input.scopeSalesId))
      .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
    return filtered.slice(input.offset, input.offset + input.limit).map((visit) => {
      const store = this.storeNames.get(visit.storeId);
      return {
        ...visit,
        storeName: store?.name ?? 'Toko tidak diketahui',
        region: store?.region ?? '-',
        photoCount: this.photosByVisitId.get(visit.id)?.length ?? 0,
      };
    });
  }

  /** Mengambil URL foto dari Map. */
  async listVisitPhotos(visitId: string): Promise<string[]> {
    return this.photosByVisitId.get(visitId) ?? [];
  }

  /** Menelusuri rantai revision_of ke atas dari Map. */
  async listVisitAncestors(visitId: string): Promise<VisitVersionEntry[]> {
    const ancestors: VisitVersionEntry[] = [];
    const seen = new Set<string>([visitId]);
    let current = this.visitsById.get(visitId);
    while (current?.revisionOf && !seen.has(current.revisionOf)) {
      seen.add(current.revisionOf);
      const parent = this.visitsById.get(current.revisionOf);
      if (!parent) break;
      ancestors.push({
        version: parent.version,
        at: parent.at,
        status: parent.status,
        ...(parent.revisionReason ? { reason: parent.revisionReason } : {}),
      });
      current = parent;
    }
    return ancestors.sort((a, b) => a.version - b.version);
  }

  /** Menyimpan kunjungan baru dengan id UUID acak. */
  async createVisitFull(input: CreateVisitRecord): Promise<Visit> {
    if (this.idsByClientRequestId.has(input.clientRequestId)) {
      throw new ConflictError('Kunjungan sudah pernah dikirim');
    }
    const now = new Date();
    const visit: Visit = {
      id: randomUUID(),
      storeId: input.storeId,
      salesId: input.salesId,
      clientRequestId: input.clientRequestId,
      at: input.at,
      result: input.result,
      note: input.note,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracy: input.accuracy,
      status: input.status,
      revisionOf: input.revisionOf,
      revisionReason: null,
      version: input.version,
      createdAt: now,
      updatedAt: now,
    };
    this.visitsById.set(visit.id, visit);
    this.photosByVisitId.set(visit.id, [...input.photos]);
    this.idsByClientRequestId.set(visit.clientRequestId, visit.id);
    return visit;
  }
}

/** Baris mentah tabel visits dari driver pg. */
interface VisitRow {
  visit_id: string;
  store_id: string;
  sales_id: string;
  client_request_id: string;
  at: Date;
  result: string;
  note: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  status: string;
  revision_of: string | null;
  revision_reason: string | null;
  version: number;
  created_at: Date;
  updated_at: Date;
}

/** Memetakan baris database menjadi Visit aplikasi. */
function toVisit(row: VisitRow): Visit {
  return {
    id: row.visit_id,
    storeId: row.store_id,
    salesId: row.sales_id,
    clientRequestId: row.client_request_id,
    at: row.at,
    result: row.result,
    note: row.note ?? '',
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    accuracy: row.accuracy === null ? null : Number(row.accuracy),
    status: row.status,
    revisionOf: row.revision_of,
    revisionReason: row.revision_reason,
    version: Number(row.version),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Kolom standar tabel visits. */
const SELECT_VISIT = `SELECT visit_id, store_id, sales_id, client_request_id, at,
  result, note, latitude, longitude, accuracy, status, revision_of,
  revision_reason, version, created_at, updated_at FROM visits`;

/** Klausa WHERE daftar kunjungan; urutan parameter mengikuti argumen. */
function visitFilterWhere(
  filters: VisitFilters,
  scopeSalesId: string | null,
  startAt: number,
): { text: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];
  // Nomor placeholder diambil SEBELUM push agar $1 merujuk values[0].
  const next = (): string => `$${startAt + values.length}`;
  if (scopeSalesId) {
    const param = next();
    values.push(scopeSalesId);
    conditions.push(`sales_id = ${param}`);
  }
  if (filters.status && filters.status !== 'all') {
    const param = next();
    values.push(filters.status);
    conditions.push(`status = ${param}`);
  }
  if (filters.storeId) {
    const param = next();
    values.push(filters.storeId);
    conditions.push(`store_id = ${param}`);
  }
  if (filters.since) {
    const param = next();
    values.push(filters.since);
    conditions.push(`at >= ${param}`);
  }
  return { text: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', values };
}

/** Penyimpanan kunjungan di PostgreSQL memakai pool pg. */
export class PgVisitRepository implements VisitRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil kunjungan di Postgres berdasarkan id. */
  async findVisitById(id: string): Promise<Visit | null> {
    const { rows } = await this.pool.query<VisitRow>(`${SELECT_VISIT} WHERE visit_id = $1`, [id]);
    const row = rows[0];
    return row ? toVisit(row) : null;
  }

  /** Mengambil kunjungan di Postgres berdasarkan idempotency key. */
  async findVisitByClientRequestId(clientRequestId: string): Promise<Visit | null> {
    const { rows } = await this.pool.query<VisitRow>(
      `${SELECT_VISIT} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toVisit(row) : null;
  }

  /** Menghitung kunjungan yang cocok di Postgres. */
  async countVisits(filters: VisitFilters, scopeSalesId: string | null): Promise<number> {
    const where = visitFilterWhere(filters, scopeSalesId, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM visits ${where.text}`,
      where.values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /**
   * Mengambil halaman kunjungan di Postgres: satu query JOIN toko
   * plus subquery hitungan foto per baris (index visit_photos_visit
   * membuat tiap hitungan satu index lookup, bukan N+1 round-trip).
   */
  async listVisits(input: ListVisitsInput): Promise<VisitListRow[]> {
    const where = visitFilterWhere(input, input.scopeSalesId, 1);
    const values = [...where.values, input.limit, input.offset];
    const limitParam = where.values.length + 1;
    const offsetParam = where.values.length + 2;
    const { rows } = await this.pool.query<VisitRow & {
      store_name: string | null;
      region: string | null;
      photo_count: string;
    }>(
      `SELECT v.visit_id, v.store_id, v.sales_id, v.client_request_id, v.at,
         v.result, v.note, v.latitude, v.longitude, v.accuracy, v.status,
         v.revision_of, v.revision_reason, v.version, v.created_at, v.updated_at,
         s.name AS store_name, s.region AS region,
         (SELECT COUNT(*) FROM visit_photos p WHERE p.visit_id = v.visit_id) AS photo_count
       FROM visits v LEFT JOIN stores s ON s.store_id = v.store_id
       ${where.text} ORDER BY v.at DESC, v.visit_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map((row) => ({
      ...toVisit(row),
      storeName: row.store_name ?? 'Toko tidak diketahui',
      region: row.region ?? '-',
      photoCount: Number(row.photo_count),
    }));
  }

  /** Mengambil URL foto di Postgres terurut. */
  async listVisitPhotos(visitId: string): Promise<string[]> {
    const { rows } = await this.pool.query<{ photo_url: string }>(
      'SELECT photo_url FROM visit_photos WHERE visit_id = $1 ORDER BY sort_order ASC',
      [visitId],
    );
    return rows.map((row) => row.photo_url);
  }

  /** Menelusuri rantai revision_of ke atas dengan CTE rekursif. */
  async listVisitAncestors(visitId: string): Promise<VisitVersionEntry[]> {
    const { rows } = await this.pool.query<{
      version: number;
      at: Date;
      status: string;
      reason: string | null;
    }>(
      `WITH RECURSIVE chain AS (
         SELECT visit_id, revision_of, version, at, status, revision_reason
         FROM visits WHERE visit_id = $1
         UNION ALL
         SELECT v.visit_id, v.revision_of, v.version, v.at, v.status, v.revision_reason
         FROM visits v JOIN chain c ON v.visit_id = c.revision_of
       )
       SELECT version, at, status, revision_reason AS reason FROM chain
       WHERE visit_id <> $1 ORDER BY version ASC`,
      [visitId],
    );
    return rows.map((row) => ({
      version: Number(row.version),
      at: row.at,
      status: row.status,
      ...(row.reason ? { reason: row.reason } : {}),
    }));
  }

  /**
   * Menyimpan kunjungan + foto dalam satu transaksi: gagal di tengah
   * berarti tidak ada baris yang tersisa (tanpa kunjungan yatim foto).
   */
  async createVisitFull(input: CreateVisitRecord): Promise<Visit> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<VisitRow>(
        `INSERT INTO visits (visit_id, store_id, sales_id, client_request_id, at,
           result, note, latitude, longitude, accuracy, status, revision_of, version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING visit_id, store_id, sales_id, client_request_id, at,
           result, note, latitude, longitude, accuracy, status, revision_of,
           revision_reason, version, created_at, updated_at`,
        [
          randomUUID(),
          input.storeId,
          input.salesId,
          input.clientRequestId,
          input.at,
          input.result,
          input.note,
          input.latitude,
          input.longitude,
          input.accuracy,
          input.status,
          input.revisionOf,
          input.version,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan kunjungan');
      }
      for (const [index, photoUrl] of input.photos.entries()) {
        await client.query(
          `INSERT INTO visit_photos (visit_photo_id, visit_id, photo_url, sort_order)
           VALUES ($1, $2, $3, $4)`,
          [randomUUID(), row.visit_id, photoUrl, index + 1],
        );
      }
      await client.query('COMMIT');
      return toVisit(row);
    } catch (err) {
      await client.query('ROLLBACK');
      // 23505 = clientRequestId dipakai request lain yang balapan.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Kunjungan sudah pernah dikirim');
      }
      throw err;
    } finally {
      client.release();
    }
  }
}
