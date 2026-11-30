import { isStaffMember } from '../../shared/access.js';
import { periodLabelId, toJakartaDateString, toJakartaPeriod } from '../../shared/dates.js';
import type { Pagination } from '../../shared/envelope.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { paginate } from '../../shared/pagination.js';
import type { AuditLogService } from '../audit-logs/audit-logs.service.js';
import type {
  CommissionItemBody,
  CommissionSummaryBody,
  CreateDisputeInput,
  DisputeBody,
  ListCommissionItemsQuery,
  ListDisputesQuery,
  ListPayoutsQuery,
  PayoutBody,
  PayoutDetailQuery,
} from './commissions.schemas.js';
import type {
  CommissionDispute,
  CommissionItem,
  CommissionRepository,
  PayoutListRow,
} from './commissions.repository.js';

/** Hasil daftar rincian beserta pagination untuk respons. */
export interface CommissionItemListResult {
  items: CommissionItemBody[];
  pagination: Pagination;
}

/** Hasil daftar payout beserta pagination untuk respons. */
export interface PayoutListResult {
  items: PayoutBody[];
  pagination: Pagination;
}

/** Hasil daftar sengketa beserta pagination untuk respons. */
export interface DisputeListResult {
  items: DisputeBody[];
  pagination: Pagination;
}

/** Hasil ajukan sengketa: tiket plus flag baru. */
export interface CreatedDisputeResult {
  dispute: DisputeBody;
  created: boolean;
}

/** Penonton: id user plus role dari token. */
export interface CommissionViewer {
  userId: string;
  roles: string[];
}

/** Menyamarkan nomor rekening: 4 depan + tengah + 3 belakang. */
export function maskAccountNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\D/g, '');
  if (digits.length <= 7) {
    return `${digits.slice(0, 2)}••••${digits.slice(-2)}`;
  }
  return `${digits.slice(0, 4)} •••• ${digits.slice(-3)}`;
}

/** Mengubah rincian database menjadi respons. */
export function toCommissionItemBody(item: CommissionItem): CommissionItemBody {
  return {
    commission_id: item.id,
    referenceNumber: item.referenceNumber,
    transactionType: item.transactionType,
    sourceLabel: item.sourceLabel,
    productName: item.productName,
    saleAmount: item.saleAmount,
    ratePercent: item.ratePercent,
    commissionAmount: item.commissionAmount,
    ruleVersion: item.ruleVersion,
    date: item.at.toISOString(),
    status: item.status as CommissionItemBody['status'],
    note: item.note,
    payoutId: item.payoutId,
  };
}

/** Mengubah payout database menjadi respons (rekening disamarkan). */
export function toPayoutBody(payout: PayoutListRow): PayoutBody {
  return {
    payout_id: payout.id,
    payoutNumber: payout.payoutNumber,
    periodLabel: payout.periodLabel,
    paidAt: payout.paidAt ? payout.paidAt.toISOString() : null,
    status: payout.status as PayoutBody['status'],
    grossAmount: payout.grossAmount,
    taxDeduction: payout.taxDeduction,
    adminFee: payout.adminFee,
    netAmount: payout.netAmount,
    bankName: payout.bankName,
    maskedAccount: maskAccountNumber(payout.accountNumber),
    accountHolder: payout.accountHolder,
    transferReference: payout.transferReference,
    itemsCount: payout.itemsCount,
    failedReason: payout.failedReason,
  };
}

/** Mengubah sengketa database menjadi respons. */
export function toDisputeBody(dispute: CommissionDispute): DisputeBody {
  return {
    dispute_id: dispute.id,
    ticketNumber: dispute.ticketNumber,
    saleReference: dispute.saleReference,
    category: dispute.category as DisputeBody['category'],
    description: dispute.description,
    expectedAmount: dispute.expectedAmount,
    status: dispute.status as DisputeBody['status'],
    createdAt: dispute.createdAt.toISOString(),
    adminNote: dispute.adminNote,
  };
}

/** Logika bisnis komisi: ringkasan, rincian, payout, sengketa. */
export class CommissionService {
  constructor(
    private readonly commissions: CommissionRepository,
    private readonly audit?: AuditLogService,
  ) {}

  /** Mengambil ringkasan kartu satu periode dalam cakupan. */
  async getSummary(
    viewer: CommissionViewer,
    period: string | undefined,
    salesId: string | undefined,
  ): Promise<CommissionSummaryBody> {
    const scopeSalesId = this.resolveScopeSalesId(viewer, salesId);
    const effectivePeriod = period ?? toJakartaPeriod(new Date());
    const [totals, nextPayoutDate] = await Promise.all([
      this.commissions.sumCommissionsByStatus(scopeSalesId, effectivePeriod),
      this.commissions.findNextPayoutDate(scopeSalesId),
    ]);
    return {
      period: effectivePeriod,
      periodLabel: periodLabelId(effectivePeriod),
      estimatedTotal: totals.estimated,
      approvedTotal: totals.approved,
      paidTotal: totals.paid,
      nextPayoutDate,
    };
  }

