import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { ConflictError } from '../../shared/errors.js';

/** Follow-up apa adanya dari database. */
export interface FollowUp {
  id: string;
  storeId: string;
  salesId: string;
  clientRequestId: string;
  scheduledAt: Date;
  remindBeforeMinutes: number;
  note: string;
  /** Status tersimpan: scheduled|completed|cancelled. */
  status: string;
  visitId: string | null;
  notificationId: string | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Baris daftar follow-up: follow-up + nama toko. */
export interface FollowUpListRow extends FollowUp {
  storeName: string;
  storeRegion: string;
}

/** Filter daftar follow-up. */
export interface FollowUpFilters {
  q?: string;
  status?: string;
  storeId?: string;
}

/** Input daftar follow-up plus cakupan dan jendela halaman. */
export interface ListFollowUpsInput extends FollowUpFilters {
  /** Id sales pembatas; null berarti semua jadwal (staf). */
  scopeSalesId: string | null;
  limit: number;
  offset: number;
}

/** Data untuk membuat jadwal follow-up baru. */
export interface CreateFollowUpRecord {
  salesId: string;
  clientRequestId: string;
  storeId: string;
  scheduledAt: Date;
  remindBeforeMinutes: number;
  note: string;
  visitId: string | null;
  notificationId: string | null;
}

/** Data untuk mengubah jadwal (semua opsional). */
export interface UpdateFollowUpRecord {
  storeId?: string;
  scheduledAt?: Date;
  remindBeforeMinutes?: number;
  note?: string;
  notificationId?: string;
  status?: string;
  completedAt?: Date | null;
}

/** Kontrak penyimpanan follow-up. */
export interface FollowUpRepository {
  /** Mengambil jadwal berdasarkan id, null bila tidak ada. */
  findFollowUpById(id: string): Promise<FollowUp | null>;
  /** Mengambil jadwal berdasarkan idempotency key, null bila belum pernah. */
  findFollowUpByClientRequestId(clientRequestId: string): Promise<FollowUp | null>;
  /** Menghitung total jadwal yang cocok dengan filter dan cakupan. */
  countFollowUps(filters: FollowUpFilters, scopeSalesId: string | null, now: Date): Promise<number>;
  /** Mengambil halaman jadwal yang cocok dengan filter dan cakupan. */
  listFollowUps(input: ListFollowUpsInput, now: Date): Promise<FollowUpListRow[]>;
  /** Menyimpan jadwal baru. */
  createFollowUp(input: CreateFollowUpRecord): Promise<FollowUp>;
  /** Mengubah jadwal dan mengembalikannya, null bila tidak ada. */
  updateFollowUp(id: string, input: UpdateFollowUpRecord): Promise<FollowUp | null>;
}

/**
 * Menyelesaikan status tampil: completed/cancelled apa adanya, sisanya
 * overdue bila jadwal sudah lewat — cerminan resolveFollowUpStatus aplikasi.
 */
export function resolveFollowUpStatus(storedStatus: string, scheduledAt: Date, now: Date): string {
  if (storedStatus === 'completed' || storedStatus === 'cancelled') {
    return storedStatus;
  }
  return scheduledAt.getTime() < now.getTime() ? 'overdue' : 'scheduled';
}

/** Cakupan + filter untuk satu jadwal (dipakai implementasi memori). */
function matchesFollowUpFilters(
  row: FollowUpListRow,
  filters: FollowUpFilters,
  scopeSalesId: string | null,
  now: Date,
): boolean {
  if (scopeSalesId && row.salesId !== scopeSalesId) {
    return false;
  }
  if (filters.storeId && row.storeId !== filters.storeId) {
    return false;
  }
  if (filters.status && filters.status !== 'all') {
    const resolved = resolveFollowUpStatus(row.status, row.scheduledAt, now);
    if (resolved !== filters.status) {
      return false;
    }
  }
  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const hit =
      row.storeName.toLowerCase().includes(q) ||
      row.storeRegion.toLowerCase().includes(q) ||
      row.note.toLowerCase().includes(q);
    if (!hit) {
      return false;
    }
  }
  return true;
}

/** Penyimpanan follow-up di memori untuk tests. */
export class InMemoryFollowUpRepository implements FollowUpRepository {
  private readonly itemsById = new Map<string, FollowUp>();
  private readonly idsByClientRequestId = new Map<string, string>();
  /** Nama toko per id agar daftar tak perlu JOIN (diisi tests). */
  readonly storeNames = new Map<string, { name: string; region: string }>();

  /** Menanam jadwal untuk kebutuhan tests. */
  seedFollowUp(item: FollowUp): void {
    this.itemsById.set(item.id, item);
    this.idsByClientRequestId.set(item.clientRequestId, item.id);
  }

  /** Mengambil jadwal dari Map berdasarkan id. */
  async findFollowUpById(id: string): Promise<FollowUp | null> {
    return this.itemsById.get(id) ?? null;
  }

  /** Mengambil jadwal dari Map berdasarkan idempotency key. */
  async findFollowUpByClientRequestId(clientRequestId: string): Promise<FollowUp | null> {
    const id = this.idsByClientRequestId.get(clientRequestId);
    if (!id) return null;
    return this.itemsById.get(id) ?? null;
  }

