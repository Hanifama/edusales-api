import { z } from 'zod';

/** Pola email sederhana cerminan aplikasi. */
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Body kirim email generik: teks dan/atau HTML. */
export const sendEmailSchema = z
  .object({
    to: z.string().trim().max(255).refine((v) => emailPattern.test(v), {
      message: 'Masukkan email tujuan yang valid',
    }),
    subject: z.string().trim().min(1, 'Subjek wajib diisi').max(200),
    text: z.string().max(10000).optional(),
    html: z.string().max(50000).optional(),
  })
  .refine((v) => v.text !== undefined || v.html !== undefined, {
    message: 'Isi text atau html',
  })
  .meta({
    examples: [
      {
        to: 'user@example.com',
        subject: 'Kode OTP EduSales Anda',
        text: 'Kode OTP EduSales Anda: 123456. Berlaku 10 menit.',
      },
    ],
  });

/** Hasil kirim email: id pesan SMTP atau penanda dev-log. */
export const sendEmailResultSchema = z.object({
  messageId: z.string().nullable(),
  devLogged: z.boolean(),
});

export type SendEmailInput = z.infer<typeof sendEmailSchema>;
