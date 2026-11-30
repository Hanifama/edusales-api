import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { ConflictError } from '../../shared/errors.js';

/** Tiket bantuan apa adanya dari database. */
export interface SupportTicket {
  id: string;
  ticketNumber: string;
  salesId: string;
  clientRequestId: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Baris daftar tiket: tiket + hitungan pesan. */
export interface TicketListRow extends SupportTicket {
  messageCount: number;
}

/** Satu pesan dalam tiket. */
export interface TicketMessage {
  id: string;
  sender: string;
  senderName: string;
  message: string;
  createdAt: Date;
}

/** Filter daftar tiket. */
export interface TicketFilters {
  q?: string;
  status?: string;
}

/** Input daftar tiket plus cakupan dan jendela halaman. */
export interface ListTicketsInput extends TicketFilters {
  /** Id sales pembatas; null berarti semua tiket (staf). */
  scopeSalesId: string | null;
  limit: number;
  offset: number;
}

/** Data untuk membuat tiket baru. */
export interface CreateTicketRecord {
  salesId: string;
  clientRequestId: string;
  category: string;
  subject: string;
  description: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  periodTag: string;
}

/** Kontrak penyimpanan tiket bantuan. */
export interface TicketRepository {
  /** Mengambil tiket berdasarkan id ATAU nomor tiket, null bila tidak ada. */
  findTicketByIdOrNumber(idOrNumber: string): Promise<SupportTicket | null>;
  /** Mengambil tiket berdasarkan idempotency key, null bila belum pernah. */
  findTicketByClientRequestId(clientRequestId: string): Promise<SupportTicket | null>;
  /** Menghitung total tiket yang cocok dengan filter dan cakupan. */
  countTickets(filters: TicketFilters, scopeSalesId: string | null): Promise<number>;
  /** Mengambil halaman tiket yang cocok dengan filter dan cakupan. */
  listTickets(input: ListTicketsInput): Promise<TicketListRow[]>;
  /** Mengambil pesan satu tiket terurut menaik. */
  listMessages(ticketId: string): Promise<TicketMessage[]>;
  /** Menyimpan tiket baru dengan nomor berurutan per periode. */
  createTicketFull(input: CreateTicketRecord): Promise<SupportTicket>;
  /** Menambah pesan sekaligus memperbarui status dan updated_at. */
  appendMessage(
    ticketId: string,
    sender: string,
    senderName: string,
    message: string,
    nextStatus: string,
  ): Promise<TicketMessage>;
}

/** Cakupan + filter untuk satu tiket (dipakai implementasi memori). */
function matchesTicketFilters(
  ticket: SupportTicket,
  filters: TicketFilters,
  scopeSalesId: string | null,
): boolean {
  if (scopeSalesId && ticket.salesId !== scopeSalesId) {
    return false;
  }
  if (filters.status && filters.status !== 'all' && ticket.status !== filters.status) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const hit = [ticket.ticketNumber, ticket.subject, ticket.description]
      .join(' ')
      .toLowerCase()
      .includes(q);
    if (!hit) {
      return false;
    }
  }
  return true;
}

/** Penyimpanan tiket di memori untuk tests. */
export class InMemoryTicketRepository implements TicketRepository {
  private readonly ticketsById = new Map<string, SupportTicket>();
  private readonly messagesByTicketId = new Map<string, TicketMessage[]>();
  private readonly idsByClientRequestId = new Map<string, string>();
  private readonly ticketSeqByPeriod = new Map<string, number>();

  /** Menanam tiket untuk kebutuhan tests. */
  seedTicket(ticket: SupportTicket, messages: TicketMessage[] = []): void {
    this.ticketsById.set(ticket.id, ticket);
    this.messagesByTicketId.set(ticket.id, messages);
    this.idsByClientRequestId.set(ticket.clientRequestId, ticket.id);
  }

  /** Mengambil tiket dari Map berdasarkan id atau nomor. */
  async findTicketByIdOrNumber(idOrNumber: string): Promise<SupportTicket | null> {
    const byId = this.ticketsById.get(idOrNumber);
    if (byId) {
      return byId;
    }
    for (const ticket of this.ticketsById.values()) {
      if (ticket.ticketNumber === idOrNumber) {
        return ticket;
      }
    }
    return null;
  }

  /** Mengambil tiket dari Map berdasarkan idempotency key. */
  async findTicketByClientRequestId(clientRequestId: string): Promise<SupportTicket | null> {
    const id = this.idsByClientRequestId.get(clientRequestId);
    if (!id) return null;
    return this.ticketsById.get(id) ?? null;
  }

  /** Menghitung tiket yang cocok dari Map. */
  async countTickets(filters: TicketFilters, scopeSalesId: string | null): Promise<number> {
    return [...this.ticketsById.values()].filter((ticket) =>
      matchesTicketFilters(ticket, filters, scopeSalesId),
    ).length;
  }

