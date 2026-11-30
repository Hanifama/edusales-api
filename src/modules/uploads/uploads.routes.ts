import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import { BadRequestError } from '../../shared/errors.js';
import { uploadResultSchema } from './uploads.schemas.js';
import { type UploadService } from './uploads.service.js';

/** Dependensi rute upload yang disuntik dari aplikasi. */
export interface UploadRouteDeps {
  uploadService: UploadService;
}

/**
 * Membuat plugin rute upload: satu endpoint multipart untuk semua
 * modul (field file + folder). Validasi isi dilakukan di handler
 * karena body multipart tidak bisa divalidasi skema zod.
 */
export function createUploadRoutes(deps: UploadRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();

    routes.post(
      '/',
      {
        onRequest: [app.authenticate],
        schema: {
          tags: ['uploads'],
          summary: 'Unggah satu file gambar/video',
          description:
            'Kirim multipart/form-data dengan field file (biner) dan folder ' +
            '(stores|visits|sales|online|tickets|kyc|materials). Foto ' +
            'jpg/png/webp/heic maksimal 5 MB; video mp4/mov maksimal 50 MB ' +
            'dan hanya untuk online|tickets. Dipakai di: semua form berfoto/' +
            'bukti (StoreForm, VisitForm, SaleForm, OnlineActivityForm, ' +
            'KycScreen, TicketCreateScreen) sebelum submit modul.',
          security: [{ bearerAuth: [] }],
          response: {
            201: successEnvelopeSchema(uploadResultSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            413: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        let fileBuffer: Buffer | null = null;
        let mimeType = '';
        let folderText = '';
        try {
          const parts = request.parts();
          for await (const part of parts) {
            if (part.type === 'file' && part.fieldname === 'file') {
              fileBuffer = await part.toBuffer();
              mimeType = part.mimetype;
            } else if (part.type === 'field' && part.fieldname === 'folder') {
              folderText = String(part.value ?? '');
            }
          }
        } catch (err) {
          // Batas ukuran diteruskan ke handler global agar jadi 413 yang jujur.
          if ((err as { statusCode?: unknown }).statusCode === 413) {
            throw err;
          }
          throw new BadRequestError('Kirim file sebagai multipart/form-data');
        }
        if (!fileBuffer || fileBuffer.length === 0) {
          throw new BadRequestError('Field file wajib diisi');
        }
        const result = await deps.uploadService.saveUploadedFile({
          buffer: fileBuffer,
          mimeType,
          folderText,
          requestBase: `${request.protocol}://${request.host}`,
        });
        return reply.code(201).send(successEnvelope('File berhasil diunggah.', result));
      },
    );
  };
}
