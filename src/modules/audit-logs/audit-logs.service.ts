import { BadRequestError, ForbiddenError } from '../../shared/errors.js';
import type { Pagination } from '../../shared/envelope.js';
import { paginate } from '../../shared/pagination.js';
import type {
  AuditLogBody,
  ListAuditLogsQuery,
} from './audit-logs.schemas.js';
import type {
  AuditLog,
  AuditLogRepository,
  CreateAuditLogInput,
} from './audit-logs.repository.js';

/** Hasil telusur jejak beserta pagination untuk respons. */
export interface AuditLogListResult {
  items: AuditLogBody[];
  pagination: Pagination;
}

/** Role yang boleh membaca jejak audit. */
const AUDIT_READER_ROLES = ['mis_admin'];

/** Mengubah baris jejak database menjadi respons. */
export function toAuditLogBody(log: AuditLog): AuditLogBody {
  return {
    audit_id: log.id,
    at: log.at.toISOString(),
    userId: log.userId,
    roles: log.roles,
    method: log.method,
    path: log.path,
    module: log.module,
    action: log.action,
    statusCode: log.statusCode,
    outcome: log.outcome,
    targetType: log.targetType,
    targetId: log.targetId,
    meta: log.meta,
    errorCode: log.errorCode,
    requestId: log.requestId,
    ip: log.ip,
    userAgent: log.userAgent,
    latencyMs: log.latencyMs,
  };
}

/**
 * Logika bisnis jejak audit: mencatat hit HTTP dan aksi penting tanpa
 * pernah menggagalkan request utama bila penyimpanan audit bermasalah.
 */
export class AuditLogService {
  constructor(
    private readonly audit: AuditLogRepository,
    private readonly onError: (err: unknown) => void = (err) => {
      console.error('Gagal menyimpan jejak audit:', err);
    },
  ) {}

  /** Mencatat satu hit HTTP; menelan error agar request tetap sukses. */
  async recordHttpHit(input: CreateAuditLogInput): Promise<void> {
    await this.safeRecord(input);
  }

  /** Mencatat satu aksi bisnis penting; menelan error agar request tetap sukses. */
  async recordAction(input: CreateAuditLogInput): Promise<void> {
    await this.safeRecord(input);
  }

  /** Menelusur jejak untuk admin: filter + rentang waktu + halaman. */
  async listAuditLogs(
    query: ListAuditLogsQuery,
    viewerRoles: string[],
  ): Promise<AuditLogListResult> {
    if (!viewerRoles.some((role) => AUDIT_READER_ROLES.includes(role))) {
      throw new ForbiddenError('Hanya MIS/Admin yang boleh membaca jejak audit.');
    }
    const since = parseDateParam(query.from, 'from');
    const until = parseDateParam(query.to, 'to');
    const filters = {
      userId: query.userId,
      module: query.module,
      outcome: query.outcome,
      since,
      until,
      q: query.q,
    };
    const total = await this.audit.countAuditLogs(filters);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.audit.listAuditLogs(filters, query.per_page, offset);
    return { items: rows.map(toAuditLogBody), pagination };
  }

  /** Menyimpan jejak; kegagalan dilaporkan ke onError, bukan ke pemanggil. */
  private async safeRecord(input: CreateAuditLogInput): Promise<void> {
    try {
      await this.audit.createAuditLog(input);
    } catch (err) {
      this.onError(err);
    }
  }
}

/** Menguraikan parameter tanggal ISO; 400 bila formatnya salah. */
function parseDateParam(value: string | undefined, name: string): Date | null {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestError(`Parameter ${name} harus tanggal ISO yang valid.`);
  }
  return parsed;
}