  /** Mengambil halaman tiket yang cocok dari Map. */
  async listTickets(input: ListTicketsInput): Promise<TicketListRow[]> {
    const filtered = [...this.ticketsById.values()]
      .filter((ticket) => matchesTicketFilters(ticket, input, input.scopeSalesId))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
    return filtered.slice(input.offset, input.offset + input.limit).map((ticket) => ({
      ...ticket,
      messageCount: (this.messagesByTicketId.get(ticket.id) ?? []).length,
    }));
  }

  /** Mengambil pesan dari Map terurut menaik. */
  async listMessages(ticketId: string): Promise<TicketMessage[]> {
    return [...(this.messagesByTicketId.get(ticketId) ?? [])].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
    );
  }

  /** Menyimpan tiket baru dengan nomor berurutan. */
  async createTicketFull(input: CreateTicketRecord): Promise<SupportTicket> {
    if (this.idsByClientRequestId.has(input.clientRequestId)) {
      throw new ConflictError('Tiket sudah pernah dibuat');
    }
    const seq = (this.ticketSeqByPeriod.get(input.periodTag) ?? 0) + 1;
    this.ticketSeqByPeriod.set(input.periodTag, seq);
    const now = new Date();
    const ticket: SupportTicket = {
      id: randomUUID(),
      ticketNumber: `TKT-${input.periodTag}-${String(seq).padStart(3, '0')}`,
      salesId: input.salesId,
      clientRequestId: input.clientRequestId,
      category: input.category,
      subject: input.subject,
      description: input.description,
      status: 'submitted',
      attachmentUrl: input.attachmentUrl,
      attachmentName: input.attachmentName,
      createdAt: now,
      updatedAt: now,
    };
    this.ticketsById.set(ticket.id, ticket);
    this.messagesByTicketId.set(ticket.id, []);
    this.idsByClientRequestId.set(ticket.clientRequestId, ticket.id);
    return ticket;
  }

  /** Menambah pesan di Map sekaligus memperbarui status. */
  async appendMessage(
    ticketId: string,
    sender: string,
    senderName: string,
    message: string,
    nextStatus: string,
  ): Promise<TicketMessage> {
    const ticket = this.ticketsById.get(ticketId);
    if (!ticket) {
      throw new ConflictError('Tiket tidak ditemukan');
    }
    const row: TicketMessage = {
      id: randomUUID(),
      sender,
      senderName,
      message,
      createdAt: new Date(),
    };
    const list = this.messagesByTicketId.get(ticketId) ?? [];
    list.push(row);
    this.messagesByTicketId.set(ticketId, list);
    ticket.status = nextStatus;
    ticket.updatedAt = new Date();
    return row;
  }
}

/** Baris mentah tabel tickets dari driver pg. */
interface TicketRow {
  ticket_id: string;
  ticket_number: string;
  sales_id: string;
  client_request_id: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  attachment_url: string | null;
  attachment_name: string | null;
  created_at: Date;
  updated_at: Date;
}

