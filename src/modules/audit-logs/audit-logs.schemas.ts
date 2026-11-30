import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Hasil satu request: sukses, salah klien, atau salah server. */
export const auditOutcomeSchema = z.enum(['success', 'client_error', 'server_error']);

/** Bentuk satu baris jejak audit. */
export const auditLogSchema = z.object({
  audit_id: z.string(),
  at: z.string(),
  userId: z.string().nullable(),
  roles: z.array(z.string()),
  method: z.string().nullable(),
  path: z.string().nullable(),
  module: z.string(),
  action: z.string(),
  statusCode: z.number().nullable(),
  outcome: z.string(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  meta: z.record(z.string(), z.unknown()).nullable(),
  errorCode: z.string().nullable(),
  requestId: z.string().nullable(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  latencyMs: z.number().nullable(),
});

/** Query telusur jejak: filter + rentang waktu + halaman. */
export const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  userId: z.string().trim().max(36).optional(),
  module: z.string().trim().max(30).optional(),
  outcome: z.enum([...auditOutcomeSchema.options, 'all']).default('all'),
  from: z.string().trim().max(40).optional(),
  to: z.string().trim().max(40).optional(),
  q: z.string().trim().max(100).optional(),
});

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
export type AuditLogBody = z.infer<typeof auditLogSchema>;
