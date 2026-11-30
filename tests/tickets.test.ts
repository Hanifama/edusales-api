import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryRoleRepository } from '../src/modules/auth/auth.repository.js';
import type { InMemoryTicketRepository } from '../src/modules/tickets/tickets.repository.js';
import {
  buildTicketTestContext,
  makeTicket,
  makeTicketMessage,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let ticketRepository: InMemoryTicketRepository;
let roleRepository: InMemoryRoleRepository;
let notifier: InMemoryWhatsappNotifier;
let salesAToken = '';
let salesBToken = '';
let adminToken = '';
let salesAId = '';
let salesBId = '';
let createdId = '';

const salesAHeaders = () => ({ authorization: `Bearer ${salesAToken}` });
const salesBHeaders = () => ({ authorization: `Bearer ${salesBToken}` });
const adminHeaders = () => ({ authorization: `Bearer ${adminToken}` });

async function loginAndGetToken(identifier: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier, password: 'password123' },
  });
  const body = res.json() as { data: { token: string } };
  return body.data.token;
}

beforeAll(async () => {
  const ctx = await buildTicketTestContext();
  app = ctx.app;
  ticketRepository = ctx.ticketRepository;
  roleRepository = ctx.roleRepository;
  notifier = ctx.notifier;

  const salesA = await registerVerifiedUser(app, notifier, {
    name: 'Sales Alfa',
    email: 'alfa@example.com',
    username: 'sales_alfa',
    password: 'password123',
    phone: '0812-9940-0001',
  });
  roleRepository.seedUserRole(salesA.userId, 'sales_fl');
  salesAToken = await loginAndGetToken('alfa@example.com');
  salesAId = salesA.userId;

  const salesB = await registerVerifiedUser(app, notifier, {
    name: 'Sales Beta',
    email: 'beta@example.com',
    username: 'sales_beta',
    password: 'password123',
    phone: '0812-9940-0002',
  });
  roleRepository.seedUserRole(salesB.userId, 'sales_fl');
  salesBToken = await loginAndGetToken('beta@example.com');
  salesBId = salesB.userId;

  const admin = await registerVerifiedUser(app, notifier, {
    name: 'Admin Tiket',
    email: 'admintiket@example.com',
    username: 'admin_tiket',
    password: 'password123',
    phone: '0812-9940-0003',
  });
  roleRepository.seedUserRole(admin.userId, 'mis_admin');
  adminToken = await loginAndGetToken('admintiket@example.com');

  ticketRepository.seedTicket(
    makeTicket(salesAId, {
      id: 'tkt-a1',
      ticketNumber: 'TKT-202611-001',
      clientRequestId: 'req-tkt-a1',
      status: 'in_progress',
    }),
    [makeTicketMessage({ id: 'msg-a1' })],
  );
  ticketRepository.seedTicket(
    makeTicket(salesAId, {
      id: 'tkt-a2',
      ticketNumber: 'TKT-202611-002',
      clientRequestId: 'req-tkt-a2',
      subject: 'Konfirmasi verifikasi rekening',
      category: 'account_kyc',
      status: 'waiting_reply',
    }),
    [],
  );
  ticketRepository.seedTicket(
    makeTicket(salesBId, {
      id: 'tkt-b1',
      ticketNumber: 'TKT-202611-003',
      clientRequestId: 'req-tkt-b1',
      status: 'submitted',
    }),
    [],
  );
});

afterAll(async () => {
  await app.close();
});

describe('POST /api/v1/tickets', () => {
  it('membuat tiket dengan nomor berurutan', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-tkt-baru-1',
        category: 'store_visit',
        subject: 'Toko baru terdeteksi duplikat',
        description: 'Toko cabang baru muncul peringatan mirip dengan toko utama saat diajukan.',
        attachmentUrl: 'http://localhost:3001/uploads/tickets/bukti.png',
        attachmentName: 'bukti.png',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: {
        ticket: {
          ticket_id: string;
          ticketNumber: string;
          status: string;
          attachmentName: string | null;
          messages: unknown[];
        };
        created: boolean;
      };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.ticket.ticketNumber).toMatch(/^TKT-\d{6}-\d{3}$/);
    expect(body.data.ticket.status).toBe('submitted');
    expect(body.data.ticket.attachmentName).toBe('bukti.png');
    expect(body.data.ticket.messages).toEqual([]);
    createdId = body.data.ticket.ticket_id;
  });

  it('menolak body yang tidak valid', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-tkt-gagal-1',
        category: 'other',
        subject: 'AB',
        description: 'pendek',
      },
    });

    expect(res.statusCode).toBe(400);
  });

  it('idempotent untuk clientRequestId yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets',
      headers: salesAHeaders(),
      payload: {
        clientRequestId: 'req-tkt-baru-1',
        category: 'store_visit',
        subject: 'Toko baru terdeteksi duplikat',
        description: 'Toko cabang baru muncul peringatan mirip dengan toko utama saat diajukan.',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { ticket: { ticket_id: string }; created: boolean } };
    expect(body.data.created).toBe(false);
    expect(body.data.ticket.ticket_id).toBe(createdId);
  });

  it('409 bila clientRequestId dipakai user lain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets',
      headers: salesBHeaders(),
      payload: {
        clientRequestId: 'req-tkt-baru-1',
        category: 'other',
        subject: 'Kendala lain milik beta',
        description: 'Penjelasan kendala yang cukup panjang untuk lolos.',
      },
    });

    expect(res.statusCode).toBe(409);
  });
});

