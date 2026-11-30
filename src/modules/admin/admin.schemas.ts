import { z } from 'zod';

/** Satu role master beserta jumlah user pemiliknya. */
export const roleWithCountSchema = z.object({
  code: z.string(),
  name: z.string().nullable(),
  description: z.string().nullable(),
  userCount: z.number(),
});

/** Satu role milik user. */
export const userRoleSchema = z.object({
  code: z.string(),
  name: z.string().nullable(),
  description: z.string().nullable(),
});

/** Daftar role milik satu user. */
export const userRolesDetailSchema = z.object({
  userId: z.string(),
  roles: z.array(userRoleSchema),
});

/** Body pemberian role: kode role yang didaftarkan ke user. */
export const assignRoleSchema = z
  .object({
    roleCode: z.string().trim().min(1, 'Kode role wajib diisi').max(30),
  })
  .meta({
    examples: [{ roleCode: 'hrd' }],
  });

/** Parameter rute ber-ID user. */
export const userIdParamsSchema = z.object({
  userId: z.string().min(1, 'userId wajib diisi'),
});

/** Parameter rute ber-ID user dan kode role. */
export const userRoleParamsSchema = z.object({
  userId: z.string().min(1, 'userId wajib diisi'),
  roleCode: z.string().min(1, 'roleCode wajib diisi'),
});

/** Body ubah status akun sales (tangguhkan/aktifkan). */
export const userStatusSchema = z
  .object({
    status: z.enum(['active', 'suspended']),
  })
  .meta({
    examples: [{ status: 'suspended' }],
  });

/** Hasil ubah status akun sales. */
export const userStatusResultSchema = z.object({
  userId: z.string(),
  status: z.string(),
});

export type AssignRoleInput = z.infer<typeof assignRoleSchema>;
export type UserRolesDetailBody = z.infer<typeof userRolesDetailSchema>;
export type UserStatusInput = z.infer<typeof userStatusSchema>;
