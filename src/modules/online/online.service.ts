import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { isStaffMember } from '../../shared/access.js';
import type { Pagination } from '../../shared/envelope.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { paginate } from '../../shared/pagination.js';
import type { AuthUserRepository } from '../auth/auth.repository.js';
import type { CatalogRepository } from '../catalog/catalog.repository.js';
import {
  MAX_EVIDENCE_TOTAL_BYTES,
  ONLINE_TYPE_FULL_LABELS,
  ONLINE_TYPE_LABELS,
  type CreateOnlineInput,
  type ListOnlineQuery,
  type OnlineDetailBody,
  type OnlineSummaryBody,
} from './online.schemas.js';
import type {
  OnlineActivity,
  OnlineEvent,
  OnlineEvidence,
  OnlineRepository,
} from './online.repository.js';

/** Hasil daftar aktivitas beserta pagination untuk respons. */
export interface OnlineListResult {
  items: OnlineSummaryBody[];
  pagination: Pagination;
}

/** Hasil ajukan aktivitas: detail plus flag baru. */
export interface CreatedOnlineResult {
  activity: OnlineDetailBody;
  created: boolean;
}

/** Penonton daftar: id user plus role dari token. */
export interface OnlineViewer {
  userId: string;
  roles: string[];
}

/** Jumlah hari per periode tanggal daftar aktivitas. */
const PERIOD_DAYS: Record<string, number | null> = { all: null, '7d': 7, '30d': 30 };

/** Pola path upload aman: folder/namafile tanpa traversal. */
const SAFE_UPLOAD_PATH = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/;

/**
 * Mengambil ukuran file upload lokal dari URL publiknya; null bila URL
 * bukan file upload lokal atau berkasnya tidak ada.
 */
export async function localUploadBytes(uploadDir: string, fileUrl: string): Promise<number | null> {
  let pathname: string;
  try {
    pathname = new URL(fileUrl).pathname;
  } catch {
    return null;
  }
  const prefix = '/uploads/';
  if (!pathname.startsWith(prefix)) {
    return null;
  }
  const relative = pathname.slice(prefix.length);
  if (!SAFE_UPLOAD_PATH.test(decodeURIComponent(relative))) {
    return null;
  }
  try {
    const stats = await stat(join(uploadDir, relative));
    return stats.isFile() ? stats.size : null;
  } catch {
    return null;
  }
}

/** Mengubah aktivitas menjadi ringkasan kartu daftar. */
export function toOnlineSummaryBody(activity: OnlineActivity): OnlineSummaryBody {
  return {
    activity_id: activity.id,
    type: activity.type as OnlineSummaryBody['type'],
    title: activity.title,
    platform: activity.platform,
    at: activity.at.toISOString(),
    status: activity.status as OnlineSummaryBody['status'],
    reason: activity.reason,
  };
}

/** Mengubah bukti database menjadi respons. */
export function toOnlineEvidenceBody(evidence: OnlineEvidence): OnlineDetailBody['evidence'][number] {
  return {
    id: evidence.id,
    label: evidence.name ?? 'Bukti aktivitas',
    url: evidence.fileUrl,
    kind: evidence.kind as 'image' | 'video',
    sizeBytes: evidence.sizeBytes,
  };
}

/** Mengubah event database menjadi entri timeline respons. */
export function toOnlineEventBody(event: OnlineEvent): OnlineDetailBody['timeline'][number] {
  return {
    status: event.status as OnlineDetailBody['timeline'][number]['status'],
    at: event.at.toISOString(),
    actor: event.actorName,
    ...(event.note ? { note: event.note } : {}),
  };
}

/** Logika bisnis aktivitas digital: daftar, detail, dan ajukan. */
export class OnlineService {
  constructor(
    private readonly activities: OnlineRepository,
    private readonly products: CatalogRepository,
    private readonly users: AuthUserRepository,
    private readonly uploadDir: string,
  ) {}

