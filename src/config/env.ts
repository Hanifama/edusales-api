import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET minimal 16 karakter'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  DATABASE_URL: z.string().url('DATABASE_URL harus URL Postgres yang valid'),
  GOOGLE_CLIENT_ID: z
    .string()
    .regex(
      /\.apps\.googleusercontent\.com$/,
      'GOOGLE_CLIENT_ID harus client ID Google yang valid',
    ),
  NOTIF_KEY: z.string().min(1, 'NOTIF_KEY wajib diisi'),
  // Direktori sesi WhatsApp Baileys (relatif terhadap cwd server).
  WA_AUTH_DIR: z.string().min(1).default('auth_info'),
  // SMTP email; kosong = mode dev-log (email hanya dicatat log).
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default('no-reply@edusales.id'),
  // Kanal OTP email; 'false' = hanya OTP WhatsApp. Kode email tetap ada,
  // set 'true' untuk menyalakan lagi tanpa ubah logika.
  OTP_EMAIL_ENABLED: z.enum(['true', 'false']).default('false'),
  // Folder penyimpanan upload (relatif terhadap cwd server).
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  // Basis URL publik file upload; kosong = ikut host request.
  PUBLIC_BASE_URL: z.string().url('PUBLIC_BASE_URL harus URL yang valid').optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Membaca dan memvalidasi environment variable aplikasi.
 * Proses dihentikan dengan kode 1 bila ada variabel yang tidak valid.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    console.error('Konfigurasi environment tidak valid:');
    console.error(parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  return parsed.data;
}
