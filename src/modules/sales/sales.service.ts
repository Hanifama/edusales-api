import { isStaffMember } from '../../shared/access.js';
import type { Pagination } from '../../shared/envelope.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { paginate } from '../../shared/pagination.js';
import type { AuditLogService } from '../audit-logs/audit-logs.service.js';
import type { AuthUserRepository } from '../auth/auth.repository.js';
import type { CatalogRepository } from '../catalog/catalog.repository.js';
import type { StoreRepository } from '../stores/stores.repository.js';
import type { VisitRepository } from '../visits/visits.repository.js';
import type {
  CancellationRequestInput,
  CorrectionRequestInput,
  CreateSaleInput,
  ListSalesQuery,
  SaleDetailBody,
  SaleSummaryBody,
} from './sales.schemas.js';
import type {
  Sale,
  SaleEvent,
  SaleItem,
  SaleListRow,
  SaleRepository,
  SaleRequest,
} from './sales.repository.js';

/** Hasil daftar penjualan beserta pagination untuk respons. */
export interface SaleListResult {
  items: SaleSummaryBody[];
  validatedTotal: number;
  pagination: Pagination;
}

/** Hasil catat penjualan: detail, flag baru, peringatan nota ganda. */
export interface CreatedSaleResult {
  sale: SaleDetailBody;
  created: boolean;
  duplicateReference: boolean;
}

/** Hasil ajukan koreksi/pembatalan: pengajuan plus flag baru. */
export interface CreatedSaleRequestResult {
  request: {
    request_id: string;
    saleId: string;
    kind: 'correction' | 'cancellation';
    type: 'correction' | 'cancellation';
    sections: string[];
    proposed: string | null;
    reason: string;
    evidence: string[];
    status: string;
    requestedAt: string;
  };
  created: boolean;
}

/** Penonton daftar: id user plus role dari token. */
export interface SaleViewer {
  userId: string;
  roles: string[];
}

/** Jumlah hari per periode tanggal daftar penjualan. */
const PERIOD_DAYS: Record<string, number | null> = { all: null, '7d': 7, '30d': 30 };

/** Menghitung total satu baris: jumlah*harga-diskon. */
export function lineTotalOf(item: { quantity: number; price: number; discount: number }): number {
  return item.quantity * item.price - item.discount;
}

/** Mengubah baris daftar menjadi ringkasan kartu riwayat. */
export function toSaleSummaryBody(row: SaleListRow): SaleSummaryBody {
  return {
    sale_id: row.id,
    reference: row.reference,
    storeId: row.storeId,
    customerName: row.customerName,
    at: row.at.toISOString(),
    total: row.total,
    status: row.status as SaleSummaryBody['status'],
    source: row.source as SaleSummaryBody['source'],
    activityId: row.activityId,
    evidenceCount: row.evidenceCount,
    version: row.version,
    itemCount: row.itemCount,
    reason: row.reason,
  };
}

/** Mengubah baris produk database menjadi item respons. */
export function toSaleItemBody(item: SaleItem): SaleDetailBody['items'][number] {
  return {
    productId: item.productId,
    name: item.name,
    unit: item.unit,
    quantity: item.quantity,
    price: item.price,
    discount: item.discount,
    lineTotal: lineTotalOf(item),
  };
}

/** Mengubah event database menjadi entri timeline respons. */
export function toSaleEventBody(event: SaleEvent): SaleDetailBody['timeline'][number] {
  return {
    status: event.status as SaleDetailBody['timeline'][number]['status'],
    at: event.at.toISOString(),
    actor: event.actorName,
    ...(event.reason ? { reason: event.reason } : {}),
  };
}

/** Mengubah pengajuan database menjadi respons. */
export function toSaleRequestBody(request: SaleRequest): NonNullable<SaleDetailBody['pendingRequest']> {
  const kind = request.kind as 'correction' | 'cancellation';
  return {
    request_id: request.id,
    saleId: request.saleId,
    kind,
    type: kind,
    sections: request.sections,
    proposed: request.proposed,
    reason: request.reason,
    evidence: request.evidenceUrls,
    status: request.status,
    requestedAt: request.requestedAt.toISOString(),
  };
}

/** Logika bisnis penjualan: daftar, detail, catat, koreksi, batal. */
export class SaleService {
  constructor(
    private readonly sales: SaleRepository,
    private readonly stores: StoreRepository,
    private readonly products: CatalogRepository,
    private readonly visits: VisitRepository,
    private readonly users: AuthUserRepository,
    private readonly audit?: AuditLogService,
  ) {}

