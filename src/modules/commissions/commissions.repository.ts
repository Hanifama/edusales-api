import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { toIsoDate } from '../../shared/dates.js';
import { ConflictError } from '../../shared/errors.js';

/** Rincian komisi apa adanya dari database. */
export interface CommissionItem {
  id: string;
  salesId: string;
  saleId: string | null;
  activityId: string | null;
  period: string;
  referenceNumber: string;
  transactionType: string;
  sourceLabel: string;
  productName: string;
  saleAmount: number;
  ratePercent: number;
  commissionAmount: number;
  ruleVersion: string;
  at: Date;
  status: string;
  note: string | null;
  payoutId: string | null;
}

/** Payout batch apa adanya dari database. */
export interface Payout {
  id: string;
  payoutNumber: string;
  salesId: string;
  periodLabel: string;
  scheduledDate: string | null;
  paidAt: Date | null;
  status: string;
  grossAmount: number;
  taxDeduction: number;
  adminFee: number;
  netAmount: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  transferReference: string | null;
  failedReason: string | null;
}

/** Payout + hitungan item transaksinya. */
export interface PayoutListRow extends Payout {
  itemsCount: number;
}

/** Sengketa komisi apa adanya dari database. */
export interface CommissionDispute {
  id: string;
  ticketNumber: string;
  salesId: string;
  clientRequestId: string;
  category: string;
  saleReference: string;
  description: string;
  expectedAmount: number | null;
  status: string;
  adminNote: string | null;
  createdAt: Date;
}

/** Filter rincian komisi. */
export interface CommissionItemFilters {
  q?: string;
  status?: string;
  period?: string;
}

/** Input daftar rincian plus cakupan dan jendela halaman. */
export interface ListCommissionItemsInput extends CommissionItemFilters {
  /** Id sales pembatas; null berarti semua sales (staf). */
  scopeSalesId: string | null;
  limit: number;
  offset: number;
}

/** Input daftar payout plus cakupan dan jendela halaman. */
export interface ListPayoutsInput {
  status?: string;
  scopeSalesId: string | null;
  limit: number;
  offset: number;
}

/** Input daftar sengketa plus cakupan dan jendela halaman. */
export interface ListDisputesInput {
  scopeSalesId: string | null;
  limit: number;
  offset: number;
}

/** Data untuk menyimpan sengketa baru. */
export interface CreateDisputeRecord {
  salesId: string;
  clientRequestId: string;
  category: string;
  saleReference: string;
  description: string;
  expectedAmount: number | null;
  periodTag: string;
}

/** Kontrak penyimpanan komisi, payout, dan sengketa. */
export interface CommissionRepository {
  /** Menjumlahkan komisi per kelompok status dalam satu periode. */
  sumCommissionsByStatus(
    scopeSalesId: string | null,
    period: string,
  ): Promise<{ estimated: number; approved: number; paid: number }>;
  /** Mengambil tanggal payout terjadwal terdekat yang belum selesai. */
  findNextPayoutDate(scopeSalesId: string | null): Promise<string | null>;
  /** Menghitung total rincian yang cocok dengan filter dan cakupan. */
  countCommissionItems(filters: CommissionItemFilters, scopeSalesId: string | null): Promise<number>;
  /** Mengambil halaman rincian yang cocok dengan filter dan cakupan. */
  listCommissionItems(input: ListCommissionItemsInput): Promise<CommissionItem[]>;
  /** Menghitung total payout yang cocok dengan filter dan cakupan. */
  countPayouts(status: string | undefined, scopeSalesId: string | null): Promise<number>;
  /** Mengambil halaman payout yang cocok dengan filter dan cakupan. */
  listPayouts(input: ListPayoutsInput): Promise<PayoutListRow[]>;
  /** Mengambil satu payout, null bila tidak ada. */
  findPayoutById(id: string): Promise<PayoutListRow | null>;
  /** Mengambil rincian dalam satu payout. */
  listPayoutItems(payoutId: string): Promise<CommissionItem[]>;
  /** Menghitung total sengketa dalam cakupan. */
  countDisputes(scopeSalesId: string | null): Promise<number>;
  /** Mengambil halaman sengketa dalam cakupan, terbaru dulu. */
  listDisputes(input: ListDisputesInput): Promise<CommissionDispute[]>;
  /** Mengambil sengketa berdasarkan idempotency key, null bila belum pernah. */
  findDisputeByClientRequestId(clientRequestId: string): Promise<CommissionDispute | null>;
  /** Menyimpan sengketa baru dengan nomor tiket berurutan per periode. */
  createDispute(input: CreateDisputeRecord): Promise<CommissionDispute>;
}

