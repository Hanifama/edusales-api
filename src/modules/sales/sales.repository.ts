import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { ConflictError } from '../../shared/errors.js';

/** Penjualan apa adanya dari database. */
export interface Sale {
  id: string;
  storeId: string;
  salesId: string;
  clientRequestId: string;
  at: Date;
  reference: string;
  customerName: string;
  source: string;
  activityId: string | null;
  total: number;
  status: string;
  revisionOf: string | null;
  reason: string | null;
  note: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Baris daftar penjualan: penjualan + hitungan bukti. */
export interface SaleListRow extends Sale {
  evidenceCount: number;
  itemCount: number;
}

/** Satu baris produk penjualan. */
export interface SaleItem {
  productId: string;
  name: string;
  unit: string;
  quantity: number;
  price: number;
  discount: number;
  sortOrder: number;
}

/** Satu peristiwa timeline status penjualan. */
export interface SaleEvent {
  status: string;
  at: Date;
  actorName: string;
  reason: string | null;
}

/** Pengajuan koreksi/pembatalan penjualan. */
export interface SaleRequest {
  id: string;
  saleId: string;
  salesId: string;
  clientRequestId: string;
  kind: string;
  sections: string[];
  proposed: string | null;
  reason: string;
  evidenceUrls: string[];
  status: string;
  requestedAt: Date;
}

/** Filter daftar penjualan. */
export interface SaleFilters {
  q?: string;
  status?: string;
  /** Batas bawah waktu (periode 7d/30d); null berarti semua. */
  since?: Date | null;
  storeId?: string;
}

/** Input daftar penjualan plus cakupan dan jendela halaman. */
export interface ListSalesInput extends SaleFilters {
  /** Id sales pembatas; null berarti semua penjualan (staf). */
  scopeSalesId: string | null;
  limit: number;
  offset: number;
}

/** Data untuk menyimpan penjualan baru beserta anak-anaknya. */
export interface CreateSaleRecord {
  salesId: string;
  clientRequestId: string;
  storeId: string;
  at: Date;
  reference: string;
  customerName: string;
  source: string;
  activityId: string | null;
  total: number;
  status: string;
  revisionOf: string | null;
  version: number;
  note: string;
  actorName: string;
  items: { productId: string; name: string; unit: string; quantity: number; price: number; discount: number }[];
  evidence: string[];
}

/** Data untuk menyimpan pengajuan koreksi/pembatalan. */
export interface CreateSaleRequestRecord {
  saleId: string;
  salesId: string;
  clientRequestId: string;
  kind: string;
  sections: string[];
  proposed: string | null;
  reason: string;
  evidenceUrls: string[];
}

/** Kontrak penyimpanan penjualan. */
export interface SaleRepository {
  /** Mengambil penjualan berdasarkan id, null bila tidak ada. */
  findSaleById(id: string): Promise<Sale | null>;
  /** Mengambil penjualan berdasarkan idempotency key, null bila belum pernah. */
  findSaleByClientRequestId(clientRequestId: string): Promise<Sale | null>;
  /** Mengambil penjualan berdasarkan nomor referensi (peringatan duplikat). */
  findSaleByReference(reference: string): Promise<Sale | null>;
  /** Menghitung total penjualan yang cocok dengan filter dan cakupan. */
  countSales(filters: SaleFilters, scopeSalesId: string | null): Promise<number>;
  /** Menjumlahkan total penjualan tervalidasi sesuai filter dan cakupan. */
  sumValidatedSales(filters: SaleFilters, scopeSalesId: string | null): Promise<number>;
  /** Mengambil halaman penjualan yang cocok dengan filter dan cakupan. */
  listSales(input: ListSalesInput): Promise<SaleListRow[]>;
  /** Mengambil baris produk satu penjualan terurut. */
  listSaleItems(saleId: string): Promise<SaleItem[]>;
  /** Mengambil baris pertama beberapa penjualan sekaligus (subtitle recent). */
  listFirstItemsForSales(saleIds: string[]): Promise<
    { saleId: string; name: string; quantity: number; unit: string }[]
  >;
  /** Mengambil URL bukti satu penjualan terurut. */
  listSaleEvidence(saleId: string): Promise<string[]>;
  /** Mengambil timeline status satu penjualan terurut menaik. */
  listSaleEvents(saleId: string): Promise<SaleEvent[]>;
  /** Mengambil pengajuan pending satu penjualan, null bila tidak ada. */
  findPendingSaleRequest(saleId: string): Promise<SaleRequest | null>;
  /** Mengambil pengajuan berdasarkan idempotency key, null bila belum pernah. */
  findSaleRequestByClientRequestId(clientRequestId: string): Promise<SaleRequest | null>;
  /** Menyimpan penjualan baru beserta anak-anaknya secara atomik. */
  createSaleFull(input: CreateSaleRecord): Promise<Sale>;
  /** Menyimpan pengajuan koreksi/pembatalan baru. */
  createSaleRequest(input: CreateSaleRequestRecord): Promise<SaleRequest>;
}

/** Cakupan + filter untuk satu penjualan (dipakai implementasi memori). */
function matchesSaleFilters(
  sale: Sale,
  filters: SaleFilters,
  scopeSalesId: string | null,
): boolean {
  if (scopeSalesId && sale.salesId !== scopeSalesId) {
    return false;
  }
  if (filters.status && filters.status !== 'all' && sale.status !== filters.status) {
    return false;
  }
  if (filters.storeId && sale.storeId !== filters.storeId) {
    return false;
  }
  if (filters.since && sale.at.getTime() < filters.since.getTime()) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const hit =
      sale.reference.toLowerCase().includes(q) || sale.customerName.toLowerCase().includes(q);
    if (!hit) {
      return false;
    }
  }
  return true;
}