  /** Mengambil halaman aktivitas dalam cakupan penonton. */
  async listActivities(query: ListOnlineQuery, viewer: OnlineViewer): Promise<OnlineListResult> {
    const staff = isStaffMember(viewer.roles);
    if (query.salesId && !staff && query.salesId !== viewer.userId) {
      throw new ForbiddenError('Filter sales lain hanya untuk staf.');
    }
    const scopeSalesId = staff ? (query.salesId ?? null) : viewer.userId;
    const days = PERIOD_DAYS[query.period] ?? null;
    const filters = {
      q: query.q,
      type: query.type,
      status: query.status,
      since: days === null ? null : new Date(Date.now() - days * 24 * 60 * 60 * 1000),
    };
    const total = await this.activities.countActivities(filters, scopeSalesId);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.activities.listActivities({
      ...filters,
      scopeSalesId,
      limit: query.per_page,
      offset,
    });
    return { items: rows.map(toOnlineSummaryBody), pagination };
  }

  /** Mengambil detail satu aktivitas; di luar cakupan dibalas 404. */
  async getActivityDetail(id: string, viewer: OnlineViewer): Promise<OnlineDetailBody> {
    const activity = await this.findScopedActivity(id, viewer);
    if (!activity) {
      throw new NotFoundError('Aktivitas tidak ditemukan');
    }
    return this.buildActivityDetail(activity);
  }