/** Kelompok status untuk kartu ringkasan. */
function summaryBucket(status: string): 'estimated' | 'approved' | 'paid' | null {
  if (status === 'estimated' || status === 'eligible') return 'estimated';
  if (status === 'approved' || status === 'scheduled') return 'approved';
  if (status === 'paid') return 'paid';
  return null;
}

/** Cakupan + filter untuk satu rincian (dipakai implementasi memori). */
function matchesItemFilters(
  item: CommissionItem,
  filters: CommissionItemFilters,
  scopeSalesId: string | null,
): boolean {
  if (scopeSalesId && item.salesId !== scopeSalesId) {
    return false;
  }
  if (filters.period && item.period !== filters.period) {
    return false;
  }
  if (filters.status && filters.status !== 'all' && item.status !== filters.status) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const hit = [item.referenceNumber, item.sourceLabel, item.productName, item.ruleVersion]
      .join(' ')
      .toLowerCase()
      .includes(q);
    if (!hit) {
      return false;
    }
  }
  return true;
}

/** Penyimpanan komisi di memori untuk tests. */
export class InMemoryCommissionRepository implements CommissionRepository {
  private readonly itemsById = new Map<string, CommissionItem>();
  private readonly payoutsById = new Map<string, Payout>();
  private readonly disputesById = new Map<string, CommissionDispute>();
  private readonly disputeIdsByClientRequestId = new Map<string, string>();
  private readonly disputeSeqByPeriod = new Map<string, number>();

  /** Menanam rincian untuk kebutuhan tests. */
  seedItem(item: CommissionItem): void {
    this.itemsById.set(item.id, item);
  }

  /** Menanam payout untuk kebutuhan tests. */
  seedPayout(payout: Payout): void {
    this.payoutsById.set(payout.id, payout);
  }

  /** Menanam sengketa untuk kebutuhan tests. */
  seedDispute(dispute: CommissionDispute): void {
    this.disputesById.set(dispute.id, dispute);
    this.disputeIdsByClientRequestId.set(dispute.clientRequestId, dispute.id);
  }

  /** Menjumlahkan komisi per kelompok dari Map. */
  async sumCommissionsByStatus(
    scopeSalesId: string | null,
    period: string,
  ): Promise<{ estimated: number; approved: number; paid: number }> {
    const totals = { estimated: 0, approved: 0, paid: 0 };
    for (const item of this.itemsById.values()) {
      if (scopeSalesId && item.salesId !== scopeSalesId) continue;
      if (item.period !== period) continue;
      const bucket = summaryBucket(item.status);
      if (bucket) {
        totals[bucket] += item.commissionAmount;
      }
    }
    return totals;
  }

  /** Mengambil payout terjadwal terdekat dari Map. */
  async findNextPayoutDate(scopeSalesId: string | null): Promise<string | null> {
    const today = new Date().toISOString().slice(0, 10);
    let next: string | null = null;
    for (const payout of this.payoutsById.values()) {
      if (scopeSalesId && payout.salesId !== scopeSalesId) continue;
      if (!['preparing', 'pending_approval', 'approved', 'processing'].includes(payout.status)) continue;
      if (!payout.scheduledDate || payout.scheduledDate < today) continue;
      if (!next || payout.scheduledDate < next) {
        next = payout.scheduledDate;
      }
    }
    return next;
  }

  /** Menghitung rincian yang cocok dari Map. */
  async countCommissionItems(
    filters: CommissionItemFilters,
    scopeSalesId: string | null,
  ): Promise<number> {
    return [...this.itemsById.values()].filter((item) =>
      matchesItemFilters(item, filters, scopeSalesId),
    ).length;
  }

  /** Mengambil halaman rincian yang cocok dari Map. */
  async listCommissionItems(input: ListCommissionItemsInput): Promise<CommissionItem[]> {
    const filtered = [...this.itemsById.values()]
      .filter((item) => matchesItemFilters(item, input, input.scopeSalesId))
      .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
    return filtered.slice(input.offset, input.offset + input.limit);
  }

