import {
  periodLabelId,
  periodRangeLabelId,
  periodStartUtc,
  remainingDaysInPeriod,
  toJakartaPeriod,
} from '../../shared/dates.js';
import { ONLINE_TYPE_FULL_LABELS } from '../online/online.schemas.js';
import type { OnlineRepository } from '../online/online.repository.js';
import type { AccountRepository } from '../account/account.repository.js';
import type { NotificationRepository } from '../notifications/notifications.repository.js';
import type { SaleRepository } from '../sales/sales.repository.js';
import type { VisitRepository } from '../visits/visits.repository.js';
import type {
  HomeResponseBody,
  OnlineSummaryDataBody,
  RecentActivityBody,
  TargetPeriodBody,
} from './dashboard.schemas.js';
import type { DashboardRepository } from './dashboard.repository.js';

/** Metadata metrik KPI FL cerminan aplikasi. */
const FL_METRICS = [
  {
    id: 'visits',
    title: 'Kunjungan Toko',
    description: 'Jumlah kunjungan fisik dengan koordinat GPS dan foto bukti.',
    unit: 'kunjungan',
    sourceActionLabel: 'Lihat Riwayat Kunjungan',
  },
  {
    id: 'sales',
    title: 'Penjualan Tervalidasi',
    description: 'Total transaksi penjualan nota toko yang telah berstatus Tervalidasi.',
    unit: 'Rupiah',
    isCurrency: true,
    sourceActionLabel: 'Lihat Daftar Penjualan',
  },
  {
    id: 'stores',
    title: 'Toko Aktif Terlayani',
    description: 'Toko mitra yang aktif dikunjungi dan melakukan pemesanan dalam periode ini.',
    unit: 'toko',
    sourceActionLabel: 'Lihat Daftar Toko',
  },
];

/** Metadata metrik KPI OL cerminan aplikasi. */
const OL_METRICS = [
  {
    id: 'activities',
    title: 'Aktivitas Promosi Disetujui',
    description: 'Total aktivitas promosi digital yang telah ditinjau dan Disetujui oleh RM/SH.',
    unit: 'aktivitas',
    sourceActionLabel: 'Lihat Riwayat Aktivitas',
  },
];

const FL_NOTES =
  'Realisasi penjualan hanya memperhitungkan transaksi berstatus Tervalidasi (D03). ' +
  'Transaksi yang masih dalam review tidak dimasukkan ke dalam pencapaian.';

/** Logika bisnis dashboard: beranda, ringkasan online, dan target KPI. */
export class DashboardService {
  constructor(
    private readonly dashboard: DashboardRepository,
    private readonly visits: VisitRepository,
    private readonly sales: SaleRepository,
    private readonly online: OnlineRepository,
    private readonly accounts: AccountRepository,
    private readonly notifications: NotificationRepository,
  ) {}

  /**
   * Mengambil data beranda sesuai channel (default ikut profil; HY
   * memakai FL sampai mobile memilih mode eksplisit).
   */
  async getHome(userId: string, channel: 'FL' | 'OL' | undefined): Promise<HomeResponseBody> {
    const profile = await this.accounts.findSalesProfileByUserId(userId);
    const resolved = channel ?? (profile?.channel === 'OL' ? 'OL' : 'FL');
    const hasUnread = await this.hasUnreadNotifications(userId, profile?.channel ?? null);
    if (resolved === 'OL') {
      const [summary, recent] = await Promise.all([
        this.buildOnlineSummary(userId),
        this.online.listActivities({
          scopeSalesId: userId,
          limit: 3,
          offset: 0,
        }),
      ]);
      return {
        channel: 'OL',
        data: {
          name: profile?.name ?? '',
          salesCode: profile?.salesCode ?? '',
          channelLabel: profile?.channelLabel ?? 'Sales Online (OL)',
          hasUnreadNotifications: hasUnread,
          summary,
          recent: recent.map((activity) => ({
            activity_id: activity.id,
            type: activity.type,
            title: activity.title,
            platform: activity.platform,
            at: activity.at.toISOString(),
            status: activity.status,
            reason: activity.reason,
          })),
        },
      };
    }
    const period = toJakartaPeriod(new Date());
    const [visitsToday, activeStores, target, unpaid, recent] = await Promise.all([
      this.dashboard.countVisitsToday(userId),
      this.dashboard.countActiveStores(userId),
      this.buildTarget(userId, 'FL', period),
      this.dashboard.sumUnpaidCommissions(userId, period),
      this.buildRecentActivities(userId),
    ]);
    return {
      channel: 'FL',
      data: {
        salesCode: profile?.salesCode ?? '',
        channelLabel: profile?.channelLabel ?? 'Sales Lapangan (FL)',
        hasUnreadNotifications: hasUnread,
        visitsToday,
        activeStores,
        targetPercent: target.overallPercent,
        estimatedCommission: unpaid,
        recent,
      },
    };
  }