/** Penyimpanan penjualan di memori untuk tests. */
export class InMemorySaleRepository implements SaleRepository {
  private readonly salesById = new Map<string, Sale>();
  private readonly itemsBySaleId = new Map<string, SaleItem[]>();
  private readonly evidenceBySaleId = new Map<string, string[]>();
  private readonly eventsBySaleId = new Map<string, SaleEvent[]>();
  private readonly requestsBySaleId = new Map<string, SaleRequest[]>();
  private readonly idsByClientRequestId = new Map<string, string>();
  private readonly requestIdsByClientRequestId = new Map<string, string>();

  /** Menanam penjualan untuk kebutuhan tests. */
  seedSale(
    sale: Sale,
    children: { items?: SaleItem[]; evidence?: string[]; events?: SaleEvent[] } = {},
  ): void {
    this.salesById.set(sale.id, sale);
    this.itemsBySaleId.set(sale.id, children.items ?? []);
    this.evidenceBySaleId.set(sale.id, children.evidence ?? []);
    this.eventsBySaleId.set(sale.id, children.events ?? []);
    this.idsByClientRequestId.set(sale.clientRequestId, sale.id);
  }

  /** Menanam pengajuan untuk kebutuhan tests. */
  seedSaleRequest(request: SaleRequest): void {
    const list = this.requestsBySaleId.get(request.saleId) ?? [];
    list.push(request);
    this.requestsBySaleId.set(request.saleId, list);
    this.requestIdsByClientRequestId.set(request.clientRequestId, request.id);
  }

  /** Mengambil penjualan dari Map berdasarkan id. */
  async findSaleById(id: string): Promise<Sale | null> {
    return this.salesById.get(id) ?? null;
  }

  /** Mengambil penjualan dari Map berdasarkan idempotency key. */
  async findSaleByClientRequestId(clientRequestId: string): Promise<Sale | null> {
    const id = this.idsByClientRequestId.get(clientRequestId);
    if (!id) return null;
    return this.salesById.get(id) ?? null;
  }

  /** Mengambil penjualan dari Map berdasarkan referensi. */
  async findSaleByReference(reference: string): Promise<Sale | null> {
    const needle = reference.trim().toLowerCase();
    for (const sale of this.salesById.values()) {
      if (sale.reference.trim().toLowerCase() === needle) {
        return sale;
      }
    }
    return null;
  }

  /** Menghitung penjualan yang cocok dari Map. */
  async countSales(filters: SaleFilters, scopeSalesId: string | null): Promise<number> {
    return [...this.salesById.values()].filter((sale) =>
      matchesSaleFilters(sale, filters, scopeSalesId),
    ).length;
  }

  /** Menjumlahkan total tervalidasi yang cocok dari Map. */
  async sumValidatedSales(filters: SaleFilters, scopeSalesId: string | null): Promise<number> {
    return [...this.salesById.values()]
      .filter((sale) => sale.status === 'validated')
      .filter((sale) => matchesSaleFilters(sale, filters, scopeSalesId))
      .reduce((sum, sale) => sum + sale.total, 0);
  }