  /** Menghitung payout yang cocok dari Map. */
  async countPayouts(status: string | undefined, scopeSalesId: string | null): Promise<number> {
    return [...this.payoutsById.values()].filter(
      (payout) =>
        (!scopeSalesId || payout.salesId === scopeSalesId) &&
        (!status || status === 'all' || payout.status === status),
    ).length;
  }

  /** Mengambil halaman payout yang cocok dari Map. */
  async listPayouts(input: ListPayoutsInput): Promise<PayoutListRow[]> {
    const counts = new Map<string, number>();
    for (const item of this.itemsById.values()) {
      if (item.payoutId) {
        counts.set(item.payoutId, (counts.get(item.payoutId) ?? 0) + 1);
      }
    }
    const filtered = [...this.payoutsById.values()]
      .filter(
        (payout) =>
          (!input.scopeSalesId || payout.salesId === input.scopeSalesId) &&
          (!input.status || input.status === 'all' || payout.status === input.status),
      )
      .sort((a, b) => (b.scheduledDate ?? '').localeCompare(a.scheduledDate ?? '') || a.id.localeCompare(b.id));
    return filtered.slice(input.offset, input.offset + input.limit).map((payout) => ({
      ...payout,
      itemsCount: counts.get(payout.id) ?? 0,
    }));
  }

  /** Mengambil satu payout dari Map. */
  async findPayoutById(id: string): Promise<PayoutListRow | null> {
    const payout = this.payoutsById.get(id);
    if (!payout) return null;
    let itemsCount = 0;
    for (const item of this.itemsById.values()) {
      if (item.payoutId === id) itemsCount += 1;
    }
    return { ...payout, itemsCount };
  }

  /** Mengambil rincian satu payout dari Map. */
  async listPayoutItems(payoutId: string): Promise<CommissionItem[]> {
    return [...this.itemsById.values()]
      .filter((item) => item.payoutId === payoutId)
      .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
  }

  /** Menghitung sengketa dalam cakupan dari Map. */
  async countDisputes(scopeSalesId: string | null): Promise<number> {
    return [...this.disputesById.values()].filter(
      (dispute) => !scopeSalesId || dispute.salesId === scopeSalesId,
    ).length;
  }

