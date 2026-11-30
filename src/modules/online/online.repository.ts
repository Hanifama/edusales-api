import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { ConflictError } from '../../shared/errors.js';

/** Aktivitas digital apa adanya dari database. */
export interface OnlineActivity {
  id: string;
  salesId: string;
  clientRequestId: string;
  type: string;
  title: string;
  platform: string;
  productId: string;
  productName: string;
  productSku: string;
  at: Date;
  description: string;
  extra: Record<string, string>;
  schemaVersion: number;
  status: string;
  revisionOf: string | null;
  reason: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Satu berkas bukti aktivitas. */
export interface OnlineEvidence {
  id: string;
  fileUrl: string;
  kind: string;
  name: string | null;
  sizeBytes: number | null;
  sortOrder: number;
}

/** Satu peristiwa timeline review aktivitas. */
export interface OnlineEvent {
  status: string;
  at: Date;
  actorName: string;
  note: string | null;
}

/** Filter daftar aktivitas. */
export interface OnlineFilters {
  q?: string;
  type?: string;
  status?: string;
  /** Batas bawah waktu (periode 7d/30d); null berarti semua. */
  since?: Date | null;
}

/** Input daftar aktivitas plus cakupan dan jendela halaman. */
export interface ListOnlineInput extends OnlineFilters {
  /** Id sales pembatas; null berarti semua aktivitas (staf). */
  scopeSalesId: string | null;
  limit: number;
  offset: number;
}

/** Data untuk menyimpan aktivitas baru beserta anak-anaknya. */
export interface CreateOnlineRecord {
  salesId: string;
  clientRequestId: string;
  type: string;
  title: string;
  platform: string;
  productId: string;
  productName: string;
  productSku: string;
  at: Date;
  description: string;
  extra: Record<string, string>;
  schemaVersion: number;
  status: string;
  revisionOf: string | null;
  version: number;
  actorName: string;
  evidence: { url: string; kind: string; name: string | null; sizeBytes: number | null }[];
}

/** Kontrak penyimpanan aktivitas digital. */
export interface OnlineRepository {
  /** Mengambil aktivitas berdasarkan id, null bila tidak ada. */
  findActivityById(id: string): Promise<OnlineActivity | null>;
  /** Mengambil aktivitas berdasarkan idempotency key, null bila belum pernah. */
  findActivityByClientRequestId(clientRequestId: string): Promise<OnlineActivity | null>;
  /** Menghitung total aktivitas yang cocok dengan filter dan cakupan. */
  countActivities(filters: OnlineFilters, scopeSalesId: string | null): Promise<number>;
  /** Mengambil halaman aktivitas yang cocok dengan filter dan cakupan. */
  listActivities(input: ListOnlineInput): Promise<OnlineActivity[]>;
  /** Mengambil bukti satu aktivitas terurut. */
  listEvidence(activityId: string): Promise<OnlineEvidence[]>;
  /** Mengambil timeline satu aktivitas terurut menaik. */
  listEvents(activityId: string): Promise<OnlineEvent[]>;
  /** Menyimpan aktivitas baru beserta anak-anaknya secara atomik. */
  createActivityFull(input: CreateOnlineRecord): Promise<OnlineActivity>;
}

/** Cakupan + filter untuk satu aktivitas (dipakai implementasi memori). */
function matchesOnlineFilters(
  activity: OnlineActivity,
  typeLabels: Record<string, string>,
  filters: OnlineFilters,
  scopeSalesId: string | null,
): boolean {
  if (scopeSalesId && activity.salesId !== scopeSalesId) {
    return false;
  }
  if (filters.type && filters.type !== 'all' && activity.type !== filters.type) {
    return false;
  }
  if (filters.status && filters.status !== 'all' && activity.status !== filters.status) {
    return false;
  }
  if (filters.since && activity.at.getTime() < filters.since.getTime()) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const haystack = [activity.title, activity.platform, typeLabels[activity.type] ?? '']
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) {
      return false;
    }
  }
  return true;
}