  /** Mengambil halaman penjualan dalam cakupan penonton. */
  async listSales(query: ListSalesQuery, viewer: SaleViewer): Promise<SaleListResult> {
    const staff = isStaffMember(viewer.roles);
    if (query.salesId && !staff && query.salesId !== viewer.userId) {
      throw new ForbiddenError('Filter sales lain hanya untuk staf.');
    }
    const scopeSalesId = staff ? (query.salesId ?? null) : viewer.userId;
    const days = PERIOD_DAYS[query.period] ?? null;
    const filters = {
      q: query.q,
      status: query.status,
      since: days === null ? null : new Date(Date.now() - days * 24 * 60 * 60 * 1000),
      storeId: query.storeId,
    };
    const [total, validatedTotal] = await Promise.all([
      this.sales.countSales(filters, scopeSalesId),
      this.sales.sumValidatedSales(filters, scopeSalesId),
    ]);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.sales.listSales({
      ...filters,
      scopeSalesId,
      limit: query.per_page,
      offset,
    });
    return { items: rows.map(toSaleSummaryBody), validatedTotal, pagination };
  }

  /** Mengambil detail satu penjualan; di luar cakupan dibalas 404. */
  async getSaleDetail(id: string, viewer: SaleViewer): Promise<SaleDetailBody> {
    const sale = await this.findScopedSale(id, viewer);
    if (!sale) {
      throw new NotFoundError('Penjualan tidak ditemukan');
    }
    return this.buildSaleDetail(sale);
  }