  /** Mengambil halaman sengketa dari Map, terbaru dulu. */
  async listDisputes(input: ListDisputesInput): Promise<CommissionDispute[]> {
    const filtered = [...this.disputesById.values()]
      .filter((dispute) => !input.scopeSalesId || dispute.salesId === input.scopeSalesId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
    return filtered.slice(input.offset, input.offset + input.limit);
  }

  /** Mengambil sengketa dari Map berdasarkan idempotency key. */
  async findDisputeByClientRequestId(clientRequestId: string): Promise<CommissionDispute | null> {
    const id = this.disputeIdsByClientRequestId.get(clientRequestId);
    if (!id) return null;
    return this.disputesById.get(id) ?? null;
  }

  /** Menyimpan sengketa baru dengan nomor tiket berurutan. */
  async createDispute(input: CreateDisputeRecord): Promise<CommissionDispute> {
    if (this.disputeIdsByClientRequestId.has(input.clientRequestId)) {
      throw new ConflictError('Sengketa sudah pernah diajukan');
    }
    const seq = (this.disputeSeqByPeriod.get(input.periodTag) ?? 0) + 1;
    this.disputeSeqByPeriod.set(input.periodTag, seq);
    const dispute: CommissionDispute = {
      id: randomUUID(),
      ticketNumber: `DSP-${input.periodTag}-${String(seq).padStart(3, '0')}`,
      salesId: input.salesId,
      clientRequestId: input.clientRequestId,
      category: input.category,
      saleReference: input.saleReference,
      description: input.description,
      expectedAmount: input.expectedAmount,
      status: 'submitted',
      adminNote: null,
      createdAt: new Date(),
    };
    this.disputesById.set(dispute.id, dispute);
    this.disputeIdsByClientRequestId.set(dispute.clientRequestId, dispute.id);
    return dispute;
  }
}

/** Baris mentah tabel commission_items dari driver pg. */
interface CommissionItemRow {
  item_id: string;
  sales_id: string;
  sale_id: string | null;
  activity_id: string | null;
  period: string;
  reference_number: string;
  transaction_type: string;
  source_label: string;
  product_name: string;
  sale_amount: string | number;
  rate_percent: string | number;
  commission_amount: string | number;
  rule_version: string;
  at: Date;
  status: string;
  note: string | null;
  payout_id: string | null;
}

/** Memetakan baris database menjadi CommissionItem. */
function toCommissionItem(row: CommissionItemRow): CommissionItem {
  return {
    id: row.item_id,
    salesId: row.sales_id,
    saleId: row.sale_id,
    activityId: row.activity_id,
    period: row.period,
    referenceNumber: row.reference_number,
    transactionType: row.transaction_type,
    sourceLabel: row.source_label,
    productName: row.product_name,
    saleAmount: Number(row.sale_amount),
    ratePercent: Number(row.rate_percent),
    commissionAmount: Number(row.commission_amount),
    ruleVersion: row.rule_version,
    at: row.at,
    status: row.status,
    note: row.note,
    payoutId: row.payout_id,
  };
}

/** Kolom standar tabel commission_items. */
const SELECT_ITEM = `SELECT item_id, sales_id, sale_id, activity_id, period,
  reference_number, transaction_type, source_label, product_name, sale_amount,
  rate_percent, commission_amount, rule_version, at, status, note, payout_id
  FROM commission_items`;

/** Klausa WHERE rincian komisi; urutan parameter mengikuti argumen. */
function itemFilterWhere(
  filters: CommissionItemFilters,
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
  if (filters.period) {
    const param = next();
    values.push(filters.period);
    conditions.push(`period = ${param}`);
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
      `(reference_number ILIKE ${pattern} OR source_label ILIKE ${pattern} ` +
        `OR product_name ILIKE ${pattern} OR rule_version ILIKE ${pattern})`,
    );
  }
  return { text: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', values };
}

/** Baris mentah tabel payouts dari driver pg. */
interface PayoutRow {
  payout_id: string;
  payout_number: string;
  sales_id: string;
  period_label: string;
  scheduled_date: Date | string | null;
  paid_at: Date | null;
  status: string;
  gross_amount: string | number;
  tax_deduction: string | number;
  admin_fee: string | number;
  net_amount: string | number;
  bank_name: string;
  account_number: string;
  account_holder: string;
  transfer_reference: string | null;
  failed_reason: string | null;
}

/** Memetakan baris database menjadi Payout. */
function toPayout(row: PayoutRow): Payout {
  return {
    id: row.payout_id,
    payoutNumber: row.payout_number,
    salesId: row.sales_id,
    periodLabel: row.period_label,
    scheduledDate: toIsoDate(row.scheduled_date),
    paidAt: row.paid_at,
    status: row.status,
    grossAmount: Number(row.gross_amount),
    taxDeduction: Number(row.tax_deduction),
    adminFee: Number(row.admin_fee),
    netAmount: Number(row.net_amount),
    bankName: row.bank_name,
    accountNumber: row.account_number,
    accountHolder: row.account_holder,
    transferReference: row.transfer_reference,
    failedReason: row.failed_reason,
  };
}

/** Kolom standar tabel payouts. */
const SELECT_PAYOUT = `SELECT payout_id, payout_number, sales_id, period_label,
  scheduled_date, paid_at, status, gross_amount, tax_deduction, admin_fee,
  net_amount, bank_name, account_number, account_holder, transfer_reference,
  failed_reason FROM payouts`;

/** Baris mentah tabel commission_disputes dari driver pg. */
interface DisputeRow {
  dispute_id: string;
  ticket_number: string;
  sales_id: string;
  client_request_id: string;
  category: string;
  sale_reference: string;
  description: string;
  expected_amount: string | number | null;
  status: string;
  admin_note: string | null;
  created_at: Date;
}

/** Memetakan baris database menjadi CommissionDispute. */
function toDispute(row: DisputeRow): CommissionDispute {
  return {
    id: row.dispute_id,
    ticketNumber: row.ticket_number,
    salesId: row.sales_id,
    clientRequestId: row.client_request_id,
    category: row.category,
    saleReference: row.sale_reference,
    description: row.description,
    expectedAmount: row.expected_amount === null ? null : Number(row.expected_amount),
    status: row.status,
    adminNote: row.admin_note,
    createdAt: row.created_at,
  };
}

/** Penyimpanan komisi di PostgreSQL memakai pool pg. */
export class PgCommissionRepository implements CommissionRepository {
  constructor(private readonly pool: Pool) {}