/** Memetakan baris database menjadi SupportTicket. */
function toTicket(row: TicketRow): SupportTicket {
  return {
    id: row.ticket_id,
    ticketNumber: row.ticket_number,
    salesId: row.sales_id,
    clientRequestId: row.client_request_id,
    category: row.category,
    subject: row.subject,
    description: row.description,
    status: row.status,
    attachmentUrl: row.attachment_url,
    attachmentName: row.attachment_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Kolom standar tabel tickets. */
const SELECT_TICKET = `SELECT ticket_id, ticket_number, sales_id, client_request_id,
  category, subject, description, status, attachment_url, attachment_name,
  created_at, updated_at FROM tickets`;

/** Klausa WHERE daftar tiket; urutan parameter mengikuti argumen. */
function ticketFilterWhere(
  filters: TicketFilters,
  scopeSalesId: string | null,
  startAt: number,
): { text: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];
  // Nomor placeholder diambil SEBELUM push agar $1 merujuk values[0].
  const next = (): string => `$${startAt + values.length}`;
  if (scopeSalesId) {
    const param = next();
    values.push(scopeSalesId);
    conditions.push(`sales_id = ${param}`);
  }
  if (filters.status && filters.status !== 'all') {
    const param = next();
    values.push(filters.status);
    conditions.push(`status = ${param}`);
  }
  const q = filters.q?.trim();
  if (q) {
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const pattern = next();
    values.push(`%${escaped}%`);
    conditions.push(
      `(ticket_number ILIKE ${pattern} OR subject ILIKE ${pattern} OR description ILIKE ${pattern})`,
    );
  }
  return { text: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', values };
}

/** Penyimpanan tiket di PostgreSQL memakai pool pg. */
export class PgTicketRepository implements TicketRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil tiket di Postgres berdasarkan id atau nomor. */
  async findTicketByIdOrNumber(idOrNumber: string): Promise<SupportTicket | null> {
    const { rows } = await this.pool.query<TicketRow>(
      `${SELECT_TICKET} WHERE ticket_id = $1 OR ticket_number = $1 LIMIT 1`,
      [idOrNumber],
    );
    const row = rows[0];
    return row ? toTicket(row) : null;
  }

  /** Mengambil tiket di Postgres berdasarkan idempotency key. */
  async findTicketByClientRequestId(clientRequestId: string): Promise<SupportTicket | null> {
    const { rows } = await this.pool.query<TicketRow>(
      `${SELECT_TICKET} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toTicket(row) : null;
  }

  /** Menghitung tiket yang cocok di Postgres. */
  async countTickets(filters: TicketFilters, scopeSalesId: string | null): Promise<number> {
    const where = ticketFilterWhere(filters, scopeSalesId, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM tickets ${where.text}`,
      where.values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman tiket di Postgres beserta hitungan pesannya. */
  async listTickets(input: ListTicketsInput): Promise<TicketListRow[]> {
    const where = ticketFilterWhere(input, input.scopeSalesId, 1);
    const values = [...where.values, input.limit, input.offset];
    const limitParam = where.values.length + 1;
    const offsetParam = where.values.length + 2;
    const { rows } = await this.pool.query<TicketRow & { message_count: string }>(
      `SELECT t.ticket_id, t.ticket_number, t.sales_id, t.client_request_id,
         t.category, t.subject, t.description, t.status, t.attachment_url,
         t.attachment_name, t.created_at, t.updated_at,
         (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.ticket_id) AS message_count
       FROM tickets t ${where.text} ORDER BY t.created_at DESC, t.ticket_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map((row) => ({ ...toTicket(row), messageCount: Number(row.message_count) }));
  }

  /** Mengambil pesan di Postgres terurut menaik. */
  async listMessages(ticketId: string): Promise<TicketMessage[]> {
    const { rows } = await this.pool.query<{
      message_id: string;
      sender: string;
      sender_name: string;
      message: string;
      created_at: Date;
    }>(
      `SELECT message_id, sender, sender_name, message, created_at
       FROM ticket_messages WHERE ticket_id = $1 ORDER BY created_at ASC`,
      [ticketId],
    );
    return rows.map((row) => ({
      id: row.message_id,
      sender: row.sender,
      senderName: row.sender_name,
      message: row.message,
      createdAt: row.created_at,
    }));
  }

  /**
   * Menyimpan tiket dengan nomor atomik: counter per periode naik via
   * upsert dalam transaksi yang sama dengan insert tiket.
   */
  async createTicketFull(input: CreateTicketRecord): Promise<SupportTicket> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: seqRows } = await client.query<{ last_seq: number }>(
        `INSERT INTO ticket_counters (period, last_seq) VALUES ($1, 1)
         ON CONFLICT (period) DO UPDATE SET last_seq = ticket_counters.last_seq + 1
         RETURNING last_seq`,
        [input.periodTag],
      );
      const seq = seqRows[0]?.last_seq ?? 1;
      const ticketNumber = `TKT-${input.periodTag}-${String(seq).padStart(3, '0')}`;
      const { rows } = await client.query<TicketRow>(
        `INSERT INTO tickets (ticket_id, ticket_number, sales_id, client_request_id,
           category, subject, description, status, attachment_url, attachment_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'submitted', $8, $9)
         RETURNING ticket_id, ticket_number, sales_id, client_request_id,
           category, subject, description, status, attachment_url, attachment_name,
           created_at, updated_at`,
        [
          randomUUID(),
          ticketNumber,
          input.salesId,
          input.clientRequestId,
          input.category,
          input.subject,
          input.description,
          input.attachmentUrl,
          input.attachmentName,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan tiket');
      }
      await client.query('COMMIT');
      return toTicket(row);
    } catch (err) {
      await client.query('ROLLBACK');
      // 23505 = clientRequestId dipakai request lain yang balapan.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Tiket sudah pernah dibuat');
      }
      throw err;
    } finally {
      client.release();
    }
  }

  /** Menambah pesan sekaligus memperbarui status di Postgres. */
  async appendMessage(
    ticketId: string,
    sender: string,
    senderName: string,
    message: string,
    nextStatus: string,
  ): Promise<TicketMessage> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{
        message_id: string;
        sender: string;
        sender_name: string;
        message: string;
        created_at: Date;
      }>(
        `INSERT INTO ticket_messages (message_id, ticket_id, sender, sender_name, message)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING message_id, sender, sender_name, message, created_at`,
        [randomUUID(), ticketId, sender, senderName, message],
      );
      await client.query(
        'UPDATE tickets SET status = $1, updated_at = now() WHERE ticket_id = $2',
        [nextStatus, ticketId],
      );
      await client.query('COMMIT');
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan pesan');
      }
      return {
        id: row.message_id,
        sender: row.sender,
        senderName: row.sender_name,
        message: row.message,
        createdAt: row.created_at,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