  /** Mengambil ringkasan performa online periode berjalan. */
  async getOnlineSummary(userId: string): Promise<OnlineSummaryDataBody> {
    return this.buildOnlineSummary(userId);
  }

  /** Mengambil target KPI satu periode dan channel. */
  async getTarget(
    userId: string,
    channel: 'FL' | 'OL' | undefined,
    period: string | undefined,
  ): Promise<TargetPeriodBody> {
    const profile = await this.accounts.findSalesProfileByUserId(userId);
    const resolved = channel ?? (profile?.channel === 'OL' ? 'OL' : 'FL');
    return this.buildTarget(userId, resolved, period ?? toJakartaPeriod(new Date()));
  }

  /** Mengecek badge notifikasi: ada terlihat belum dibaca. */
  private async hasUnreadNotifications(userId: string, userChannel: string | null): Promise<boolean> {
    const unread = await this.notifications.countUnread(userId, userChannel);
    return unread > 0;
  }

  /** Menyusun ringkasan online periode berjalan + tren vs bulan lalu. */
  private async buildOnlineSummary(userId: string): Promise<OnlineSummaryDataBody> {
    const period = toJakartaPeriod(new Date());
    const since = periodStartUtc(period);
    const [year, month] = period.split('-').map(Number);
    const prevSince =
      month === 1
        ? new Date(Date.UTC(year - 1, 11, 1))
        : new Date(Date.UTC(year, month - 2, 1));
    const [counts, previous, targets] = await Promise.all([
      this.dashboard.countOnlineByStatus(userId, since),
      this.dashboard.countOnlinePrevious(userId, prevSince, since),
      this.dashboard.getTargets('OL', period),
    ]);
    const target = targets.find((row) => row.metric === 'activities')?.value ?? 0;
    return {
      total: counts.total,
      approved: counts.approved,
      inReview: counts.inReview,
      rejected: counts.rejected,
      byType: {
        posting: counts.byType.posting ?? 0,
        live: counts.byType.live ?? 0,
        ads: counts.byType.ads ?? 0,
        chat: counts.byType.chat ?? 0,
        marketplace: counts.byType.marketplace ?? 0,
      },
      target,
      targetPercent: target > 0 ? Math.min(100, Math.round((counts.approved / target) * 100)) : 0,
      totalTrend: trendOf(counts.total, previous.total),
      approvedTrend: trendOf(counts.approved, previous.approved),
    };
  }

  /** Menyusun target KPI satu periode dan channel. */
  private async buildTarget(
    userId: string,
    channel: 'FL' | 'OL',
    period: string,
  ): Promise<TargetPeriodBody> {
    const since = periodStartUtc(period);
    const targets = await this.dashboard.getTargets(channel, period);
    const targetOf = (metric: string): number =>
      targets.find((row) => row.metric === metric)?.value ?? 0;
    if (channel === 'OL') {
      const [counts, approvedByType] = await Promise.all([
        this.dashboard.countOnlineByStatus(userId, since),
        this.dashboard.countOnlineApprovedByType(userId, since),
      ]);
      const target = targetOf('activities');
      const breakdownTargets =
        targets.find((row) => row.metric === 'activities')?.breakdown ?? {};
      const metrics = OL_METRICS.map((meta) => ({
        ...meta,
        achieved: counts.approved,
        target,
      }));
      return {
        periodName: periodLabelId(period),
        dateRange: periodRangeLabelId(period),
        remainingDays: remainingDaysInPeriod(period, new Date()),
        overallPercent: overallPercentOf(metrics),
        channel: 'OL',
        metrics,
        onlineTypeBreakdown: (Object.keys(ONLINE_TYPE_FULL_LABELS) as string[]).map((type) => ({
          type,
          label: ONLINE_TYPE_FULL_LABELS[type] ?? type,
          achieved: type === 'posting' || type === 'live' || type === 'ads' || type === 'chat' || type === 'marketplace'
            ? (approvedByType[type] ?? 0)
            : 0,
          target: breakdownTargets[type] ?? 0,
        })),
        notes:
          'Sesuai BRD M17 & M34: Hanya aktivitas dengan status Disetujui yang dihitung pada pencapaian target.',
      };
    }
    const [visits, salesTotal, stores] = await Promise.all([
      this.dashboard.countVisitsInPeriod(userId, since),
      this.dashboard.sumValidatedSalesInPeriod(userId, since),
      this.dashboard.countDistinctStoresInPeriod(userId, since),
    ]);
    const achievedById: Record<string, number> = { visits, sales: salesTotal, stores };
    const metrics = FL_METRICS.map((meta) => ({
      ...meta,
      achieved: achievedById[meta.id] ?? 0,
      target: targetOf(meta.id),
    }));
    return {
      periodName: periodLabelId(period),
      dateRange: periodRangeLabelId(period),
      remainingDays: remainingDaysInPeriod(period, new Date()),
      overallPercent: overallPercentOf(metrics),
      channel: 'FL',
      metrics,
      notes: FL_NOTES,
    };
  }