  /** Menjumlahkan komisi per kelompok dalam satu query agregat. */
  async sumCommissionsByStatus(
    scopeSalesId: string | null,
    period: string,
  ): Promise<{ estimated: number; approved: number; paid: number }> {
    const values: unknown[] = [period];
    const scope = scopeSalesId ? 'AND sales_id = $2' : '';
    if (scopeSalesId) values.push(scopeSalesId);
    const { rows } = await this.pool.query<{
      estimated: string | null;
      approved: string | null;
      paid: string | null;
    }>(
      `SELECT
         COALESCE(SUM(commission_amount) FILTER (WHERE status IN ('estimated', 'eligible')), 0) AS estimated,
         COALESCE(SUM(commission_amount) FILTER (WHERE status IN ('approved', 'scheduled')), 0) AS approved,
         COALESCE(SUM(commission_amount) FILTER (WHERE status = 'paid'), 0) AS paid
       FROM commission_items WHERE period = $1 ${scope}`,
      values,
    );
    const row = rows[0];
    return {
      estimated: Number(row?.estimated ?? 0),
      approved: Number(row?.approved ?? 0),
      paid: Number(row?.paid ?? 0),
    };
  }

  /** Mengambil payout terjadwal terdekat yang belum selesai. */
  async findNextPayoutDate(scopeSalesId: string | null): Promise<string | null> {
    const values: unknown[] = [];
    const scope = scopeSalesId ? 'AND sales_id = $1' : '';
    if (scopeSalesId) values.push(scopeSalesId);
    const { rows } = await this.pool.query<{ scheduled_date: Date | string | null }>(
      `SELECT MIN(scheduled_date) AS scheduled_date FROM payouts
       WHERE status IN ('preparing', 'pending_approval', 'approved', 'processing')
         AND scheduled_date >= CURRENT_DATE ${scope}`,
      values,
    );
    return toIsoDate(rows[0]?.scheduled_date ?? null);
  }

