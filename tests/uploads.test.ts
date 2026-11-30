import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import { buildTestApp, registerVerifiedUser } from './helpers.js';

let app: FastifyInstance;
let notifier: InMemoryWhatsappNotifier;
let token = '';

const headers = () => ({ authorization: `Bearer ${token}` });

/** Merakit body multipart mentah untuk app.inject. */
function buildMultipartBody(
  boundary: string,
  file: { field: string; filename: string; mimeType: string; content: Buffer } | null,
  fields: Record<string, string>,
): Buffer {
  const chunks: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  if (file) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.filename}"\r\n` +
          `Content-Type: ${file.mimeType}\r\n\r\n`,
      ),
    );
    chunks.push(file.content);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(chunks);
}

// PNG 1x1 piksel valid untuk upload tests.
const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

beforeAll(async () => {
  const ctx = await buildTestApp();
  app = ctx.app;
  notifier = ctx.notifier;

  const user = await registerVerifiedUser(app, notifier, {
    name: 'Sales Upload',
    email: 'upload@example.com',
    username: 'sales_upload',
    password: 'password123',
    phone: '0812-9300-0001',
  });
  token = user.token;
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/v1/uploads', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/uploads' });
    expect(res.statusCode).toBe(401);
  });

  it('menyimpan foto dan mengembalikan URL penuh', async () => {
    const boundary = '----batas-uji-foto';
    const payload = buildMultipartBody(
      boundary,
      { field: 'file', filename: 'bukti.png', mimeType: 'image/png', content: tinyPng },
      { folder: 'visits' },
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { url: string; folder: string; filename: string; mimeType: string; sizeBytes: number };
    };
    expect(body.data.folder).toBe('visits');
    expect(body.data.filename).toMatch(/\.png$/);
    expect(body.data.filename).not.toContain('bukti');
    expect(body.data.mimeType).toBe('image/png');
    expect(body.data.sizeBytes).toBe(tinyPng.length);
    expect(body.data.url).toMatch(/^http:\/\/localhost(:\d+)?\/uploads\/visits\//);

    // File yang diunggah bisa diunduh kembali lewat URL publiknya.
    const path = new URL(body.data.url).pathname;
    const served = await app.inject({ method: 'GET', url: path });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toContain('image/png');
  });

  it('menolak folder yang tidak dikenal', async () => {
    const boundary = '----batas-uji-folder';
    const payload = buildMultipartBody(
      boundary,
      { field: 'file', filename: 'bukti.png', mimeType: 'image/png', content: tinyPng },
      { folder: 'rahasia' },
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(400);
  });

  it('menolak tipe file yang tidak didukung', async () => {
    const boundary = '----batas-uji-tipe';
    const payload = buildMultipartBody(
      boundary,
      { field: 'file', filename: 'skrip.svg', mimeType: 'image/svg+xml', content: tinyPng },
      { folder: 'stores' },
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(400);
  });

  it('menolak video di folder khusus foto', async () => {
    const boundary = '----batas-uji-video';
    const payload = buildMultipartBody(
      boundary,
      { field: 'file', filename: 'klip.mp4', mimeType: 'video/mp4', content: tinyPng },
      { folder: 'kyc' },
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(400);
  });

  it('menerima video mp4 di folder online', async () => {
    const boundary = '----batas-uji-mp4';
    const payload = buildMultipartBody(
      boundary,
      { field: 'file', filename: 'klip.mp4', mimeType: 'video/mp4', content: tinyPng },
      { folder: 'online' },
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { filename: string } };
    expect(body.data.filename).toMatch(/\.mp4$/);
  });

  it('menerima foto HEIC dan video MOV ala aplikasi', async () => {
    const heicBoundary = '----batas-uji-heic';
    const heicPayload = buildMultipartBody(
      heicBoundary,
      { field: 'file', filename: 'foto.heic', mimeType: 'image/heic', content: tinyPng },
      { folder: 'visits' },
    );
    const movBoundary = '----batas-uji-mov';
    const movPayload = buildMultipartBody(
      movBoundary,
      { field: 'file', filename: 'klip.mov', mimeType: 'video/quicktime', content: tinyPng },
      { folder: 'online' },
    );
    const heic = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${heicBoundary}` },
      payload: heicPayload,
    });
    const mov = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${movBoundary}` },
      payload: movPayload,
    });

    expect(heic.statusCode).toBe(201);
    expect(mov.statusCode).toBe(201);
    const heicBody = heic.json() as { data: { filename: string } };
    const movBody = mov.json() as { data: { filename: string } };
    expect(heicBody.data.filename).toMatch(/\.heic$/);
    expect(movBody.data.filename).toMatch(/\.mov$/);
  });

  it('menolak foto di atas 5 MB', async () => {
    const boundary = '----batas-uji-besar';
    const payload = buildMultipartBody(
      boundary,
      {
        field: 'file',
        filename: 'besar.png',
        mimeType: 'image/png',
        content: Buffer.alloc(5 * 1024 * 1024 + 1),
      },
      { folder: 'sales' },
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(400);
  });

  it('menolak request tanpa file', async () => {
    const boundary = '----batas-uji-kosong';
    const payload = buildMultipartBody(boundary, null, { folder: 'stores' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });

    expect(res.statusCode).toBe(400);
  });
});