  /** Mengambil halaman penjualan yang cocok dari Map. */
  async listSales(input: ListSalesInput): Promise<SaleListRow[]> {
    const filtered = [...this.salesById.values()]
      .filter((sale) => matchesSaleFilters(sale, input, input.scopeSalesId))
      .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
    return filtered.slice(input.offset, input.offset + input.limit).map((sale) => ({
      ...sale,
      evidenceCount: this.evidenceBySaleId.get(sale.id)?.length ?? 0,
      itemCount: this.itemsBySaleId.get(sale.id)?.length ?? 0,
    }));
  }

  /** Mengambil baris produk dari Map. */
  async listSaleItems(saleId: string): Promise<SaleItem[]> {
    return [...(this.itemsBySaleId.get(saleId) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  /** Mengambil baris pertama beberapa penjualan dari Map. */
  async listFirstItemsForSales(saleIds: string[]): Promise<
    { saleId: string; name: string; quantity: number; unit: string }[]
  > {
    const rows = [];
    for (const saleId of saleIds) {
      const items = await this.listSaleItems(saleId);
      const first = items[0];
      if (first) {
        rows.push({ saleId, name: first.name, quantity: first.quantity, unit: first.unit });
      }
    }
    return rows;
  }

  /** Mengambil URL bukti dari Map. */
  async listSaleEvidence(saleId: string): Promise<string[]> {
    return this.evidenceBySaleId.get(saleId) ?? [];
  }

  /** Mengambil timeline dari Map terurut menaik. */
  async listSaleEvents(saleId: string): Promise<SaleEvent[]> {
    return [...(this.eventsBySaleId.get(saleId) ?? [])].sort(
      (a, b) => a.at.getTime() - b.at.getTime(),
    );
  }

  /** Mengambil pengajuan pending dari Map. */
  async findPendingSaleRequest(saleId: string): Promise<SaleRequest | null> {
    const list = this.requestsBySaleId.get(saleId) ?? [];
    return list.find((request) => request.status === 'pending') ?? null;
  }

  /** Mengambil pengajuan dari Map berdasarkan idempotency key. */
  async findSaleRequestByClientRequestId(clientRequestId: string): Promise<SaleRequest | null> {
    const id = this.requestIdsByClientRequestId.get(clientRequestId);
    if (!id) return null;
    for (const list of this.requestsBySaleId.values()) {
      const found = list.find((request) => request.id === id);
      if (found) return found;
    }
    return null;
  }

  /** Menyimpan penjualan baru dengan id UUID acak. */
  async createSaleFull(input: CreateSaleRecord): Promise<Sale> {
    if (this.idsByClientRequestId.has(input.clientRequestId)) {
      throw new ConflictError('Penjualan sudah pernah dicatat');
    }
    const now = new Date();
    const sale: Sale = {
      id: randomUUID(),
      storeId: input.storeId,
      salesId: input.salesId,
      clientRequestId: input.clientRequestId,
      at: input.at,
      reference: input.reference,
      customerName: input.customerName,
      source: input.source,
      activityId: input.activityId,
      total: input.total,
      status: input.status,
      revisionOf: input.revisionOf,
      reason: null,
      note: input.note,
      version: input.version,
      createdAt: now,
      updatedAt: now,
    };
    this.salesById.set(sale.id, sale);
    this.itemsBySaleId.set(
      sale.id,
      input.items.map((item, index) => ({ ...item, sortOrder: index + 1 })),
    );
    this.evidenceBySaleId.set(sale.id, [...input.evidence]);
    this.eventsBySaleId.set(sale.id, [
      { status: input.status, at: now, actorName: input.actorName, reason: null },
    ]);
    this.idsByClientRequestId.set(sale.clientRequestId, sale.id);
    return sale;
  }

  /** Menyimpan pengajuan baru dengan id UUID acak. */
  async createSaleRequest(input: CreateSaleRequestRecord): Promise<SaleRequest> {
    if (this.requestIdsByClientRequestId.has(input.clientRequestId)) {
      throw new ConflictError('Pengajuan sudah pernah dikirim');
    }
    const request: SaleRequest = {
      id: randomUUID(),
      saleId: input.saleId,
      salesId: input.salesId,
      clientRequestId: input.clientRequestId,
      kind: input.kind,
      sections: [...input.sections],
      proposed: input.proposed,
      reason: input.reason,
      evidenceUrls: [...input.evidenceUrls],
      status: 'pending',
      requestedAt: new Date(),
    };
    const list = this.requestsBySaleId.get(request.saleId) ?? [];
    list.push(request);
    this.requestsBySaleId.set(request.saleId, list);
    this.requestIdsByClientRequestId.set(request.clientRequestId, request.id);
    return request;
  }
}

/** Baris mentah tabel sales dari driver pg. */
interface SaleRow {
  sale_id: string;
  store_id: string;
  sales_id: string;
  client_request_id: string;
  at: Date;
  reference: string;
  customer_name: string;
  source: string;
  activity_id: string | null;
  total: string | number;
  status: string;
  revision_of: string | null;
  reason: string | null;
  note: string;
  version: number;
  created_at: Date;
  updated_at: Date;
}

/** Memetakan baris database menjadi Sale aplikasi. */
function toSale(row: SaleRow): Sale {
  return {
    id: row.sale_id,
    storeId: row.store_id,
    salesId: row.sales_id,
    clientRequestId: row.client_request_id,
    at: row.at,
    reference: row.reference,
    customerName: row.customer_name,
    source: row.source,
    activityId: row.activity_id,
    total: Number(row.total),
    status: row.status,
    revisionOf: row.revision_of,
    reason: row.reason,
    note: row.note ?? '',
    version: Number(row.version),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Kolom standar tabel sales. */
const SELECT_SALE = `SELECT sale_id, store_id, sales_id, client_request_id, at,
  reference, customer_name, source, activity_id, total, status, revision_of,
  reason, note, version, created_at, updated_at FROM sales`;

/** Klausa WHERE daftar penjualan; urutan parameter mengikuti argumen. */
function saleFilterWhere(
  filters: SaleFilters,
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
  if (filters.storeId) {
    const param = next();
    values.push(filters.storeId);
    conditions.push(`store_id = ${param}`);
  }
  if (filters.since) {
    const param = next();
    values.push(filters.since);
    conditions.push(`at >= ${param}`);
  }
  const q = filters.q?.trim();
  if (q) {
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const pattern = next();
    values.push(`%${escaped}%`);
    conditions.push(`(reference ILIKE ${pattern} OR customer_name ILIKE ${pattern})`);
  }
  return { text: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', values };
}

/** Baris mentah tabel sale_requests dari driver pg. */
interface SaleRequestRow {
  request_id: string;
  sale_id: string;
  sales_id: string;
  client_request_id: string;
  kind: string;
  sections: string[];
  proposed: string | null;
  reason: string;
  evidence_urls: string[];
  status: string;
  created_at: Date;
}

/** Memetakan baris database menjadi SaleRequest aplikasi. */
function toSaleRequest(row: SaleRequestRow): SaleRequest {
  return {
    id: row.request_id,
    saleId: row.sale_id,
    salesId: row.sales_id,
    clientRequestId: row.client_request_id,
    kind: row.kind,
    sections: row.sections ?? [],
    proposed: row.proposed,
    reason: row.reason,
    evidenceUrls: row.evidence_urls ?? [],
    status: row.status,
    requestedAt: row.created_at,
  };
}

/** Kolom standar tabel sale_requests. */
const SELECT_SALE_REQUEST = `SELECT request_id, sale_id, sales_id, client_request_id,
  kind, sections, proposed, reason, evidence_urls, status, created_at
  FROM sale_requests`;

/** Penyimpanan penjualan di PostgreSQL memakai pool pg. */
export class PgSaleRepository implements SaleRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil penjualan di Postgres berdasarkan id. */
  async findSaleById(id: string): Promise<Sale | null> {
    const { rows } = await this.pool.query<SaleRow>(`${SELECT_SALE} WHERE sale_id = $1`, [id]);
    const row = rows[0];
    return row ? toSale(row) : null;
  }

  /** Mengambil penjualan di Postgres berdasarkan idempotency key. */
  async findSaleByClientRequestId(clientRequestId: string): Promise<Sale | null> {
    const { rows } = await this.pool.query<SaleRow>(
      `${SELECT_SALE} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toSale(row) : null;
  }

  /** Mengambil penjualan di Postgres berdasarkan referensi (case-insensitive ala aplikasi). */
  async findSaleByReference(reference: string): Promise<Sale | null> {
    const { rows } = await this.pool.query<SaleRow>(
      `${SELECT_SALE} WHERE LOWER(reference) = LOWER($1) LIMIT 1`,
      [reference.trim()],
    );
    const row = rows[0];
    return row ? toSale(row) : null;
  }

  /** Menghitung penjualan yang cocok di Postgres. */
  async countSales(filters: SaleFilters, scopeSalesId: string | null): Promise<number> {
    const where = saleFilterWhere(filters, scopeSalesId, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM sales ${where.text}`,
      where.values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Menjumlahkan total tervalidasi yang cocok di Postgres. */
  async sumValidatedSales(filters: SaleFilters, scopeSalesId: string | null): Promise<number> {
    const where = saleFilterWhere({ ...filters, status: 'validated' }, scopeSalesId, 1);
    const { rows } = await this.pool.query<{ total: string | null }>(
      `SELECT COALESCE(SUM(total), 0) AS total FROM sales ${where.text}`,
      where.values,
    );
    return Number(rows[0]?.total ?? 0);
  }

  /**
   * Mengambil halaman penjualan di Postgres: satu query plus subquery
   * hitungan bukti per baris (index sale_evidence_sale membuat tiap
   * hitungan satu index lookup, bukan N+1 round-trip).
   */
  async listSales(input: ListSalesInput): Promise<SaleListRow[]> {
    const where = saleFilterWhere(input, input.scopeSalesId, 1);
    const values = [...where.values, input.limit, input.offset];
    const limitParam = where.values.length + 1;
    const offsetParam = where.values.length + 2;
    const { rows } = await this.pool.query<SaleRow & { evidence_count: string; item_count: string }>(
      `SELECT s.sale_id, s.store_id, s.sales_id, s.client_request_id, s.at,
         s.reference, s.customer_name, s.source, s.activity_id, s.total,
         s.status, s.revision_of, s.reason, s.note, s.version,
         s.created_at, s.updated_at,
         (SELECT COUNT(*) FROM sale_evidence e WHERE e.sale_id = s.sale_id) AS evidence_count,
         (SELECT COUNT(*) FROM sale_items i WHERE i.sale_id = s.sale_id) AS item_count
       FROM sales s ${where.text} ORDER BY s.at DESC, s.sale_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map((row) => ({
      ...toSale(row),
      evidenceCount: Number(row.evidence_count),
      itemCount: Number(row.item_count),
    }));
  }

  /** Mengambil baris produk di Postgres terurut. */
  async listSaleItems(saleId: string): Promise<SaleItem[]> {
    const { rows } = await this.pool.query<{
      product_id: string;
      name: string;
      unit: string;
      quantity: number;
      price: string | number;
      discount: string | number;
      sort_order: number;
    }>(
      `SELECT product_id, name, unit, quantity, price, discount, sort_order
       FROM sale_items WHERE sale_id = $1 ORDER BY sort_order ASC`,
      [saleId],
    );
    return rows.map((row) => ({
      productId: row.product_id,
      name: row.name,
      unit: row.unit,
      quantity: Number(row.quantity),
      price: Number(row.price),
      discount: Number(row.discount),
      sortOrder: Number(row.sort_order),
    }));
  }

  /** Mengambil baris pertama beberapa penjualan dalam satu query. */
  async listFirstItemsForSales(saleIds: string[]): Promise<
    { saleId: string; name: string; quantity: number; unit: string }[]
  > {
    if (saleIds.length === 0) {
      return [];
    }
    const { rows } = await this.pool.query<{
      sale_id: string;
      name: string;
      quantity: number;
      unit: string;
    }>(
      `SELECT DISTINCT ON (sale_id) sale_id, name, quantity, unit
       FROM sale_items WHERE sale_id = ANY($1) ORDER BY sale_id, sort_order ASC`,
      [saleIds],
    );
    return rows.map((row) => ({
      saleId: row.sale_id,
      name: row.name,
      quantity: Number(row.quantity),
      unit: row.unit,
    }));
  }

  /** Mengambil URL bukti di Postgres terurut. */
  async listSaleEvidence(saleId: string): Promise<string[]> {
    const { rows } = await this.pool.query<{ file_url: string }>(
      'SELECT file_url FROM sale_evidence WHERE sale_id = $1 ORDER BY sort_order ASC',
      [saleId],
    );
    return rows.map((row) => row.file_url);
  }

  /** Mengambil timeline di Postgres terurut menaik. */
  async listSaleEvents(saleId: string): Promise<SaleEvent[]> {
    const { rows } = await this.pool.query<{
      status: string;
      at: Date;
      actor_name: string;
      reason: string | null;
    }>(
      'SELECT status, at, actor_name, reason FROM sale_status_events WHERE sale_id = $1 ORDER BY at ASC',
      [saleId],
    );
    return rows.map((row) => ({
      status: row.status,
      at: row.at,
      actorName: row.actor_name,
      reason: row.reason,
    }));
  }

  /** Mengambil pengajuan pending di Postgres. */
  async findPendingSaleRequest(saleId: string): Promise<SaleRequest | null> {
    const { rows } = await this.pool.query<SaleRequestRow>(
      `${SELECT_SALE_REQUEST} WHERE sale_id = $1 AND status = 'pending' LIMIT 1`,
      [saleId],
    );
    const row = rows[0];
    return row ? toSaleRequest(row) : null;
  }

  /** Mengambil pengajuan di Postgres berdasarkan idempotency key. */
  async findSaleRequestByClientRequestId(clientRequestId: string): Promise<SaleRequest | null> {
    const { rows } = await this.pool.query<SaleRequestRow>(
      `${SELECT_SALE_REQUEST} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toSaleRequest(row) : null;
  }

  /**
   * Menyimpan penjualan + item + bukti + event submitted dalam satu
   * transaksi: gagal di tengah berarti tidak ada baris yang tersisa.
   */
  async createSaleFull(input: CreateSaleRecord): Promise<Sale> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<SaleRow>(
        `INSERT INTO sales (sale_id, store_id, sales_id, client_request_id, at,
           reference, customer_name, source, activity_id, total, status,
           revision_of, note, version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING sale_id, store_id, sales_id, client_request_id, at,
           reference, customer_name, source, activity_id, total, status,
           revision_of, reason, note, version, created_at, updated_at`,
        [
          randomUUID(),
          input.storeId,
          input.salesId,
          input.clientRequestId,
          input.at,
          input.reference,
          input.customerName,
          input.source,
          input.activityId,
          input.total,
          input.status,
          input.revisionOf,
          input.note,
          input.version,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan penjualan');
      }
      for (const [index, item] of input.items.entries()) {
        await client.query(
          `INSERT INTO sale_items (sale_item_id, sale_id, product_id, name, unit,
             quantity, price, discount, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            randomUUID(),
            row.sale_id,
            item.productId,
            item.name,
            item.unit,
            item.quantity,
            item.price,
            item.discount,
            index + 1,
          ],
        );
      }
      for (const [index, fileUrl] of input.evidence.entries()) {
        await client.query(
          `INSERT INTO sale_evidence (sale_evidence_id, sale_id, file_url, sort_order)
           VALUES ($1, $2, $3, $4)`,
          [randomUUID(), row.sale_id, fileUrl, index + 1],
        );
      }
      await client.query(
        `INSERT INTO sale_status_events (sale_event_id, sale_id, status, at, actor_name)
         VALUES ($1, $2, $3, now(), $4)`,
        [randomUUID(), row.sale_id, input.status, input.actorName],
      );
      await client.query('COMMIT');
      return toSale(row);
    } catch (err) {
      await client.query('ROLLBACK');
      // 23505 = clientRequestId dipakai request lain yang balapan.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Penjualan sudah pernah dicatat');
      }
      throw err;
    } finally {
      client.release();
    }
  }

  /** Menyimpan pengajuan koreksi/pembatalan di Postgres. */
  async createSaleRequest(input: CreateSaleRequestRecord): Promise<SaleRequest> {
    try {
      const { rows } = await this.pool.query<SaleRequestRow>(
        `INSERT INTO sale_requests (request_id, sale_id, sales_id, client_request_id,
           kind, sections, proposed, reason, evidence_urls, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')
         RETURNING request_id, sale_id, sales_id, client_request_id,
           kind, sections, proposed, reason, evidence_urls, status, created_at`,
        [
          randomUUID(),
          input.saleId,
          input.salesId,
          input.clientRequestId,
          input.kind,
          input.sections,
          input.proposed,
          input.reason,
          input.evidenceUrls,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan pengajuan');
      }
      return toSaleRequest(row);
    } catch (err) {
      // 23505 = clientRequestId dipakai request lain yang balapan.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Pengajuan sudah pernah dikirim');
      }
      throw err;
    }
  }
}
