import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Status tiket cerminan aplikasi. */
export const ticketStatusSchema = z.enum([
  'submitted',
  'in_progress',
  'waiting_reply',
  'resolved',
  'closed',
]);

/** Kategori tiket cerminan aplikasi. */
export const ticketCategorySchema = z.enum([
  'account_kyc',
  'app_technical',
  'store_visit',
  'sales_product',
  'other',
]);

/** Query daftar tiket: cari, filter status, halaman. */
export const listTicketsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum([...ticketStatusSchema.options, 'all']).default('all'),
  /** Filter sales; hanya berlaku untuk staf. */
  salesId: z.string().trim().min(1).max(36).optional(),
});

/** Body buat tiket bantuan. */
export const createTicketSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    category: ticketCategorySchema,
    subject: z.string().trim().min(3, 'Mohon isi judul atau topik kendala Anda.').max(200),
    description: z.string().trim().min(10, 'Mohon isi penjelasan kendala secara rinci.').max(2000),
    attachmentUrl: z.string().trim().url('Lampiran harus URL hasil upload').max(2000).optional(),
    attachmentName: z.string().trim().max(200).optional(),
  })
  .meta({
    examples: [
      {
        clientRequestId: 'a1b2c3d4-2222-4222-8333-0123456789ab',
        category: 'app_technical',
        subject: 'Foto kunjungan gagal terunggah di area sinyal lemah',
        description: 'Foto bukti sudah diambil tapi tombol kirim terus berputar dan muncul pesan gagal unggah.',
      },
    ],
  });

/** Body kirim balasan ke tiket. */
export const ticketReplySchema = z.object({
  message: z.string().trim().min(1, 'Pesan balasan wajib diisi').max(2000),
});

/** Bentuk satu pesan tiket. */
export const ticketMessageSchema = z.object({
  id: z.string(),
  sender: z.enum(['sales', 'support']),
  senderName: z.string(),
  message: z.string(),
  createdAt: z.string(),
});

/** Bentuk ringkas tiket untuk daftar. */
export const ticketSummarySchema = z.object({
  ticket_id: z.string(),
  ticketNumber: z.string(),
  subject: z.string(),
  description: z.string(),
  category: ticketCategorySchema,
  status: ticketStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  messageCount: z.number(),
});

/** Bentuk detail tiket beserta riwayat pesan. */
export const ticketDetailSchema = ticketSummarySchema.extend({
  attachmentName: z.string().nullable(),
  attachmentUrl: z.string().nullable(),
  messages: z.array(ticketMessageSchema),
});

/** Bentuk hasil buat tiket: detail plus flag baru. */
export const ticketCreatedSchema = z.object({
  ticket: ticketDetailSchema,
  created: z.boolean(),
});

export type ListTicketsQuery = z.infer<typeof listTicketsQuerySchema>;
export type CreateTicketInput = z.infer<typeof createTicketSchema>;
export type TicketReplyInput = z.infer<typeof ticketReplySchema>;
export type TicketDetailBody = z.infer<typeof ticketDetailSchema>;
