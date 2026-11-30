import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

/** Satu baris jejak audit apa adanya dari database. */
export interface AuditLog {
  id: string;
  at: Date;
  userId: string | null;
  roles: string[];
  method: string | null;
  path: string | null;
  module: string;
  action: string;
  statusCode: number | null;
  outcome: string;
  targetType: string | null;
  targetId: string | null;
  meta: Record<string, unknown> | null;
  errorCode: string | null;
  requestId: string | null;
  ip: string | null;
  userAgent: string | null;
  latencyMs: number | null;
}

/** Data untuk mencatat satu jejak audit baru. */
export interface CreateAuditLogInput {
  userId?: string | null;
  roles?: string[];
  method?: string | null;
  path?: string | null;
  module: string;
  action: string;
  statusCode?: number | null;
  outcome: string;
  targetType?: string | null;
  targetId?: string | null;
  meta?: Record<string, unknown> | null;
  errorCode?: string | null;
  requestId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  latencyMs?: number | null;
}

/** Filter telusur jejak audit. */
export interface AuditLogFilters {
  userId?: string;
  module?: string;
  outcome?: string;
  since?: Date | null;
  until?: Date | null;
  q?: string;
}

/** Kontrak penyimpanan jejak audit. */
export interface AuditLogRepository {
  /** Mencatat satu jejak audit baru. */
  createAuditLog(input: CreateAuditLogInput): Promise<AuditLog>;
  /** Menghitung jejak yang cocok dengan filter. */
  countAuditLogs(filters: AuditLogFilters): Promise<number>;
  /** Mengambil halaman jejak yang cocok, terbaru dulu. */
  listAuditLogs(filters: AuditLogFilters, limit: number, offset: number): Promise<AuditLog[]>;
}

/** Mengecek satu jejak terhadap filter telusur (dipakai implementasi memori). */
function matchesAuditFilters(log: AuditLog, filters: AuditLogFilters): boolean {
  if (filters.userId && log.userId !== filters.userId) {
    return false;
  }
  if (filters.module && log.module !== filters.module) {
    return false;
  }
  if (filters.outcome && filters.outcome !== 'all' && log.outcome !== filters.outcome) {
    return false;
  }
  if (filters.since && log.at.getTime() < filters.since.getTime()) {
    return false;
  }
  if (filters.until && log.at.getTime() > filters.until.getTime()) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const haystack = `${log.path ?? ''} ${log.action} ${log.targetId ?? ''}`.toLowerCase();
    if (!haystack.includes(q)) {
      return false;
    }
  }
  return true;
}

/** Penyimpanan jejak audit di memori untuk tests. */
export class InMemoryAuditLogRepository implements AuditLogRepository {
  private readonly logs: AuditLog[] = [];

  /** Menanam jejak untuk kebutuhan tests. */
  seedAuditLog(log: AuditLog): void {
    this.logs.push(log);
  }

  /** Mencatat satu jejak ke array memori. */
  async createAuditLog(input: CreateAuditLogInput): Promise<AuditLog> {
    const log: AuditLog = {
      id: randomUUID(),
      at: new Date(),
      userId: input.userId ?? null,
      roles: input.roles ?? [],
      method: input.method ?? null,
      path: input.path ?? null,
      module: input.module,
      action: input.action,
      statusCode: input.statusCode ?? null,
      outcome: input.outcome,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      meta: input.meta ?? null,
      errorCode: input.errorCode ?? null,
      requestId: input.requestId ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      latencyMs: input.latencyMs ?? null,
    };
    this.logs.push(log);
    return log;
  }

  /** Menghitung jejak di memori yang cocok dengan filter. */
  async countAuditLogs(filters: AuditLogFilters): Promise<number> {
    return this.logs.filter((log) => matchesAuditFilters(log, filters)).length;
  }

  /** Mengambil halaman jejak dari memori, terbaru dulu. */
  async listAuditLogs(filters: AuditLogFilters, limit: number, offset: number): Promise<AuditLog[]> {
    const filtered = this.logs
      .filter((log) => matchesAuditFilters(log, filters))
      .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
    return filtered.slice(offset, offset + limit);
  }
}

/** Baris mentah tabel audit_logs dari driver pg. */
interface AuditLogRow {
  audit_id: string;
  at: Date;
  user_id: string | null;
  roles: string[] | null;
  method: string | null;
  path: string | null;
  module: string;
  action: string;
  status_code: number | null;
  outcome: string;
  target_type: string | null;
  target_id: string | null;
  meta: Record<string, unknown> | null;
  error_code: string | null;
  request_id: string | null;
  ip: string | null;
  user_agent: string | null;
  latency_ms: number | null;
}