  /**
   * Mencatat penjualan baru: idempotent per clientRequestId, total
   * dihitung server, dan nota ganda hanya peringatan.
   */
  async createSale(
    viewerUserId: string,
    viewer: SaleViewer,
    input: CreateSaleInput,
  ): Promise<CreatedSaleResult> {
    const existing = await this.sales.findSaleByClientRequestId(input.clientRequestId);
    if (existing) {
      if (existing.salesId !== viewerUserId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return {
        sale: await this.buildSaleDetail(existing),
        created: false,
        duplicateReference: await this.hasDuplicateReference(existing.reference, existing.id),
      };
    }
    const store = await this.stores.findStoreById(input.storeId);
    if (!store) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    if (!isStaffMember(viewer.roles) && store.ownerUserId !== viewerUserId) {
      throw new NotFoundError('Toko tidak ditemukan');
    }
    if (input.activityId) {
      const visit = await this.visits.findVisitById(input.activityId);
      if (!visit) {
        throw new NotFoundError('Kunjungan tidak ditemukan');
      }
      if (!isStaffMember(viewer.roles) && visit.salesId !== viewerUserId) {
        throw new NotFoundError('Kunjungan tidak ditemukan');
      }
    }
    // Produk harus aktif dan ada; nama+satuan di-snapshot agar detail
    // tetap benar walau katalog berubah kemudian.
    const items = [];
    for (const item of input.items) {
      const product = await this.products.findProductById(item.productId);
      if (!product) {
        throw new NotFoundError(`Produk ${item.productId} tidak ditemukan`);
      }
      items.push({
        productId: product.id,
        name: product.name,
        unit: product.unit,
        quantity: item.quantity,
        price: item.price,
        discount: item.discount,
      });
    }
    let version = 1;
    if (input.revisionOf) {
      const parent = await this.findScopedSale(input.revisionOf, viewer);
      if (!parent) {
        throw new NotFoundError('Penjualan yang diperbaiki tidak ditemukan');
      }
      if (parent.status !== 'needs_revision') {
        throw new ConflictError('Hanya penjualan yang diminta perbaikan yang bisa direvisi');
      }
      version = parent.version + 1;
    }
    const owner = await this.users.findById(viewerUserId);
    const sale = await this.sales.createSaleFull({
      salesId: viewerUserId,
      clientRequestId: input.clientRequestId,
      storeId: input.storeId,
      at: new Date(input.at),
      reference: input.reference.trim(),
      customerName: store.name,
      source: input.source,
      activityId: input.activityId ?? null,
      total: items.reduce((sum, item) => sum + lineTotalOf(item), 0),
      status: 'submitted',
      revisionOf: input.revisionOf ?? null,
      version,
      note: input.note,
      actorName: owner?.name ?? 'Sales',
      items,
      evidence: input.evidence,
    });
    // sales_total toko TIDAK berubah di sini: hanya penjualan tervalidasi
    // yang dihitung, dan validasi terjadi di modul review (menyusul).
    return {
      sale: await this.buildSaleDetail(sale),
      created: true,
      duplicateReference: await this.hasDuplicateReference(sale.reference, sale.id),
    };
  }

  /** Mengajukan koreksi atas penjualan tervalidasi milik sendiri. */
  async createCorrection(
    viewerUserId: string,
    saleId: string,
    input: CorrectionRequestInput,
  ): Promise<CreatedSaleRequestResult> {
    const sale = await this.findOwnedSale(saleId, viewerUserId);
    return this.createSaleRequestRecord(viewerUserId, sale, 'correction', {
      sections: input.sections,
      proposed: input.proposed.trim(),
      reason: input.reason.trim(),
      evidenceUrls: input.evidence,
      clientRequestId: input.clientRequestId,
    });
  }

  /** Mengajukan pembatalan atas penjualan tervalidasi milik sendiri. */
  async createCancellation(
    viewerUserId: string,
    saleId: string,
    input: CancellationRequestInput,
  ): Promise<CreatedSaleRequestResult> {
    const sale = await this.findOwnedSale(saleId, viewerUserId);
    return this.createSaleRequestRecord(viewerUserId, sale, 'cancellation', {
      sections: [],
      proposed: null,
      reason: input.reason.trim(),
      evidenceUrls: input.evidence,
      clientRequestId: input.clientRequestId,
    });
  }

  /** Mengambil penjualan bila ada dan berada dalam cakupan penonton. */
  private async findScopedSale(id: string, viewer: SaleViewer): Promise<Sale | null> {
    const sale = await this.sales.findSaleById(id);
    if (!sale) {
      return null;
    }
    if (!isStaffMember(viewer.roles) && sale.salesId !== viewer.userId) {
      return null;
    }
    return sale;
  }

  /** Mengambil penjualan milik sendiri untuk pengajuan request. */
  private async findOwnedSale(id: string, viewerUserId: string): Promise<Sale> {
    const sale = await this.sales.findSaleById(id);
    if (!sale || sale.salesId !== viewerUserId) {
      throw new NotFoundError('Penjualan tidak ditemukan');
    }
    return sale;
  }

  /** Mengecek nota ganda selain penjualan itu sendiri. */
  private async hasDuplicateReference(reference: string, excludeId: string): Promise<boolean> {
    const other = await this.sales.findSaleByReference(reference);
    return !!other && other.id !== excludeId;
  }

  /**
   * Menyimpan pengajuan koreksi/pembatalan: idempotent, hanya untuk
   * penjualan tervalidasi, dan satu pending per penjualan.
   */
  private async createSaleRequestRecord(
    viewerUserId: string,
    sale: Sale,
    kind: 'correction' | 'cancellation',
    input: {
      sections: string[];
      proposed: string | null;
      reason: string;
      evidenceUrls: string[];
      clientRequestId: string;
    },
  ): Promise<CreatedSaleRequestResult> {
    const existing = await this.sales.findSaleRequestByClientRequestId(input.clientRequestId);
    if (existing) {
      if (existing.salesId !== viewerUserId || existing.saleId !== sale.id) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return { request: toSaleRequestBody(existing), created: false };
    }
    if (sale.status !== 'validated') {
      throw new ConflictError('Hanya penjualan tervalidasi yang bisa diajukan');
    }
    const pending = await this.sales.findPendingSaleRequest(sale.id);
    if (pending) {
      throw new ConflictError('Sudah ada pengajuan yang menunggu review');
    }
    const request = await this.sales.createSaleRequest({
      saleId: sale.id,
      salesId: viewerUserId,
      clientRequestId: input.clientRequestId,
      kind,
      sections: input.sections,
      proposed: input.proposed,
      reason: input.reason,
      evidenceUrls: input.evidenceUrls,
    });
    await this.audit?.recordAction({
      userId: viewerUserId,
      roles: [],
      module: 'sales',
      action: `request.${kind}`,
      outcome: 'success',
      targetType: 'sale',
      targetId: sale.id,
      meta: { requestId: request.id, kind, sections: input.sections },
    });
    return { request: toSaleRequestBody(request), created: true };
  }

  /** Merakit respons detail lengkap dengan anak-anaknya. */
  private async buildSaleDetail(sale: Sale): Promise<SaleDetailBody> {
    const [items, evidence, events, pendingRequest] = await Promise.all([
      this.sales.listSaleItems(sale.id),
      this.sales.listSaleEvidence(sale.id),
      this.sales.listSaleEvents(sale.id),
      this.sales.findPendingSaleRequest(sale.id),
    ]);
    return {
      sale_id: sale.id,
      reference: sale.reference,
      storeId: sale.storeId,
      customerName: sale.customerName,
      at: sale.at.toISOString(),
      total: sale.total,
      status: sale.status as SaleDetailBody['status'],
      source: sale.source as SaleDetailBody['source'],
      activityId: sale.activityId,
      evidenceCount: evidence.length,
      version: sale.version,
      itemCount: items.length,
      items: items.map(toSaleItemBody),
      evidence,
      timeline: events.map(toSaleEventBody),
      reason: sale.reason,
      note: sale.note,
      pendingRequest: pendingRequest ? toSaleRequestBody(pendingRequest) : null,
    };
  }
}