  /** Mengambil 5 aktivitas terbaru gabungan kunjungan + penjualan. */
  private async buildRecentActivities(userId: string): Promise<RecentActivityBody[]> {
    const [visits, sales] = await Promise.all([
      this.visits.listVisits({ scopeSalesId: userId, limit: 5, offset: 0 }),
      this.sales.listSales({ scopeSalesId: userId, limit: 5, offset: 0 }),
    ]);
    const firstItems = await this.sales.listFirstItemsForSales(sales.map((sale) => sale.id));
    const subtitleBySaleId = new Map(
      firstItems.map((item) => [item.saleId, `${item.name} ${item.quantity} ${item.unit}`]),
    );
    const merged = [
      ...visits.map((visit) => ({
        id: visit.id,
        kind: 'visit' as const,
        title: 'Kunjungan Toko',
        subtitle: visit.storeName,
        time: visit.at.toISOString(),
        at: visit.at.getTime(),
        status: mapVisitStatus(visit.status),
      })),
      ...sales.map((sale) => ({
        id: sale.id,
        kind: 'sale' as const,
        title: 'Input Penjualan',
        subtitle: subtitleBySaleId.get(sale.id) ?? sale.customerName,
        time: sale.at.toISOString(),
        at: sale.at.getTime(),
        status: mapSaleStatus(sale.status),
      })),
    ];
    return merged
      .sort((a, b) => b.at - a.at)
      .slice(0, 5)
      .map(({ at: _at, ...rest }) => rest);
  }
}

/** Persentase satu metrik: 0 bila target kosong (cerminan aplikasi). */
function kpiPercent(achieved: number, target: number): number {
  if (target <= 0) return 0;
  return Math.max(0, Math.round((achieved / target) * 100));
}

/** Total pencapaian: rata-rata persentase per metrik. */
function overallPercentOf(metrics: { achieved: number; target: number }[]): number {
  if (metrics.length === 0) return 0;
  const sum = metrics.reduce((total, metric) => total + kpiPercent(metric.achieved, metric.target), 0);
  return Math.round(sum / metrics.length);
}

/** Tren dibanding periode lalu; null bila baseline kosong. */
function trendOf(
  current: number,
  previous: number,
): { percent: number; direction: 'up' | 'down' | 'flat' } | null {
  if (previous <= 0) return null;
  const percent = Math.round(((current - previous) / previous) * 100);
  return {
    percent: Math.abs(percent),
    direction: percent > 0 ? 'up' : percent < 0 ? 'down' : 'flat',
  };
}

/** Memetakan status kunjungan ke status ringkas beranda. */
function mapVisitStatus(status: string): 'approved' | 'review' | 'needs_revision' | 'rejected' {
  if (status === 'approved') return 'approved';
  if (status === 'needs_revision') return 'needs_revision';
  if (status === 'rejected') return 'rejected';
  return 'review';
}

/** Memetakan status penjualan ke status ringkas beranda. */
function mapSaleStatus(status: string): 'validated' | 'review' | 'needs_revision' | 'rejected' {
  if (status === 'validated') return 'validated';
  if (status === 'needs_revision') return 'needs_revision';
  if (status === 'rejected' || status === 'cancelled') return 'rejected';
  return 'review';
}