describe('GET /api/v1/tickets', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/tickets' });
    expect(res.statusCode).toBe(401);
  });

  it('sales hanya melihat tiket miliknya sendiri', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { ticket_id: string; messageCount: number; description: string }[];
      pagination: { total_items: number };
    };
    expect(body.pagination.total_items).toBe(3);
    expect(body.data.map((item) => item.ticket_id)).not.toContain('tkt-b1');
    const withMessages = body.data.find((item) => item.ticket_id === 'tkt-a1');
    expect(withMessages?.messageCount).toBe(1);
    expect(withMessages?.description).toBe('Penjelasan kendala yang cukup panjang.');
  });

  it('staf melihat semua tiket', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets',
      headers: adminHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { pagination: { total_items: number } };
    expect(body.pagination.total_items).toBe(4);
  });

  it('menyaring q dan status', async () => {
    const byQuery = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets?q=rekening',
      headers: salesAHeaders(),
    });
    const byStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets?status=submitted',
      headers: salesAHeaders(),
    });

    const queryBody = byQuery.json() as { data: { ticket_id: string }[] };
    const statusBody = byStatus.json() as { data: { ticket_id: string }[] };
    expect(queryBody.data.map((item) => item.ticket_id)).toEqual(['tkt-a2']);
    expect(statusBody.data.map((item) => item.ticket_id)).toEqual([createdId]);
  });

  it('filter salesId hanya untuk staf', async () => {
    const staff = await app.inject({
      method: 'GET',
      url: `/api/v1/tickets?salesId=${salesBId}`,
      headers: adminHeaders(),
    });
    const forbidden = await app.inject({
      method: 'GET',
      url: `/api/v1/tickets?salesId=${salesBId}`,
      headers: salesAHeaders(),
    });

    expect(staff.statusCode).toBe(200);
    const staffBody = staff.json() as { data: { ticket_id: string }[] };
    expect(staffBody.data.map((item) => item.ticket_id)).toEqual(['tkt-b1']);
    expect(forbidden.statusCode).toBe(403);
  });
});

describe('GET /api/v1/tickets/:id', () => {
  it('mengembalikan detail dengan pesan', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets/tkt-a1',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { ticketNumber: string; messages: { sender: string }[] };
    };
    expect(body.data.ticketNumber).toBe('TKT-202611-001');
    expect(body.data.messages.map((item) => item.sender)).toEqual(['support']);
  });

  it('bisa dibuka lewat nomor tiket', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets/TKT-202611-002',
      headers: salesAHeaders(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { ticket_id: string } };
    expect(body.data.ticket_id).toBe('tkt-a2');
  });

  it('404 untuk tiket milik sales lain, kecuali staf', async () => {
    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets/tkt-b1',
      headers: salesAHeaders(),
    });
    const staff = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets/tkt-b1',
      headers: adminHeaders(),
    });

    expect(forbidden.statusCode).toBe(404);
    expect(staff.statusCode).toBe(200);
  });
});

describe('POST /api/v1/tickets/:id/replies', () => {
  it('sales membalas sebagai sales', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets/tkt-a2/replies',
      headers: salesAHeaders(),
      payload: { message: 'Ya, nama di buku tabungan sama persis dengan KTP.' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { sender: string; senderName: string } };
    expect(body.data.sender).toBe('sales');
    expect(body.data.senderName).toBe('Sales Alfa');

    const detail = await app.inject({
      method: 'GET',
      url: '/api/v1/tickets/tkt-a2',
      headers: salesAHeaders(),
    });
    const detailBody = detail.json() as { data: { status: string; messages: unknown[] } };
    expect(detailBody.data.status).toBe('in_progress');
    expect(detailBody.data.messages).toHaveLength(1);
  });

  it('staf membalas sebagai support', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/tickets/${createdId}/replies`,
      headers: adminHeaders(),
      payload: { message: 'Terima kasih, pengajuan cabang sedang kami periksa.' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { data: { sender: string; senderName: string } };
    expect(body.data.sender).toBe('support');
    expect(body.data.senderName).toBe('Tim Support');
  });

  it('404 untuk tiket milik sales lain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets/tkt-b1/replies',
      headers: salesAHeaders(),
      payload: { message: 'Balasan liar.' },
    });

    expect(res.statusCode).toBe(404);
  });

  it('menolak pesan kosong', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets/tkt-a1/replies',
      headers: salesAHeaders(),
      payload: { message: '' },
    });

    expect(res.statusCode).toBe(400);
  });
});