/** Memetakan baris database menjadi AuditLog. */
function toAuditLog(row: AuditLogRow): AuditLog {
  return {
    id: row.audit_id,
    at: row.at,
    userId: row.user_id,
    roles: row.roles ?? [],
    method: row.method,
    path: row.path,
    module: row.module,
    action: row.action,
    statusCode: row.status_code ? Number(row.status_code) : null,
    outcome: row.outcome,
    targetType: row.target_type,
    targetId: row.target_id,
    meta: row.meta,
    errorCode: row.error_code,
    requestId: row.request_id,
    ip: row.ip,
    userAgent: row.user_agent,
    latencyMs: row.latency_ms !== null ? Number(row.latency_ms) : null,
  };
}

/** Kolom standar tabel audit_logs. */
const SELECT_AUDIT_LOG = `SELECT audit_id, at, user_id, roles, method, path,
  module, action, status_code, outcome, target_type, target_id, meta,
  error_code, request_id, ip, user_agent, latency_ms FROM audit_logs`;

/** Menyusun klausa WHERE telusur dari filter. */
function auditFilterWhere(
  filters: AuditLogFilters,
  startAt: number,
): { text: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];
  if (filters.userId) {
    values.push(filters.userId);
    conditions.push(`user_id = $${startAt + values.length - 1}`);
  }
  if (filters.module) {
    values.push(filters.module);
    conditions.push(`module = $${startAt + values.length - 1}`);
  }
  if (filters.outcome && filters.outcome !== 'all') {
    values.push(filters.outcome);
    conditions.push(`outcome = $${startAt + values.length - 1}`);
  }
  if (filters.since) {
    values.push(filters.since);
    conditions.push(`at >= $${startAt + values.length - 1}`);
  }
  if (filters.until) {
    values.push(filters.until);
    conditions.push(`at <= $${startAt + values.length - 1}`);
  }
  const q = filters.q?.trim();
  if (q) {
    const like = `%${q}%`;
    const base = startAt + values.length;
    values.push(like, like, like);
    conditions.push(
      `(COALESCE(path, '') ILIKE $${base} OR action ILIKE $${base + 1} ` +
        `OR COALESCE(target_id, '') ILIKE $${base + 2})`,
    );
  }
  return { text: conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '', values };
}

/** Penyimpanan jejak audit di PostgreSQL memakai pool pg. */
export class PgAuditLogRepository implements AuditLogRepository {
  constructor(private readonly pool: Pool) {}

  /** Mencatat satu jejak ke Postgres. */
  async createAuditLog(input: CreateAuditLogInput): Promise<AuditLog> {
    const { rows } = await this.pool.query<AuditLogRow>(
      `INSERT INTO audit_logs (
         audit_id, user_id, roles, method, path, module, action, status_code,
         outcome, target_type, target_id, meta, error_code, request_id, ip,
         user_agent, latency_ms
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
       )
       RETURNING audit_id, at, user_id, roles, method, path, module, action,
         status_code, outcome, target_type, target_id, meta, error_code,
         request_id, ip, user_agent, latency_ms`,
      [
        randomUUID(),
        input.userId ?? null,
        input.roles ?? [],
        input.method ?? null,
        input.path ?? null,
        input.module,
        input.action,
        input.statusCode ?? null,
        input.outcome,
        input.targetType ?? null,
        input.targetId ?? null,
        input.meta ? JSON.stringify(input.meta) : null,
        input.errorCode ?? null,
        input.requestId ?? null,
        input.ip ?? null,
        input.userAgent ?? null,
        input.latencyMs ?? null,
      ],
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan jejak audit');
    }
    return toAuditLog(row);
  }

  /** Menghitung jejak di Postgres yang cocok dengan filter. */
  async countAuditLogs(filters: AuditLogFilters): Promise<number> {
    const where = auditFilterWhere(filters, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM audit_logs${where.text}`,
      where.values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman jejak di Postgres, terbaru dulu. */
  async listAuditLogs(filters: AuditLogFilters, limit: number, offset: number): Promise<AuditLog[]> {
    const where = auditFilterWhere(filters, 1);
    const limitParam = where.values.length + 1;
    const offsetParam = where.values.length + 2;
    const { rows } = await this.pool.query<AuditLogRow>(
      `${SELECT_AUDIT_LOG}${where.text} ORDER BY at DESC, audit_id ASC ` +
        `LIMIT $${limitParam} OFFSET $${offsetParam}`,
      [...where.values, limit, offset],
    );
    return rows.map(toAuditLog);
  }
}
