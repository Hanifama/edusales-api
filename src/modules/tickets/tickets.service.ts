import { isStaffMember } from '../../shared/access.js';
import { toJakartaDateString } from '../../shared/dates.js';
import type { Pagination } from '../../shared/envelope.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { paginate } from '../../shared/pagination.js';
import type { AuthUserRepository } from '../auth/auth.repository.js';
import type {
  CreateTicketInput,
  ListTicketsQuery,
  TicketDetailBody,
  TicketReplyInput,
} from './tickets.schemas.js';
import type {
  SupportTicket,
  TicketListRow,
  TicketMessage,
  TicketRepository,
} from './tickets.repository.js';

/** Hasil daftar tiket beserta pagination untuk respons. */
export interface TicketListResult {
  items: TicketDetailBody[];
  pagination: Pagination;
}

/** Hasil buat tiket: detail plus flag baru. */
export interface CreatedTicketResult {
  ticket: TicketDetailBody;
  created: boolean;
}

/** Penonton daftar: id user plus role dari token. */
export interface TicketViewer {
  userId: string;
  roles: string[];
}

/** Mengubah tiket database menjadi ringkasan respons. */
export function toTicketSummaryBody(row: TicketListRow): {
  ticket_id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  category: TicketDetailBody['category'];
  status: TicketDetailBody['status'];
  createdAt: string;
  updatedAt: string;
  messageCount: number;
} {
  return {
    ticket_id: row.id,
    ticketNumber: row.ticketNumber,
    subject: row.subject,
    description: row.description,
    category: row.category as TicketDetailBody['category'],
    status: row.status as TicketDetailBody['status'],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    messageCount: row.messageCount,
  };
}

/** Mengubah pesan database menjadi respons. */
export function toTicketMessageBody(message: TicketMessage): TicketDetailBody['messages'][number] {
  return {
    id: message.id,
    sender: message.sender as 'sales' | 'support',
    senderName: message.senderName,
    message: message.message,
    createdAt: message.createdAt.toISOString(),
  };
}

/** Logika bisnis tiket bantuan: daftar, buat, detail, balas. */
export class TicketService {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly users: AuthUserRepository,
  ) {}

  /** Mengambil halaman tiket dalam cakupan penonton. */
  async listTickets(query: ListTicketsQuery, viewer: TicketViewer): Promise<{
    items: ReturnType<typeof toTicketSummaryBody>[];
    pagination: Pagination;
  }> {
    const staff = isStaffMember(viewer.roles);
    if (query.salesId && !staff && query.salesId !== viewer.userId) {
      throw new ForbiddenError('Filter sales lain hanya untuk staf.');
    }
    const scopeSalesId = staff ? (query.salesId ?? null) : viewer.userId;
    const filters = { q: query.q, status: query.status };
    const total = await this.tickets.countTickets(filters, scopeSalesId);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.tickets.listTickets({
      ...filters,
      scopeSalesId,
      limit: query.per_page,
      offset,
    });
    return { items: rows.map(toTicketSummaryBody), pagination };
  }

  /** Mengambil detail tiket + pesan; di luar cakupan dibalas 404. */
  async getTicketDetail(idOrNumber: string, viewer: TicketViewer): Promise<TicketDetailBody> {
    const ticket = await this.findScopedTicket(idOrNumber, viewer);
    if (!ticket) {
      throw new NotFoundError('Tiket tidak ditemukan');
    }
    return this.buildTicketDetail(ticket);
  }

  /**
   * Membuat tiket baru: idempotent per clientRequestId, nomor tiket
   * TKT-YYYYMM-XXX berurutan per periode berjalan (zona Jakarta).
   */
  async createTicket(
    viewerUserId: string,
    input: CreateTicketInput,
  ): Promise<CreatedTicketResult> {
    const existing = await this.tickets.findTicketByClientRequestId(input.clientRequestId);
    if (existing) {
      if (existing.salesId !== viewerUserId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return { ticket: await this.buildTicketDetail(existing), created: false };
    }
    const ticket = await this.tickets.createTicketFull({
      salesId: viewerUserId,
      clientRequestId: input.clientRequestId,
      category: input.category,
      subject: input.subject.trim(),
      description: input.description.trim(),
      attachmentUrl: input.attachmentUrl?.trim() || null,
      attachmentName: input.attachmentName?.trim() || attachmentFileName(input.attachmentUrl),
      periodTag: toJakartaDateString(new Date()).slice(0, 7).replace('-', ''),
    });
    return { ticket: await this.buildTicketDetail(ticket), created: true };
  }

  /**
   * Mengirim balasan ke tiket: sales dan staf support lewat endpoint
   * yang sama (pengirim dari role). Tiket tertutup ditolak; balasan
   * sales membuka ulang tiket selesai; balasan support meminta balasan.
   */
  async replyToTicket(
    viewerUserId: string,
    viewer: TicketViewer,
    idOrNumber: string,
    input: TicketReplyInput,
  ): Promise<TicketDetailBody['messages'][number]> {
    const ticket = await this.findScopedTicket(idOrNumber, viewer);
    if (!ticket) {
      throw new NotFoundError('Tiket tidak ditemukan');
    }
    if (ticket.status === 'closed') {
      throw new ConflictError('Tiket sudah ditutup');
    }
    const staff = isStaffMember(viewer.roles);
    const sender = staff ? 'support' : 'sales';
    const senderName = await this.resolveSenderName(viewerUserId, staff);
    const nextStatus = staff
      ? 'waiting_reply'
      : ticket.status === 'resolved'
        ? 'in_progress'
        : ticket.status === 'waiting_reply'
          ? 'in_progress'
          : ticket.status;
    const message = await this.tickets.appendMessage(
      ticket.id,
      sender,
      senderName,
      input.message.trim(),
      nextStatus,
    );
    return toTicketMessageBody(message);
  }

  /** Mengambil tiket bila ada dan berada dalam cakupan penonton. */
  private async findScopedTicket(
    idOrNumber: string,
    viewer: TicketViewer,
  ): Promise<SupportTicket | null> {
    const ticket = await this.tickets.findTicketByIdOrNumber(idOrNumber);
    if (!ticket) {
      return null;
    }
    if (!isStaffMember(viewer.roles) && ticket.salesId !== viewer.userId) {
      return null;
    }
    return ticket;
  }

  /** Nama pengirim balasan: nama user, atau Tim Support untuk staf. */
  private async resolveSenderName(viewerUserId: string, staff: boolean): Promise<string> {
    if (staff) {
      return 'Tim Support';
    }
    const user = await this.users.findById(viewerUserId);
    return user?.name ?? 'Sales';
  }

  /** Merakit respons detail lengkap dengan riwayat pesan. */
  private async buildTicketDetail(ticket: SupportTicket): Promise<TicketDetailBody> {
    const messages = await this.tickets.listMessages(ticket.id);
    return {
      ticket_id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      subject: ticket.subject,
      category: ticket.category as TicketDetailBody['category'],
      status: ticket.status as TicketDetailBody['status'],
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
      messageCount: messages.length,
      description: ticket.description,
      attachmentName: ticket.attachmentName,
      attachmentUrl: ticket.attachmentUrl,
      messages: messages.map(toTicketMessageBody),
    };
  }
}

/** Nama file dari URL lampiran bila nama tidak dikirim eksplisit. */
function attachmentFileName(attachmentUrl: string | undefined): string | null {
  if (!attachmentUrl) {
    return null;
  }
  try {
    const pathname = new URL(attachmentUrl).pathname;
    const base = pathname.slice(pathname.lastIndexOf('/') + 1);
    return base || null;
  } catch {
    return null;
  }
}
