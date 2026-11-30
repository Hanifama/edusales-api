import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import * as QRCode from 'qrcode';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import { BadRequestError, NotFoundError } from '../../shared/errors.js';
import {
  waBroadcastResultSchema,
  waGroupSchema,
  waQrSchema,
  waSendResultSchema,
  waStatusSchema,
} from './whatsapp.schemas.js';
import { type WhatsappService, type WhatsappFile } from './whatsapp.service.js';

/** Dependensi rute WhatsApp yang disuntik dari aplikasi. */
export interface WhatsappRouteDeps {
  whatsappService: WhatsappService;
}

/** Mengurai boolean form-data ('true'/'1'/asli). */
function parseFormBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'string') {
    return value === 'true' || value === '1';
  }
  return typeof value === 'boolean' ? value : fallback;
}

/** Mengurai daftar target form-data (JSON array atau koma). */
function parseFormTargets(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String).map((v) => v.trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed.map(String).map((v) => v.trim()).filter(Boolean);
      }
    } catch {
      // Bukan JSON: lanjut ke pemisah koma di bawah.
    }
    return value.split(',').map((v) => v.trim()).filter(Boolean);
  }
  return [];
}

/** Membuat plugin rute WhatsApp (status, QR, grup, kirim, broadcast). */
export function createWhatsappRoutes(deps: WhatsappRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const guarded = { onRequest: [app.requireNotifKey()] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.get(
      '/status',
      {
        ...guarded,
        schema: {
          tags: ['whatsapp'],
          summary: 'Status koneksi WhatsApp',
          description:
            'Cek tersambung/tidaknya sesi Baileys. Dipakai di: ops/pairing, ' +
            'bukan aplikasi mobile.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(waStatusSchema),
            401: errorEnvelopeSchema,
          },
        },
      },
      async () => {
        const status = {
          connected: deps.whatsappService.getConnectionStatus(),
          timestamp: new Date().toISOString(),
        };
        return successEnvelope('Status koneksi berhasil dimuat.', status);
      },
    );

    routes.get(
      '/qr',
      {
        ...guarded,
        schema: {
          tags: ['whatsapp'],
          summary: 'QR pairing sebagai string',
          description:
            'String QR untuk dipindai aplikasi WhatsApp. Dipakai di: ' +
            'ops/pairing, bukan aplikasi mobile.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(waQrSchema),
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async () => {
        const qr = deps.whatsappService.getQRCode();
        if (!qr) {
          throw new NotFoundError('QR belum tersedia. Tunggu sebentar.');
        }
        return successEnvelope('QR berhasil dimuat.', { qr });
      },
    );

    routes.get(
      '/qr-image',
      {
        ...guarded,
        schema: {
          tags: ['whatsapp'],
          summary: 'QR pairing sebagai gambar PNG',
          description:
            'Untuk tools/otomasi (butuh header x-notif-key). Untuk ' +
            'browser, buka halaman publik /pairing lalu pindai. Dipakai ' +
            'di: ops/pairing, bukan aplikasi mobile.',
          ...bearer,
          response: {
            200: z.unknown(),
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (_request, reply) => {
        const qr = deps.whatsappService.getQRCode();
        if (!qr) {
          throw new NotFoundError('QR belum tersedia. Tunggu sebentar.');
        }
        const png = await QRCode.toBuffer(qr, {
          type: 'png',
          margin: 2,
          width: 300,
          errorCorrectionLevel: 'H',
        });
        return reply.type('image/png').send(png);
      },
    );

    routes.get(
      '/groups',
      {
        ...guarded,
        schema: {
          tags: ['whatsapp'],
          summary: 'Daftar grup yang diikuti',
          description:
            'Grup untuk target broadcast/pesan grup. Dipakai di: ops, ' +
            'bukan aplikasi mobile.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(z.array(waGroupSchema)),
            401: errorEnvelopeSchema,
            503: errorEnvelopeSchema,
          },
        },
      },
      async () => {
        const groups = await deps.whatsappService.getAllGroups();
        const items = groups.map((group) => ({
          id: group.id,
          name: group.subject,
          description: group.desc ?? '',
          participants: group.participants.length,
        }));
        return successEnvelope('Daftar grup berhasil dimuat.', items);
      },
    );

    routes.get(
      '/groups/search/:name',
      {
        ...guarded,
        schema: {
          tags: ['whatsapp'],
          summary: 'Cari grup dari namanya',
          description:
            'Pencarian case-insensitive memakai cache. Dipakai di: ops, ' +
            'bukan aplikasi mobile.',
          ...bearer,
          params: z.object({ name: z.string().min(1, 'name wajib diisi') }),
          response: {
            200: successEnvelopeSchema(waGroupSchema),
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            503: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const groupId = await deps.whatsappService.findGroupByName(request.params.name);
        if (!groupId) {
          throw new NotFoundError(`Grup "${request.params.name}" tidak ditemukan`);
        }
        const groups = await deps.whatsappService.getAllGroups();
        const group = groups.find((g) => g.id === groupId);
        return successEnvelope('Grup ditemukan.', {
          id: group?.id ?? groupId,
          name: group?.subject ?? request.params.name,
          description: group?.desc ?? '',
          participants: group?.participants.length ?? 0,
        });
      },
    );

    routes.post(
      '/send',
      {
        ...guarded,
        schema: {
          tags: ['whatsapp'],
          summary: 'Kirim pesan personal/grup (multipart, dukung file)',
          description:
            'Form-data: to, message, isGroup, file opsional. Dipakai di: ' +
            'ops/debug; OTP aplikasi memanggil service langsung.',
          ...bearer,
          response: {
            201: successEnvelopeSchema(waSendResultSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            503: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const { fields, file } = await readSendForm(request);
        const to = fields.get('to') ?? '';
        const message = fields.get('message') ?? '';
        const isGroup = parseFormBoolean(fields.get('isGroup'), false);
        if (!to) {
          throw new BadRequestError('Field to wajib diisi');
        }
        if (!message && !file) {
          throw new BadRequestError('Isi message atau lampirkan file');
        }
        const result = await deps.whatsappService.sendMessage(to, message, file, isGroup);
        return reply.code(201).send(
          successEnvelope('Pesan terkirim.', {
            targetType: isGroup ? 'group' : 'personal',
            target: to,
            hasFile: !!file,
            result,
          }),
        );
      },
    );

    routes.post(
      '/broadcast',
      {
        ...guarded,
        schema: {
          tags: ['whatsapp'],
          summary: 'Broadcast ke banyak target (multipart, dukung file)',
          description:
            'Form-data: targets (JSON array/koma), message, isGroup, ' +
            'delay ms, file opsional. Dipakai di: ops, bukan aplikasi mobile.',
          ...bearer,
          response: {
            201: successEnvelopeSchema(waBroadcastResultSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            503: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const { fields, file } = await readSendForm(request);
        const targets = parseFormTargets(fields.get('targets'));
        const message = fields.get('message') ?? '';
        const isGroup = parseFormBoolean(fields.get('isGroup'), false);
        const delay = Math.min(5000, Math.max(100, Number(fields.get('delay') ?? 1000) || 1000));
        if (targets.length === 0) {
          throw new BadRequestError('targets wajib array tak kosong');
        }
        if (!message && !file) {
          throw new BadRequestError('Isi message atau lampirkan file');
        }
        const result = await deps.whatsappService.broadcast(targets, message, file, isGroup, delay);
        return reply.code(201).send(successEnvelope('Broadcast selesai.', result));
      },
    );
  };
}

/** Isi form kirim/broadcast: field teks + satu berkas opsional. */
interface SendForm {
  fields: Map<string, string>;
  file?: WhatsappFile;
}

/** Membaca body multipart menjadi field teks + buffer berkas. */
async function readSendForm(request: {
  parts: () => AsyncIterable<{
    type: string;
    fieldname: string;
    value?: unknown;
    mimetype?: string;
    filename?: string;
    toBuffer?: () => Promise<Buffer>;
  }>;
}): Promise<SendForm> {
  const fields = new Map<string, string>();
  let file: WhatsappFile | undefined;
  try {
    for await (const part of request.parts()) {
      if (part.type === 'file' && (part.fieldname === 'file' || part.fieldname === 'media')) {
        if (!part.toBuffer) {
          continue;
        }
        file = {
          mimetype: part.mimetype ?? 'application/octet-stream',
          originalname: part.filename ?? 'file',
          buffer: await part.toBuffer(),
        };
      } else if (part.type === 'field') {
        fields.set(part.fieldname, String(part.value ?? ''));
      }
    }
  } catch {
    throw new BadRequestError('Kirim sebagai multipart/form-data.');
  }
  return { fields, file };
}
