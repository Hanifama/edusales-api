import { z } from 'zod';

/** Status koneksi WhatsApp untuk dashboard/pairing. */
export const waStatusSchema = z.object({
  connected: z.boolean(),
  timestamp: z.string(),
});

/** QR pairing sebagai string mentah. */
export const waQrSchema = z.object({
  qr: z.string(),
});

/** Satu grup WhatsApp yang diikuti. */
export const waGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  participants: z.number(),
});

/** Hasil kirim satu pesan (result mentah Baileys). */
export const waSendResultSchema = z.object({
  targetType: z.enum(['personal', 'group']),
  target: z.string(),
  hasFile: z.boolean(),
  result: z.unknown(),
});

/** Hasil broadcast ke banyak target. */
export const waBroadcastResultSchema = z.object({
  total: z.number(),
  successCount: z.number(),
  failedCount: z.number(),
  results: z.array(
    z.object({
      target: z.string(),
      status: z.string(),
      result: z.unknown().optional(),
      error: z.string().optional(),
    }),
  ),
});