  /** Mengambil halaman rincian komisi dalam cakupan. */
  async listItems(
    query: ListCommissionItemsQuery,
    viewer: CommissionViewer,
  ): Promise<CommissionItemListResult> {
    const scopeSalesId = this.resolveScopeSalesId(viewer, query.salesId);
    const filters = { q: query.q, status: query.status, period: query.period };
    const total = await this.commissions.countCommissionItems(filters, scopeSalesId);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.commissions.listCommissionItems({
      ...filters,
      scopeSalesId,
      limit: query.per_page,
      offset,
    });
    return { items: rows.map(toCommissionItemBody), pagination };
  }

  /** Mengambil halaman payout dalam cakupan. */
  async listPayouts(query: ListPayoutsQuery, viewer: CommissionViewer): Promise<PayoutListResult> {
    const scopeSalesId = this.resolveScopeSalesId(viewer, query.salesId);
    const total = await this.commissions.countPayouts(query.status, scopeSalesId);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.commissions.listPayouts({
      status: query.status,
      scopeSalesId,
      limit: query.per_page,
      offset,
    });
    return { items: rows.map(toPayoutBody), pagination };
  }

  /** Mengambil detail payout beserta itemnya; di luar cakupan 404. */
  async getPayoutDetail(
    id: string,
    viewer: CommissionViewer,
    query: PayoutDetailQuery,
  ): Promise<PayoutBody & { items: CommissionItemBody[] }> {
    const payout = await this.commissions.findPayoutById(id);
    if (!payout) {
      throw new NotFoundError('Pencairan tidak ditemukan');
    }
    if (!isStaffMember(viewer.roles) && payout.salesId !== viewer.userId) {
      throw new NotFoundError('Pencairan tidak ditemukan');
    }
    const items =
      query.include === 'items' ? await this.commissions.listPayoutItems(id) : [];
    return {
      ...toPayoutBody(payout),
      items: items.map(toCommissionItemBody),
    };
  }

  /** Mengambil halaman sengketa dalam cakupan, terbaru dulu. */
  async listDisputes(query: ListDisputesQuery, viewer: CommissionViewer): Promise<DisputeListResult> {
    const scopeSalesId = this.resolveScopeSalesId(viewer, query.salesId);
    const total = await this.commissions.countDisputes(scopeSalesId);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.commissions.listDisputes({ scopeSalesId, limit: query.per_page, offset });
    return { items: rows.map(toDisputeBody), pagination };
  }

  /**
   * Mengajukan sengketa komisi: idempotent per clientRequestId, nomor
   * tiket berurutan per periode berjalan (zona Jakarta).
   */
  async createDispute(
    viewerUserId: string,
    input: CreateDisputeInput,
  ): Promise<CreatedDisputeResult> {
    const existing = await this.commissions.findDisputeByClientRequestId(input.clientRequestId);
    if (existing) {
      if (existing.salesId !== viewerUserId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return { dispute: toDisputeBody(existing), created: false };
    }
    const dispute = await this.commissions.createDispute({
      salesId: viewerUserId,
      clientRequestId: input.clientRequestId,
      category: input.category,
      saleReference: input.saleReference.trim(),
      description: input.description.trim(),
      expectedAmount: input.expectedAmount ?? null,
      periodTag: toJakartaDateString(new Date()).slice(0, 7).replace('-', ''),
    });
    await this.audit?.recordAction({
      userId: viewerUserId,
      roles: [],
      module: 'commissions',
      action: 'dispute.create',
      outcome: 'success',
      targetType: 'commission_dispute',
      targetId: dispute.id,
      meta: { category: input.category, saleReference: input.saleReference.trim() },
    });
    return { dispute: toDisputeBody(dispute), created: true };
  }

  /** Menyelesaikan cakupan sales; filter sales lain hanya untuk staf. */
  private resolveScopeSalesId(
    viewer: CommissionViewer,
    salesId: string | undefined,
  ): string | null {
    const staff = isStaffMember(viewer.roles);
    if (salesId && !staff && salesId !== viewer.userId) {
      throw new ForbiddenError('Filter sales lain hanya untuk staf.');
    }
    return staff ? (salesId ?? null) : viewer.userId;
  }
}
