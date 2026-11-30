import { z } from 'zod';

/** Platform aplikasi mobile. */
export const appPlatformSchema = z.enum(['android', 'ios']);

/** Versi aplikasi format semver X.Y.Z. */
export const semverSchema = z
  .string()
  .trim()
  .regex(/^\d+\.\d+\.\d+$/, 'Versi harus format X.Y.Z (misal 1.4.2)');

/** Query cek versi dari aplikasi: platform + versi terpasang. */
export const checkVersionQuerySchema = z
  .object({
    platform: appPlatformSchema,
    version: semverSchema,
  })
  .meta({
    examples: [{ platform: 'android', version: '1.0.0' }],
  });

/** Hasil cek versi untuk splash screen aplikasi. */
export const checkVersionResultSchema = z.object({
  supported: z.boolean(),
  updateRequired: z.boolean(),
  updateAvailable: z.boolean(),
  currentVersion: z.string(),
  minSupportedVersion: z.string(),
  latestVersion: z.string(),
  message: z.string().nullable(),
  storeUrl: z.string().nullable(),
});

/** Bentuk kebijakan versi satu platform. */
export const appVersionPolicySchema = z.object({
  platform: appPlatformSchema,
  minSupportedVersion: z.string(),
  latestVersion: z.string(),
  forceUpdate: z.boolean(),
  message: z.string().nullable(),
  storeUrl: z.string().nullable(),
  updatedAt: z.string(),
});

/** Body kelola kebijakan versi per platform (buat baru atau timpa). */
export const upsertPolicySchema = z
  .object({
    minSupportedVersion: semverSchema,
    latestVersion: semverSchema,
    forceUpdate: z.boolean().default(false),
    message: z.string().trim().max(500).nullable().optional(),
    storeUrl: z.string().trim().url('storeUrl harus URL yang valid').max(2000).nullable().optional(),
  })
  .meta({
    examples: [
      {
        minSupportedVersion: '1.2.0',
        latestVersion: '1.4.2',
        forceUpdate: false,
        message: 'Versi baru tersedia dengan perbaikan dan fitur terbaru.',
        storeUrl: 'https://play.google.com/store/apps/details?id=id.edusales.app',
      },
    ],
  });

export type CheckVersionQuery = z.infer<typeof checkVersionQuerySchema>;
export type CheckVersionResultBody = z.infer<typeof checkVersionResultSchema>;
export type UpsertPolicyInput = z.infer<typeof upsertPolicySchema>;
