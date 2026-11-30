import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  assignRoleSchema,
  roleWithCountSchema,
  userIdParamsSchema,
  userRoleParamsSchema,
  userRolesDetailSchema,
  userStatusResultSchema,
  userStatusSchema,
} from './admin.schemas.js';
import { type AdminService } from './admin.service.js';

/** Dependensi rute admin yang disuntik dari aplikasi. */
export interface AdminRouteDeps {
  adminService: AdminService;
}

/**
 * Membuat plugin rute admin (kelola role). Semua rute hanya untuk
 * role mis_admin.
 */
export function createAdminRoutes(deps: AdminRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const adminOnly = { onRequest: [app.requireRoles('mis_admin')] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/roles',
      {
        ...adminOnly,
        schema: {
          tags: ['admin'],
          summary: 'Daftar semua role master',
          description:
            'Master 8 role BRD beserta jumlah user pemiliknya. Dipakai di: ' +
            'konsol Admin/MIS web, bukan aplikasi mobile.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(z.array(roleWithCountSchema)),
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async () => {
        const roles = await deps.adminService.listRolesWithUserCounts();
        return successEnvelope('Daftar role berhasil dimuat.', roles);
      },
    );

    routes.get(
      '/users/:userId/roles',
      {
        ...adminOnly,
        schema: {
          tags: ['admin'],
          summary: 'Daftar role milik satu user',
          description:
            'Detail role yang melekat pada satu user. Dipakai di: konsol ' +
            'Admin/MIS web, bukan aplikasi mobile.',
          ...bearer,
          params: userIdParamsSchema,
          response: {
            200: successEnvelopeSchema(userRolesDetailSchema),
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const detail = await deps.adminService.getUserRolesDetail(request.params.userId);
        return successEnvelope('Role user berhasil dimuat.', detail);
      },
    );

    routes.post(
      '/users/:userId/roles',
      {
        ...adminOnly,
        schema: {
          tags: ['admin'],
          summary: 'Beri role ke user',
          description:
            'Menambahkan satu role ke user (idempotent bila sudah punya). ' +
            'Dipakai di: konsol Admin/MIS web, bukan aplikasi mobile.',
          ...bearer,
          params: userIdParamsSchema,
          body: assignRoleSchema,
          response: {
            201: successEnvelopeSchema(userRolesDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const detail = await deps.adminService.assignRoleToUser(
          request.params.userId,
          request.body.roleCode,
          { actorUserId: request.user.sub, actorRoles: request.user.roles },
        );
        return reply.code(201).send(successEnvelope('Role diberikan.', detail));
      },
    );

    routes.delete(
      '/users/:userId/roles/:roleCode',
      {
        ...adminOnly,
        schema: {
          tags: ['admin'],
          summary: 'Cabut role dari user',
          description:
            'Melepas satu role dari user. Dipakai di: konsol Admin/MIS ' +
            'web, bukan aplikasi mobile.',
          ...bearer,
          params: userRoleParamsSchema,
          response: {
            200: successEnvelopeSchema(userRolesDetailSchema),
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const detail = await deps.adminService.revokeRoleFromUser(
          request.user.sub,
          request.params.userId,
          request.params.roleCode,
          request.user.roles,
        );
        return successEnvelope('Role dicabut.', detail);
      },
    );

    routes.patch(
      '/users/:userId/status',
      {
        ...adminOnly,
        schema: {
          tags: ['admin'],
          summary: 'Tangguhkan/aktifkan akun sales',
          description:
            'Akun suspended ditolak login/refresh (403). Dipakai di: konsol ' +
            'Admin/MIS web, bukan aplikasi mobile.',
          ...bearer,
          params: userIdParamsSchema,
          body: userStatusSchema,
          response: {
            200: successEnvelopeSchema(userStatusResultSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const result = await deps.adminService.setUserStatus(request.params.userId, request.body, {
          actorUserId: request.user.sub,
          actorRoles: request.user.roles,
        });
        return successEnvelope('Status akun berhasil diubah.', result);
      },
    );
  };
}