  /** Menghitung jadwal yang cocok dari Map. */
  async countFollowUps(
    filters: FollowUpFilters,
    scopeSalesId: string | null,
    now: Date,
  ): Promise<number> {
    return this.toRows().filter((row) => matchesFollowUpFilters(row, filters, scopeSalesId, now))
      .length;
  }

  /** Mengambil halaman jadwal yang cocok dari Map, jadwal terdekat dulu. */
  async listFollowUps(input: ListFollowUpsInput, now: Date): Promise<FollowUpListRow[]> {
    const filtered = this.toRows()
      .filter((row) => matchesFollowUpFilters(row, input, input.scopeSalesId, now))
      .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime() || a.id.localeCompare(b.id));
    return filtered.slice(input.offset, input.offset + input.limit);
  }

  /** Menyimpan jadwal baru dengan id UUID acak. */
  async createFollowUp(input: CreateFollowUpRecord): Promise<FollowUp> {
    if (this.idsByClientRequestId.has(input.clientRequestId)) {
      throw new ConflictError('Jadwal sudah pernah dibuat');
    }
    const now = new Date();
    const item: FollowUp = {
      id: randomUUID(),
      storeId: input.storeId,
      salesId: input.salesId,
      clientRequestId: input.clientRequestId,
      scheduledAt: input.scheduledAt,
      remindBeforeMinutes: input.remindBeforeMinutes,
      note: input.note,
      status: 'scheduled',
      visitId: input.visitId,
      notificationId: input.notificationId,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.itemsById.set(item.id, item);
    this.idsByClientRequestId.set(item.clientRequestId, item.id);
    return item;
  }

  /** Mengubah jadwal di Map. */
  async updateFollowUp(id: string, input: UpdateFollowUpRecord): Promise<FollowUp | null> {
    const existing = this.itemsById.get(id);
    if (!existing) {
      return null;
    }
    const updated: FollowUp = {
      ...existing,
      storeId: input.storeId ?? existing.storeId,
      scheduledAt: input.scheduledAt ?? existing.scheduledAt,
      remindBeforeMinutes: input.remindBeforeMinutes ?? existing.remindBeforeMinutes,
      note: input.note ?? existing.note,
      notificationId:
        input.notificationId === undefined ? existing.notificationId : (input.notificationId ?? null),
      status: input.status ?? existing.status,
      completedAt: input.completedAt === undefined ? existing.completedAt : input.completedAt,
      updatedAt: new Date(),
    };
    this.itemsById.set(id, updated);
    return updated;
  }

  /** Menggabungkan jadwal dengan nama toko untuk daftar. */
  private toRows(): FollowUpListRow[] {
    return [...this.itemsById.values()].map((item) => {
      const store = this.storeNames.get(item.storeId);
      return {
        ...item,
        storeName: store?.name ?? 'Toko tidak diketahui',
        storeRegion: store?.region ?? '-',
      };
    });
  }
}

