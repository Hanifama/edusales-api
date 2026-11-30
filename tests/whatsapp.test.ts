import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { renderPairingPage } from '../src/modules/whatsapp/whatsapp.pairing.js';
import { buildTestApp } from './helpers.js';
import { testEnv } from './helpers.js';

let app: FastifyInstance;

beforeAll(async () => {
  const ctx = await buildTestApp();
  app = ctx.app;
});

afterAll(async () => {
  await app.close();
});

const keyHeaders = () => ({ 'x-notif-key': testEnv.NOTIF_KEY });

/** Menyusun body multipart untuk endpoint kirim WA. */
function buildWaForm(
  boundary: string,
  fields: Record<string, string>,
  file?: { filename: string; mimeType: string; content: Buffer },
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
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.filename}"\r\n` +
          `Content-Type: ${file.mimeType}\r\n\r\n`,
      ),
    );
    chunks.push(file.content);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(chunks);
}

describe('Rute WhatsApp', () => {
  it('menolak tanpa kunci dan kunci salah', async () => {
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/whatsapp/status' });
    const wrong = await app.inject({
      method: 'GET',
      url: '/api/v1/whatsapp/status',
      headers: { 'x-notif-key': 'salah' },
    });

    expect(anonymous.statusCode).toBe(401);
    expect(wrong.statusCode).toBe(401);
  });

  it('status melaporkan belum terhubung saat soket mati', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/whatsapp/status',
      headers: keyHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { connected: boolean } };
    expect(body.data.connected).toBe(false);
  });

  it('QR 404 saat belum ada', async () => {
    const qr = await app.inject({
      method: 'GET',
      url: '/api/v1/whatsapp/qr',
      headers: keyHeaders(),
    });
    const image = await app.inject({
      method: 'GET',
      url: '/api/v1/whatsapp/qr-image',
      headers: keyHeaders(),
    });

    expect(qr.statusCode).toBe(404);
    expect(image.statusCode).toBe(404);
  });

  it('grup dan kirim 503 saat WA belum terhubung', async () => {
    const boundary = '----batas-uji-wa';
    const groups = await app.inject({
      method: 'GET',
      url: '/api/v1/whatsapp/groups',
      headers: keyHeaders(),
    });
    const send = await app.inject({
      method: 'POST',
      url: '/api/v1/whatsapp/send',
      headers: { ...keyHeaders(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: buildWaForm(boundary, { to: '628120000001', message: 'Halo' }),
    });

    expect(groups.statusCode).toBe(503);
    expect(groups.json()).toMatchObject({ code: 'WA_NOT_CONNECTED' });
    expect(send.statusCode).toBe(503);
    expect(send.json()).toMatchObject({ code: 'WA_NOT_CONNECTED' });
  });

  it('validasi form send dan broadcast sebelum koneksi', async () => {
    const boundary = '----batas-uji-wa-validasi';
    const noTarget = await app.inject({
      method: 'POST',
      url: '/api/v1/whatsapp/send',
      headers: { ...keyHeaders(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: buildWaForm(boundary, { message: 'Tanpa tujuan' }),
    });
    const noTargets = await app.inject({
      method: 'POST',
      url: '/api/v1/whatsapp/broadcast',
      headers: { ...keyHeaders(), 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: buildWaForm(boundary, { message: 'Tanpa target' }),
    });

    expect(noTarget.statusCode).toBe(400);
    expect(noTargets.statusCode).toBe(400);
  });
});

describe('Halaman pairing WhatsApp', () => {
  it('GET /pairing publik tanpa kunci, HTML status tunggu QR', async () => {
    const res = await app.inject({ method: 'GET', url: '/pairing' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toContain('Hubungkan');
    expect(res.body).toContain('Menunggu QR Code');
    expect(res.body).toContain('http-equiv="refresh"');
  });

  it('render status QR siap pindai memuat gambar + panduan', () => {
    const html = renderPairingPage({
      title: 'WhatsApp Bot - Connect',
      connected: false,
      qrImage: 'data:image/png;base64,iVBORw0KGgo=',
      refreshSeconds: 10,
    });

    expect(html).toContain('<img src="data:image/png;base64,iVBORw0KGgo="');
    expect(html).toContain('Menunggu Scan');
    expect(html).toContain('Perangkat Tertaut');
    expect(html).toContain('content="10"');
  });

  it('render status konek memuat badge + tautan dokumentasi', () => {
    const html = renderPairingPage({
      title: 'WhatsApp - Connected',
      connected: true,
      connectedSince: '1 Januari 2026',
    });

    expect(html).toContain('Terhubung');
    expect(html).toContain('Connected');
    expect(html).toContain('1 Januari 2026');
    expect(html).toContain('href="/docs"');
    expect(html).not.toContain('http-equiv="refresh"');
  });
});