/** Penyimpanan aktivitas di memori untuk tests. */
export class InMemoryOnlineRepository implements OnlineRepository {
  private readonly activitiesById = new Map<string, OnlineActivity>();
  private readonly evidenceByActivityId = new Map<string, OnlineEvidence[]>();
  private readonly eventsByActivityId = new Map<string, OnlineEvent[]>();
  private readonly idsByClientRequestId = new Map<string, string>();

  /** Menanam aktivitas untuk kebutuhan tests. */
  seedActivity(
    activity: OnlineActivity,
    children: { evidence?: OnlineEvidence[]; events?: OnlineEvent[] } = {},
  ): void {
    this.activitiesById.set(activity.id, activity);
    this.evidenceByActivityId.set(activity.id, children.evidence ?? []);
    this.eventsByActivityId.set(activity.id, children.events ?? []);
    this.idsByClientRequestId.set(activity.clientRequestId, activity.id);
  }

  /** Mengambil aktivitas dari Map berdasarkan id. */
  async findActivityById(id: string): Promise<OnlineActivity | null> {
    return this.activitiesById.get(id) ?? null;
  }

  /** Mengambil aktivitas dari Map berdasarkan idempotency key. */
  async findActivityByClientRequestId(clientRequestId: string): Promise<OnlineActivity | null> {
    const id = this.idsByClientRequestId.get(clientRequestId);
    if (!id) return null;
    return this.activitiesById.get(id) ?? null;
  }

  /** Menghitung aktivitas yang cocok dari Map. */
  async countActivities(filters: OnlineFilters, scopeSalesId: string | null): Promise<number> {
    return [...this.activitiesById.values()].filter((activity) =>
      matchesOnlineFilters(activity, {}, filters, scopeSalesId),
    ).length;
  }

  /** Mengambil halaman aktivitas yang cocok dari Map. */
  async listActivities(input: ListOnlineInput): Promise<OnlineActivity[]> {
    const filtered = [...this.activitiesById.values()]
      .filter((activity) => matchesOnlineFilters(activity, {}, input, input.scopeSalesId))
      .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
    return filtered.slice(input.offset, input.offset + input.limit);
  }

  /** Mengambil bukti dari Map. */
  async listEvidence(activityId: string): Promise<OnlineEvidence[]> {
    return [...(this.evidenceByActivityId.get(activityId) ?? [])].sort(
      (a, b) => a.sortOrder - b.sortOrder,
    );
  }

  /** Mengambil timeline dari Map terurut menaik. */
  async listEvents(activityId: string): Promise<OnlineEvent[]> {
    return [...(this.eventsByActivityId.get(activityId) ?? [])].sort(
      (a, b) => a.at.getTime() - b.at.getTime(),
    );
  }

  /** Menyimpan aktivitas baru dengan id UUID acak. */
  async createActivityFull(input: CreateOnlineRecord): Promise<OnlineActivity> {
    if (this.idsByClientRequestId.has(input.clientRequestId)) {
      throw new ConflictError('Aktivitas sudah pernah diajukan');
    }
    const now = new Date();
    const activity: OnlineActivity = {
      id: randomUUID(),
      salesId: input.salesId,
      clientRequestId: input.clientRequestId,
      type: input.type,
      title: input.title,
      platform: input.platform,
      productId: input.productId,
      productName: input.productName,
      productSku: input.productSku,
      at: input.at,
      description: input.description,
      extra: { ...input.extra },
      schemaVersion: input.schemaVersion,
      status: input.status,
      revisionOf: input.revisionOf,
      reason: null,
      version: input.version,
      createdAt: now,
      updatedAt: now,
    };
    this.activitiesById.set(activity.id, activity);
    this.evidenceByActivityId.set(
      activity.id,
      input.evidence.map((item, index) => ({
        id: randomUUID(),
        fileUrl: item.url,
        kind: item.kind,
        name: item.name,
        sizeBytes: item.sizeBytes,
        sortOrder: index + 1,
      })),
    );
    this.eventsByActivityId.set(activity.id, [
      { status: input.status, at: now, actorName: input.actorName, note: null },
    ]);
    this.idsByClientRequestId.set(activity.clientRequestId, activity.id);
    return activity;
  }
}

