import { z } from 'zod';
import { normalizePhone, phonePattern, phoneSchema } from '../../shared/phone.js';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Username unik: 3-30 karakter huruf kecil, angka, underscore. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, 'Username 3-30 karakter: huruf kecil, angka, underscore');

/** Validasi body registrasi: nama, email, password, dan HP opsional untuk OTP. */
export const registerSchema = z
  .object({
    name: z.string().min(2, 'Nama minimal 2 karakter').max(100),
    email: z.string().email('Format email tidak valid').max(255),
    password: z.string().min(8, 'Password minimal 8 karakter').max(100),
    username: usernameSchema,
    phone: phoneSchema,
  })
  .meta({
    examples: [
      {
        name: 'Rizky Ramadhan',
        email: 'rizky.ramadhan@example.com',
        password: 'password123',
        username: 'rizky_ramadhan',
        phone: '0812-3456-7890',
      },
    ],
  });

/** Identifier login: email atau nomor HP, cerminan aplikasi. */
export const loginIdentifierSchema = z
  .string()
  .trim()
  .min(1, 'Email atau nomor HP wajib diisi')
  .max(255)
  .refine(
    (v) => emailPattern.test(v) || phonePattern.test(normalizePhone(v)),
    'Masukkan email atau nomor HP yang valid',
  );

/** Validasi body registrasi ringkas aplikasi: identifier + password saja. */
export const leanRegisterSchema = z
  .object({
    identifier: loginIdentifierSchema,
    password: z.string().min(8, 'Password minimal 8 karakter').max(100),
  })
  .meta({
    examples: [{ identifier: '0812-3456-7890', password: 'password123' }],
  });

/** Validasi body login: identifier dan password. */
export const loginSchema = z
  .object({
    identifier: loginIdentifierSchema,
    password: z.string().min(1, 'Password wajib diisi').max(100),
  })
  .meta({
    examples: [{ identifier: 'rizky.ramadhan@example.com', password: 'password123' }],
  });

/** Bentuk user yang aman dikembalikan ke klien (tanpa password hash). */
export const userPublicSchema = z.object({
  user_id: z.string(),
  name: z.string(),
  email: z.string(),
  username: z.string(),
  phone: z.string().nullable(),
  phoneVerified: z.boolean(),
  needsPhone: z.boolean(),
  createdAt: z.string(),
});

/** Bentuk respons auth: user publik plus token JWT (null bila perlu OTP). */
export const authResponseSchema = z.object({
  user: userPublicSchema,
  token: z.string().nullable(),
});

/** Bentuk respons profil: user publik tanpa token. */
export const meResponseSchema = z.object({
  user: userPublicSchema,
});

/** Bentuk respons sesi: user + roles + status routing aplikasi. */
export const sessionResponseSchema = z.object({
  user: userPublicSchema,
  roles: z.array(z.string()),
  account: z.enum(['active', 'inactive']),
  registration: z.enum([
    'none',
    'draft',
    'submitted',
    'under_review',
    'needs_revision',
    'awaiting_completion',
    'approved',
    'rejected',
  ]),
  channel: z.string().nullable(),
  channelLabel: z.string().nullable(),
  region: z.string().nullable(),
  regionLabel: z.string().nullable(),
  salesCode: z.string().nullable(),
});

/** Validasi body login Google: ID token dari aplikasi wajib diisi. */
export const googleLoginSchema = z
  .object({
    idToken: z.string().min(1, 'ID token Google wajib diisi'),
  })
  .meta({
    examples: [
      {
        idToken:
          'eyJhbGciOiJSUzI1NiIsImtpZCI6IjAxIn0.eyJzdWIiOiIxMjM0NTY3ODkwIn0.GANTI_DENGAN_ID_TOKEN_ASLI',
      },
    ],
  });

/** Body verifikasi OTP: HP atau identifier + kode 6 digit dari WhatsApp. */
export const verifyOtpSchema = z
  .object({
    phone: phoneSchema.optional(),
    identifier: loginIdentifierSchema.optional(),
    code: z.string().regex(/^\d{6}$/, 'Kode OTP harus 6 digit angka'),
  })
  .refine((v) => v.phone !== undefined || v.identifier !== undefined, {
    message: 'Sertakan phone atau identifier',
  })
  .meta({
    examples: [{ phone: '0812-3456-7890', code: '123456' }],
  });

/** Body kirim ulang OTP: HP atau identifier yang belum terverifikasi. */
export const resendOtpSchema = z
  .object({
    phone: phoneSchema.optional(),
    identifier: loginIdentifierSchema.optional(),
  })
  .refine((v) => v.phone !== undefined || v.identifier !== undefined, {
    message: 'Sertakan phone atau identifier',
  })
  .meta({
    examples: [{ phone: '0812-3456-7890' }],
  });

/** Body verifikasi OTP email: identifier email + kode 6 digit. */
export const verifyEmailOtpSchema = z
  .object({
    identifier: loginIdentifierSchema,
    code: z.string().regex(/^\d{6}$/, 'Kode OTP harus 6 digit angka'),
  })
  .meta({
    examples: [{ identifier: 'user@example.com', code: '123456' }],
  });

/** Body daftar nomor HP: untuk user login yang belum punya HP (misal via Google). */
export const submitPhoneSchema = z
  .object({
    phone: phoneSchema,
  })
  .meta({
    examples: [{ phone: '0812-3456-7890' }],
  });

/** Body minta OTP lupa password: identifier akun yang terdaftar. */
export const forgotPasswordSchema = z
  .object({
    identifier: loginIdentifierSchema,
  })
  .meta({
    examples: [{ identifier: 'rizky.ramadhan@example.com' }],
  });

/** Body verifikasi OTP lupa password: identifier plus kode 6 digit. */
export const verifyResetOtpSchema = z
  .object({
    identifier: loginIdentifierSchema,
    code: z.string().regex(/^\d{6}$/, 'Kode OTP harus 6 digit angka'),
  })
  .meta({
    examples: [{ identifier: 'rizky.ramadhan@example.com', code: '123456' }],
  });

/** Body setel password baru: token reset plus password baru (alias password ala aplikasi). */
export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, 'Token reset wajib diisi'),
    newPassword: z.string().min(8, 'Password baru minimal 8 karakter').max(100).optional(),
    password: z.string().min(8, 'Password baru minimal 8 karakter').max(100).optional(),
  })
  .refine((v) => v.newPassword !== undefined || v.password !== undefined, {
    message: 'Sertakan password baru',
  })
  .meta({
    examples: [{ token: 'GANTI_DENGAN_RESET_TOKEN', newPassword: 'password-baru-123' }],
  });

/** Bentuk respons lupa password: kanal kirim + tujuan tersamar. */
export const forgotPasswordResponseSchema = z.object({
  channel: z.string(),
  destination: z.string(),
});

/** Bentuk respons berisi token reset 15 menit. */
export const resetTokenResponseSchema = z.object({
  resetToken: z.string(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LeanRegisterInput = z.infer<typeof leanRegisterSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type ResendOtpInput = z.infer<typeof resendOtpSchema>;
export type SubmitPhoneInput = z.infer<typeof submitPhoneSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type VerifyResetOtpInput = z.infer<typeof verifyResetOtpSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
