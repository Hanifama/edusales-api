import { z } from 'zod';

/** Menambah titik di akhir kalimat bila belum ada. */
function ensurePeriod(message: string): string {
  return message.endsWith('.') ? message : `${message}.`;
}

/** Stempel waktu ISO dengan offset zona lokal, misal 2026-11-26T14:30:00+07:00. */
export function timestampNow(now: Date = new Date()): string {
  const offsetMin = -now.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
    `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/** Skema meta respons: stempel waktu pembuatan respons. */
export const metaSchema = z.object({
  timestamp: z.string(),
});

/** Skema pagination untuk endpoint daftar (belum dipakai, disiapkan). */
export const paginationSchema = z.object({
  current_page: z.number(),
  per_page: z.number(),
  total_items: z.number(),
  total_pages: z.number(),
  has_next_page: z.boolean(),
  has_previous_page: z.boolean(),
});

/** Bentuk pagination untuk endpoint daftar. */
export type Pagination = z.infer<typeof paginationSchema>;

/** Peta error validasi: nama field ke daftar pesan. */
export const fieldErrorsSchema = z.record(z.string(), z.array(z.string()));

/** Membungkus skema data menjadi envelope sukses standar. */
export function successEnvelopeSchema<T extends z.ZodTypeAny>(data: T) {
  return z.object({
    success: z.literal(true),
    message: z.string(),
    data,
    pagination: paginationSchema.nullable(),
    meta: metaSchema,
  });
}

/**
 * Envelope error standar: kode mesin untuk branching klien, pesan
 * manusia, dan peta error per field (null bila bukan error validasi).
 */
export const errorEnvelopeSchema = z.object({
  success: z.literal(false),
  message: z.string(),
  code: z.string(),
  data: z.null(),
  pagination: z.null(),
  errors: fieldErrorsSchema.nullable(),
  meta: metaSchema,
});

/** Envelope sukses tanpa data (data null), misal kirim ulang OTP. */
export const emptyDataEnvelopeSchema = successEnvelopeSchema(z.null());

/** Membuat body respons sukses envelope standar. */
export function successEnvelope<T>(message: string, data: T, pagination: Pagination | null = null) {
  return {
    success: true as const,
    message: ensurePeriod(message),
    data,
    pagination,
    meta: { timestamp: timestampNow() },
  };
}

/** Membuat body respons error envelope standar. */
export function errorEnvelope(
  message: string,
  code: string,
  errors: Record<string, string[]> | null = null,
) {
  return {
    success: false as const,
    message: ensurePeriod(message),
    code,
    data: null,
    pagination: null,
    errors,
    meta: { timestamp: timestampNow() },
  };
}

/** Mengubah daftar issue validasi menjadi peta field ke daftar pesan. */
export function toFieldErrors(
  issues: { instancePath: string; message?: string }[],
): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of issues) {
    const field = issue.instancePath.replace(/^\//, '').replace(/\//g, '.') || 'form';
    (errors[field] ??= []).push(ensurePeriod(issue.message ?? 'Validasi gagal'));
  }
  return errors;
}
