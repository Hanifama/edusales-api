import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import { auditLogSchema, listAuditLogsQuerySchema } from './audit-logs.schemas.js';
import { type AuditLogService } from './audit-logs.service.js';

/** Dependensi rute jejak audit yang disuntik dari aplikasi. */
export interface AuditLogRouteDeps {
  auditLogService: AuditLogService;
}

/** Membuat plugin rute telusur jejak audit (khusus MIS/Admin). */
export function createAuditLogRoutes(deps: AuditLogRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();

    routes.get(
      '/',
      {
        onRequest: [app.requireRoles('mis_admin')],
        schema: {
          tags: ['audit-logs'],
          summary: 'Telusur jejak audit API',
          description:
            'Hit HTTP semua endpoint + aksi bisnis penting; filter user, ' +
            'modul, hasil, rentang waktu, dan pencarian. Dipakai di: konsol ' +
            'Admin/MIS web, bukan aplikasi mobile.',
          security: [{ bearerAuth: [] }],
          querystring: listAuditLogsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(auditLogSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const { items, pagination } = await deps.auditLogService.listAuditLogs(
          request.query,
          request.user.roles,
        );
        return successEnvelope('Jejak audit berhasil dimuat.', items, pagination);
      },
    );
  };
}