/** Baris mentah tabel follow_ups dari driver pg. */
interface FollowUpRow {
  follow_up_id: string;
  store_id: string;
  sales_id: string;
  client_request_id: string;
  scheduled_at: Date;
  remind_before_minutes: number;
  note: string;
  status: string;
  visit_id: string | null;
  notification_id: string | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/** Memetakan baris database menjadi FollowUp aplikasi. */
function toFollowUp(row: FollowUpRow): FollowUp {
  return {
    id: row.follow_up_id,
    storeId: row.store_id,
    salesId: row.sales_id,
    clientRequestId: row.client_request_id,
    scheduledAt: row.scheduled_at,
    remindBeforeMinutes: Number(row.remind_before_minutes),
    note: row.note ?? '',
    status: row.status,
    visitId: row.visit_id,
    notificationId: row.notification_id,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Kolom standar tabel follow_ups. */
const SELECT_FOLLOW_UP = `SELECT follow_up_id, store_id, sales_id, client_request_id,
  scheduled_at, remind_before_minutes, note, status, visit_id, notification_id,
  completed_at, created_at, updated_at FROM follow_ups`;

/** Ekspresi status tampil: overdue dihitung dari jadwal yang lewat. */
const RESOLVED_STATUS = `CASE
  WHEN f.status IN ('completed', 'cancelled') THEN f.status
  WHEN f.scheduled_at < now() THEN 'overdue'
  ELSE 'scheduled' END`;

/** Klausa WHERE daftar follow-up; urutan parameter mengikuti argumen. */
function followUpFilterWhere(
  filters: FollowUpFilters,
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
    conditions.push(`f.sales_id = ${param}`);
  }
  if (filters.storeId) {
    const param = next();
    values.push(filters.storeId);
    conditions.push(`f.store_id = ${param}`);
  }
  if (filters.status && filters.status !== 'all') {
    const param = next();
    values.push(filters.status);
    conditions.push(`(${RESOLVED_STATUS}) = ${param}`);
  }
  const q = filters.q?.trim();
  if (q) {
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const pattern = next();
    values.push(`%${escaped}%`);
    conditions.push(`(s.name ILIKE ${pattern} OR s.region ILIKE ${pattern} OR f.note ILIKE ${pattern})`);
  }
  return { text: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', values };
}

/** Penyimpanan follow-up di PostgreSQL memakai pool pg. */
export class PgFollowUpRepository implements FollowUpRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil jadwal di Postgres berdasarkan id. */
  async findFollowUpById(id: string): Promise<FollowUp | null> {
    const { rows } = await this.pool.query<FollowUpRow>(
      `${SELECT_FOLLOW_UP} WHERE follow_up_id = $1`,
      [id],
    );
    const row = rows[0];
    return row ? toFollowUp(row) : null;
  }

  /** Mengambil jadwal di Postgres berdasarkan idempotency key. */
  async findFollowUpByClientRequestId(clientRequestId: string): Promise<FollowUp | null> {
    const { rows } = await this.pool.query<FollowUpRow>(
      `${SELECT_FOLLOW_UP} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toFollowUp(row) : null;
  }

  /** Menghitung jadwal yang cocok di Postgres. */
  async countFollowUps(
    filters: FollowUpFilters,
    scopeSalesId: string | null,
    _now: Date,
  ): Promise<number> {
    const where = followUpFilterWhere(filters, scopeSalesId, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM follow_ups f LEFT JOIN stores s ON s.store_id = f.store_id ${where.text}`,
      where.values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman jadwal di Postgres, jadwal terdekat dulu. */
  async listFollowUps(input: ListFollowUpsInput, _now: Date): Promise<FollowUpListRow[]> {
    const where = followUpFilterWhere(input, input.scopeSalesId, 1);
    const values = [...where.values, input.limit, input.offset];
    const limitParam = where.values.length + 1;
    const offsetParam = where.values.length + 2;
    const { rows } = await this.pool.query<
      FollowUpRow & { store_name: string | null; store_region: string | null }
    >(
      `SELECT f.follow_up_id, f.store_id, f.sales_id, f.client_request_id, f.scheduled_at,
         f.remind_before_minutes, f.note, f.status, f.visit_id, f.notification_id,
         f.completed_at, f.created_at, f.updated_at,
         s.name AS store_name, s.region AS store_region
       FROM follow_ups f LEFT JOIN stores s ON s.store_id = f.store_id
       ${where.text} ORDER BY f.scheduled_at ASC, f.follow_up_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map((row) => ({
      ...toFollowUp(row),
      storeName: row.store_name ?? 'Toko tidak diketahui',
      storeRegion: row.store_region ?? '-',
    }));
  }

  /** Menyimpan jadwal baru ke Postgres. */
  async createFollowUp(input: CreateFollowUpRecord): Promise<FollowUp> {
    try {
      const { rows } = await this.pool.query<FollowUpRow>(
        `INSERT INTO follow_ups (follow_up_id, store_id, sales_id, client_request_id,
           scheduled_at, remind_before_minutes, note, status, visit_id, notification_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'scheduled', $8, $9)
         RETURNING follow_up_id, store_id, sales_id, client_request_id,
           scheduled_at, remind_before_minutes, note, status, visit_id,
           notification_id, completed_at, created_at, updated_at`,
        [
          randomUUID(),
          input.storeId,
          input.salesId,
          input.clientRequestId,
          input.scheduledAt,
          input.remindBeforeMinutes,
          input.note,
          input.visitId,
          input.notificationId,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan jadwal');
      }
      return toFollowUp(row);
    } catch (err) {
      // 23505 = clientRequestId dipakai request lain yang balapan.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Jadwal sudah pernah dibuat');
      }
      throw err;
    }
  }

  /** Mengubah jadwal di Postgres; field tak dikirim dipertahankan. */
  async updateFollowUp(id: string, input: UpdateFollowUpRecord): Promise<FollowUp | null> {
    const sets: string[] = [];
    const values: unknown[] = [];
    const set = (column: string, value: unknown): void => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };
    if (input.storeId !== undefined) set('store_id', input.storeId);
    if (input.scheduledAt !== undefined) set('scheduled_at', input.scheduledAt);
    if (input.remindBeforeMinutes !== undefined) set('remind_before_minutes', input.remindBeforeMinutes);
    if (input.note !== undefined) set('note', input.note);
    if (input.notificationId !== undefined) set('notification_id', input.notificationId);
    if (input.status !== undefined) set('status', input.status);
    if (input.completedAt !== undefined) set('completed_at', input.completedAt);
    if (sets.length === 0) {
      return this.findFollowUpById(id);
    }
    values.push(id);
    const { rows } = await this.pool.query<FollowUpRow>(
      `UPDATE follow_ups SET ${sets.join(', ')}, updated_at = now()
       WHERE follow_up_id = $${values.length}
       RETURNING follow_up_id, store_id, sales_id, client_request_id,
         scheduled_at, remind_before_minutes, note, status, visit_id,
         notification_id, completed_at, created_at, updated_at`,
      values,
    );
    const row = rows[0];
    return row ? toFollowUp(row) : null;
  }
}