  /**
   * Mengajukan aktivitas baru: idempotent per clientRequestId, produk
   * harus aktif, total bukti maksimal 50 MB, revisionOf menjadi versi baru.
   */
  async createActivity(
    viewerUserId: string,
    viewer: OnlineViewer,
    input: CreateOnlineInput,
  ): Promise<CreatedOnlineResult> {
    const existing = await this.activities.findActivityByClientRequestId(input.clientRequestId);
    if (existing) {
      if (existing.salesId !== viewerUserId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return { activity: await this.buildActivityDetail(existing), created: false };
    }
    const product = await this.products.findProductById(input.productId);
    if (!product) {
      throw new NotFoundError(`Produk ${input.productId} tidak ditemukan`);
    }
    let version = 1;
    if (input.revisionOf) {
      const parent = await this.findScopedActivity(input.revisionOf, viewer);
      if (!parent) {
        throw new NotFoundError('Aktivitas yang diperbaiki tidak ditemukan');
      }
      if (parent.status !== 'needs_revision') {
        throw new ConflictError('Hanya aktivitas yang diminta perbaikan yang bisa direvisi');
      }
      version = parent.version + 1;
    }
    const evidence = await this.resolveEvidenceSizes(input.evidence);
    const totalBytes = evidence.reduce((sum, item) => sum + (item.sizeBytes ?? 0), 0);
    if (totalBytes > MAX_EVIDENCE_TOTAL_BYTES) {
      throw new BadRequestError('Total ukuran bukti melebihi 50 MB');
    }
    const owner = await this.users.findById(viewerUserId);
    const activity = await this.activities.createActivityFull({
      salesId: viewerUserId,
      clientRequestId: input.clientRequestId,
      type: input.type,
      title: `${ONLINE_TYPE_LABELS[input.type]} – ${product.name}`,
      platform: input.platform.trim(),
      productId: product.id,
      productName: product.name,
      productSku: product.sku,
      at: new Date(input.at),
      description: input.description,
      extra: input.extra,
      schemaVersion: input.schemaVersion,
      status: 'submitted',
      revisionOf: input.revisionOf ?? null,
      version,
      actorName: owner?.name ?? 'Sales',
      evidence,
    });
    return { activity: await this.buildActivityDetail(activity), created: true };
  }

  /** Mengambil aktivitas bila ada dan berada dalam cakupan penonton. */
  private async findScopedActivity(id: string, viewer: OnlineViewer): Promise<OnlineActivity | null> {
    const activity = await this.activities.findActivityById(id);
    if (!activity) {
      return null;
    }
    if (!isStaffMember(viewer.roles) && activity.salesId !== viewer.userId) {
      return null;
    }
    return activity;
  }

  /**
   * Melengkapi ukuran tiap bukti: pakai sizeBytes kiriman bila ada,
   * kalau tidak baca ukuran file upload lokal; null bila tak diketahui.
   */
  private async resolveEvidenceSizes(
    evidence: CreateOnlineInput['evidence'],
  ): Promise<{ url: string; kind: string; name: string | null; sizeBytes: number | null }[]> {
    const resolved = [];
    for (const item of evidence) {
      let sizeBytes = item.sizeBytes ?? null;
      if (sizeBytes === null) {
        sizeBytes = await localUploadBytes(this.uploadDir, item.url);
      }
      resolved.push({ url: item.url, kind: item.kind, name: item.name ?? null, sizeBytes });
    }
    return resolved;
  }

  /** Merakit respons detail lengkap dengan bukti dan timeline. */
  private async buildActivityDetail(activity: OnlineActivity): Promise<OnlineDetailBody> {
    const [evidence, events] = await Promise.all([
      this.activities.listEvidence(activity.id),
      this.activities.listEvents(activity.id),
    ]);
    return {
      ...toOnlineSummaryBody(activity),
      typeLabel: ONLINE_TYPE_FULL_LABELS[activity.type] ?? activity.type,
      product: { name: activity.productName, sku: activity.productSku },
      description: activity.description,
      info: [
        { label: 'Tanggal Aktivitas', value: activity.at.toISOString() },
        { label: 'Platform', value: activity.platform },
        { label: 'Produk Terkait', value: `${activity.productName} (${activity.productSku})` },
        ...Object.entries(activity.extra).map(([key, value]) => ({
          label: EXTRA_FIELD_LABELS[key] ?? key,
          value: key === 'cost' ? formatRupiah(value) : value,
        })),
      ],
      metrics: buildMetricsFromExtra(activity.type, activity.extra),
      extra: activity.extra,
      evidence: evidence.map(toOnlineEvidenceBody),
      timeline: events.map(toOnlineEventBody),
      version: activity.version,
    };
  }
}

/** Label manusiawi isian khusus cerminan formConfig aplikasi. */
const EXTRA_FIELD_LABELS: Record<string, string> = {
  link: 'Tautan',
  durationMinutes: 'Durasi Live (menit)',
  peakViewers: 'Penonton Puncak',
  cost: 'Biaya Iklan (Rp)',
  results: 'Hasil Iklan (jumlah leads)',
  customers: 'Jumlah Pelanggan Dihubungi',
  followUp: 'Tindak Lanjut',
  shopName: 'Nama Toko',
  promoType: 'Jenis Promosi',
};

/** Format angka gaya Indonesia: 1500000 menjadi 1.500.000. */
function formatGroupedNumber(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) {
    return value;
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Format Rupiah dari string angka: 1500000 menjadi Rp1.500.000. */
function formatRupiah(value: string): string {
  return `Rp${formatGroupedNumber(value)}`;
}

/**
 * Metrik kartu Performa dari isian sales (bukan terverifikasi otomatis):
 * hanya isian angka yang ditampilkan; posting/marketplace tanpa angka
 * mengembalikan daftar kosong agar kartu disembunyikan klien.
 */
function buildMetricsFromExtra(
  type: string,
  extra: Record<string, string>,
): { label: string; value: string; icon: string }[] {
  const metrics: { label: string; value: string; icon: string }[] = [];
  if (type === 'live') {
    if (extra.durationMinutes) {
      metrics.push({
        label: 'Durasi',
        value: `${formatGroupedNumber(extra.durationMinutes)} mnt`,
        icon: 'eye-outline',
      });
    }
    if (extra.peakViewers) {
      metrics.push({
        label: 'Penonton Puncak',
        value: formatGroupedNumber(extra.peakViewers),
        icon: 'people-outline',
      });
    }
  } else if (type === 'ads') {
    if (extra.cost) {
      metrics.push({ label: 'Biaya', value: formatRupiah(extra.cost), icon: 'cash-outline' });
    }
    if (extra.results) {
      metrics.push({
        label: 'Leads',
        value: formatGroupedNumber(extra.results),
        icon: 'people-outline',
      });
    }
  } else if (type === 'chat') {
    if (extra.customers) {
      metrics.push({
        label: 'Pelanggan',
        value: formatGroupedNumber(extra.customers),
        icon: 'chatbubble-outline',
      });
    }
  }
  return metrics;
}
