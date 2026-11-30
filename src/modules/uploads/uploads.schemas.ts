import { z } from 'zod';

/** Folder upload yang diizinkan, satu per modul pemilik file. */
export const uploadFolderSchema = z.enum([
  'stores',
  'visits',
  'sales',
  'online',
  'tickets',
  'kyc',
  'materials',
]);

/** Hasil upload: URL penuh siap disimpan pemanggil. */
export const uploadResultSchema = z.object({
  url: z.string(),
  folder: uploadFolderSchema,
  filename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number(),
});

export type UploadFolder = z.infer<typeof uploadFolderSchema>;
export type UploadResultBody = z.infer<typeof uploadResultSchema>;