  /** Menghitung rincian yang cocok di Postgres. */
  async countCommissionItems(
    filters: CommissionItemFilters,
    scopeSalesId: string | null,
  ): Promise<number> {
    const where = itemFilterWhere(filters, scopeSalesId, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM commission_items ${where.text}`,
      where.values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman rincian yang cocok di Postgres. */
  async listCommissionItems(input: ListCommissionItemsInput): Promise<CommissionItem[]> {
    const where = itemFilterWhere(input, input.scopeSalesId, 1);
    const values = [...where.values, input.limit, input.offset];
    const limitParam = where.values.length + 1;
    const offsetParam = where.values.length + 2;
    const { rows } = await this.pool.query<CommissionItemRow>(
      `${SELECT_ITEM} ${where.text} ORDER BY at DESC, item_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map(toCommissionItem);
  }

  /** Menghitung payout yang cocok di Postgres. */
  async countPayouts(status: string | undefined, scopeSalesId: string | null): Promise<number> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (scopeSalesId) {
      values.push(scopeSalesId);
      conditions.push(`sales_id = $${values.length}`);
    }
    if (status && status !== 'all') {
      values.push(status);
      conditions.push(`status = $${values.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM payouts ${where}`,
      values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman payout di Postgres beserta hitungan itemnya. */
  async listPayouts(input: ListPayoutsInput): Promise<PayoutListRow[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (input.scopeSalesId) {
      values.push(input.scopeSalesId);
      conditions.push(`p.sales_id = $${values.length}`);
    }
    if (input.status && input.status !== 'all') {
      values.push(input.status);
      conditions.push(`p.status = $${values.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    values.push(input.limit, input.offset);
    const limitParam = values.length - 1;
    const offsetParam = values.length;
    const { rows } = await this.pool.query<PayoutRow & { items_count: string }>(
      `SELECT p.payout_id, p.payout_number, p.sales_id, p.period_label, p.scheduled_date,
         p.paid_at, p.status, p.gross_amount, p.tax_deduction, p.admin_fee, p.net_amount,
         p.bank_name, p.account_number, p.account_holder, p.transfer_reference, p.failed_reason,
         (SELECT COUNT(*) FROM commission_items i WHERE i.payout_id = p.payout_id) AS items_count
       FROM payouts p ${where}
       ORDER BY p.scheduled_date DESC NULLS LAST, p.payout_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map((row) => ({ ...toPayout(row), itemsCount: Number(row.items_count) }));
  }

  /** Mengambil satu payout di Postgres beserta hitungan itemnya. */
  async findPayoutById(id: string): Promise<PayoutListRow | null> {
    const { rows } = await this.pool.query<PayoutRow & { items_count: string }>(
      `SELECT p.payout_id, p.payout_number, p.sales_id, p.period_label, p.scheduled_date,
         p.paid_at, p.status, p.gross_amount, p.tax_deduction, p.admin_fee, p.net_amount,
         p.bank_name, p.account_number, p.account_holder, p.transfer_reference, p.failed_reason,
         (SELECT COUNT(*) FROM commission_items i WHERE i.payout_id = p.payout_id) AS items_count
       FROM payouts p WHERE p.payout_id = $1`,
      [id],
    );
    const row = rows[0];
    return row ? { ...toPayout(row), itemsCount: Number(row.items_count) } : null;
  }

  /** Mengambil rincian satu payout di Postgres. */
  async listPayoutItems(payoutId: string): Promise<CommissionItem[]> {
    const { rows } = await this.pool.query<CommissionItemRow>(
      `${SELECT_ITEM} WHERE payout_id = $1 ORDER BY at DESC, item_id ASC`,
      [payoutId],
    );
    return rows.map(toCommissionItem);
  }

  /** Menghitung sengketa dalam cakupan di Postgres. */
  async countDisputes(scopeSalesId: string | null): Promise<number> {
    const where = scopeSalesId ? 'WHERE sales_id = $1' : '';
    const values = scopeSalesId ? [scopeSalesId] : [];
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM commission_disputes ${where}`,
      values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman sengketa di Postgres, terbaru dulu. */
  async listDisputes(input: ListDisputesInput): Promise<CommissionDispute[]> {
    const where = input.scopeSalesId ? 'WHERE sales_id = $1' : '';
    const values: unknown[] = input.scopeSalesId ? [input.scopeSalesId] : [];
    values.push(input.limit, input.offset);
    const limitParam = values.length - 1;
    const offsetParam = values.length;
    const { rows } = await this.pool.query<DisputeRow>(
      `SELECT dispute_id, ticket_number, sales_id, client_request_id, category,
         sale_reference, description, expected_amount, status, admin_note, created_at
       FROM commission_disputes ${where}
       ORDER BY created_at DESC, dispute_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map(toDispute);
  }

  /** Mengambil sengketa di Postgres berdasarkan idempotency key. */
  async findDisputeByClientRequestId(clientRequestId: string): Promise<CommissionDispute | null> {
    const { rows } = await this.pool.query<DisputeRow>(
      `SELECT dispute_id, ticket_number, sales_id, client_request_id, category,
         sale_reference, description, expected_amount, status, admin_note, created_at
       FROM commission_disputes WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toDispute(row) : null;
  }

  /**
   * Menyimpan sengketa dengan nomor tiket atomik: counter per periode
   * naik via upsert dalam transaksi yang sama dengan insert tiket.
   */
  async createDispute(input: CreateDisputeRecord): Promise<CommissionDispute> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: seqRows } = await client.query<{ last_seq: number }>(
        `INSERT INTO dispute_counters (period, last_seq) VALUES ($1, 1)
         ON CONFLICT (period) DO UPDATE SET last_seq = dispute_counters.last_seq + 1
         RETURNING last_seq`,
        [input.periodTag],
      );
      const seq = seqRows[0]?.last_seq ?? 1;
      const ticketNumber = `DSP-${input.periodTag}-${String(seq).padStart(3, '0')}`;
      const { rows } = await client.query<DisputeRow>(
        `INSERT INTO commission_disputes (dispute_id, ticket_number, sales_id,
           client_request_id, category, sale_reference, description,
           expected_amount, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'submitted')
         RETURNING dispute_id, ticket_number, sales_id, client_request_id, category,
           sale_reference, description, expected_amount, status, admin_note, created_at`,
        [
          randomUUID(),
          ticketNumber,
          input.salesId,
          input.clientRequestId,
          input.category,
          input.saleReference,
          input.description,
          input.expectedAmount,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan sengketa');
      }
      await client.query('COMMIT');
      return toDispute(row);
    } catch (err) {
      await client.query('ROLLBACK');
      // 23505 = clientRequestId dipakai request lain yang balapan.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Sengketa sudah pernah diajukan');
      }
      throw err;
    } finally {
      client.release();
    }
  }
}