/** Baris mentah tabel online_activities dari driver pg. */
interface OnlineActivityRow {
  activity_id: string;
  sales_id: string;
  client_request_id: string;
  type: string;
  title: string;
  platform: string;
  product_id: string;
  product_name: string;
  product_sku: string;
  at: Date;
  description: string;
  extra: Record<string, string>;
  schema_version: number;
  status: string;
  revision_of: string | null;
  reason: string | null;
  version: number;
  created_at: Date;
  updated_at: Date;
}

/** Memetakan baris database menjadi OnlineActivity. */
function toActivity(row: OnlineActivityRow): OnlineActivity {
  return {
    id: row.activity_id,
    salesId: row.sales_id,
    clientRequestId: row.client_request_id,
    type: row.type,
    title: row.title,
    platform: row.platform,
    productId: row.product_id,
    productName: row.product_name,
    productSku: row.product_sku,
    at: row.at,
    description: row.description,
    extra: row.extra ?? {},
    schemaVersion: Number(row.schema_version),
    status: row.status,
    revisionOf: row.revision_of,
    reason: row.reason,
    version: Number(row.version),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Kolom standar tabel online_activities. */
const SELECT_ACTIVITY = `SELECT activity_id, sales_id, client_request_id, type, title,
  platform, product_id, product_name, product_sku, at, description, extra,
  schema_version, status, revision_of, reason, version, created_at, updated_at
  FROM online_activities`;

/** Label jenis untuk pencarian (cerminan ONLINE_TYPE_LABELS). */
const TYPE_LABEL_SQL = `CASE type
  WHEN 'posting' THEN 'Posting' WHEN 'live' THEN 'Live' WHEN 'ads' THEN 'Ads'
  WHEN 'chat' THEN 'Chat' WHEN 'marketplace' THEN 'Marketplace' ELSE '' END`;

/** Klausa WHERE daftar aktivitas; urutan parameter mengikuti argumen. */
function activityFilterWhere(
  filters: OnlineFilters,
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
  if (filters.type && filters.type !== 'all') {
    const param = next();
    values.push(filters.type);
    conditions.push(`type = ${param}`);
  }
  if (filters.status && filters.status !== 'all') {
    const param = next();
    values.push(filters.status);
    conditions.push(`status = ${param}`);
  }
  if (filters.since) {
    const param = next();
    values.push(filters.since);
    conditions.push(`at >= ${param}`);
  }
  const q = filters.q?.trim();
  if (q) {
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const pattern = next();
    values.push(`%${escaped}%`);
    conditions.push(
      `(title ILIKE ${pattern} OR platform ILIKE ${pattern} OR ${TYPE_LABEL_SQL} ILIKE ${pattern})`,
    );
  }
  return { text: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', values };
}

/** Penyimpanan aktivitas di PostgreSQL memakai pool pg. */
export class PgOnlineRepository implements OnlineRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil aktivitas di Postgres berdasarkan id. */
  async findActivityById(id: string): Promise<OnlineActivity | null> {
    const { rows } = await this.pool.query<OnlineActivityRow>(
      `${SELECT_ACTIVITY} WHERE activity_id = $1`,
      [id],
    );
    const row = rows[0];
    return row ? toActivity(row) : null;
  }

  /** Mengambil aktivitas di Postgres berdasarkan idempotency key. */
  async findActivityByClientRequestId(clientRequestId: string): Promise<OnlineActivity | null> {
    const { rows } = await this.pool.query<OnlineActivityRow>(
      `${SELECT_ACTIVITY} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toActivity(row) : null;
  }

  /** Menghitung aktivitas yang cocok di Postgres. */
  async countActivities(filters: OnlineFilters, scopeSalesId: string | null): Promise<number> {
    const where = activityFilterWhere(filters, scopeSalesId, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM online_activities ${where.text}`,
      where.values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman aktivitas yang cocok di Postgres. */
  async listActivities(input: ListOnlineInput): Promise<OnlineActivity[]> {
    const where = activityFilterWhere(input, input.scopeSalesId, 1);
    const values = [...where.values, input.limit, input.offset];
    const limitParam = where.values.length + 1;
    const offsetParam = where.values.length + 2;
    const { rows } = await this.pool.query<OnlineActivityRow>(
      `${SELECT_ACTIVITY} ${where.text} ORDER BY at DESC, activity_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map(toActivity);
  }

  /** Mengambil bukti di Postgres terurut. */
  async listEvidence(activityId: string): Promise<OnlineEvidence[]> {
    const { rows } = await this.pool.query<{
      evidence_id: string;
      file_url: string;
      kind: string;
      name: string | null;
      size_bytes: string | number | null;
      sort_order: number;
    }>(
      `SELECT evidence_id, file_url, kind, name, size_bytes, sort_order
       FROM online_evidence WHERE activity_id = $1 ORDER BY sort_order ASC`,
      [activityId],
    );
    return rows.map((row) => ({
      id: row.evidence_id,
      fileUrl: row.file_url,
      kind: row.kind,
      name: row.name,
      sizeBytes: row.size_bytes === null ? null : Number(row.size_bytes),
      sortOrder: Number(row.sort_order),
    }));
  }

  /** Mengambil timeline di Postgres terurut menaik. */
  async listEvents(activityId: string): Promise<OnlineEvent[]> {
    const { rows } = await this.pool.query<{
      status: string;
      at: Date;
      actor_name: string;
      note: string | null;
    }>(
      `SELECT status, at, actor_name, note FROM online_review_events
       WHERE activity_id = $1 ORDER BY at ASC`,
      [activityId],
    );
    return rows.map((row) => ({
      status: row.status,
      at: row.at,
      actorName: row.actor_name,
      note: row.note,
    }));
  }

  /** Menyimpan aktivitas + bukti + event submitted dalam satu transaksi. */
  async createActivityFull(input: CreateOnlineRecord): Promise<OnlineActivity> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<OnlineActivityRow>(
        `INSERT INTO online_activities (activity_id, sales_id, client_request_id, type,
           title, platform, product_id, product_name, product_sku, at, description,
           extra, schema_version, status, revision_of, version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         RETURNING activity_id, sales_id, client_request_id, type, title,
           platform, product_id, product_name, product_sku, at, description, extra,
           schema_version, status, revision_of, reason, version, created_at, updated_at`,
        [
          randomUUID(),
          input.salesId,
          input.clientRequestId,
          input.type,
          input.title,
          input.platform,
          input.productId,
          input.productName,
          input.productSku,
          input.at,
          input.description,
          JSON.stringify(input.extra),
          input.schemaVersion,
          input.status,
          input.revisionOf,
          input.version,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan aktivitas');
      }
      for (const [index, item] of input.evidence.entries()) {
        await client.query(
          `INSERT INTO online_evidence (evidence_id, activity_id, file_url, kind, name, size_bytes, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [randomUUID(), row.activity_id, item.url, item.kind, item.name, item.sizeBytes, index + 1],
        );
      }
      await client.query(
        `INSERT INTO online_review_events (event_id, activity_id, status, at, actor_name)
         VALUES ($1, $2, $3, now(), $4)`,
        [randomUUID(), row.activity_id, input.status, input.actorName],
      );
      await client.query('COMMIT');
      return toActivity(row);
    } catch (err) {
      await client.query('ROLLBACK');
      // 23505 = clientRequestId dipakai request lain yang balapan.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Aktivitas sudah pernah diajukan');
      }
      throw err;
    } finally {
      client.release();
    }
  }
}
