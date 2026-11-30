import type { Pool } from 'pg';

/** Hitungan status aktivitas online satu periode. */
export interface OnlineStatusCounts {
  total: number;
  approved: number;
  inReview: number;
  rejected: number;
  byType: Record<string, number>;
}

/** Satu baris target KPI. */
export interface SalesTarget {
  metric: string;
  value: number;
  breakdown: Record<string, number> | null;
}

/** Kontrak agregat dashboard (satu query per angka, tanpa N+1). */
export interface DashboardRepository {
  /** Menghitung kunjungan hari ini (kalender Jakarta). */
  countVisitsToday(salesId: string): Promise<number>;
  /** Menghitung toko aktif milik sales. */
  countActiveStores(salesId: string): Promise<number>;
  /** Menjumlahkan komisi belum cair satu periode. */
  sumUnpaidCommissions(salesId: string, period: string): Promise<number>;
  /** Menghitung kunjungan sejak tanggal batas. */
  countVisitsInPeriod(salesId: string, since: Date): Promise<number>;
  /** Menjumlahkan penjualan tervalidasi sejak tanggal batas. */
  sumValidatedSalesInPeriod(salesId: string, since: Date): Promise<number>;
  /** Menghitung toko berbeda yang dikunjungi/dijuali sejak batas. */
  countDistinctStoresInPeriod(salesId: string, since: Date): Promise<number>;
  /** Menghitung status aktivitas online sejak tanggal batas. */
  countOnlineByStatus(salesId: string, since: Date): Promise<OnlineStatusCounts>;
  /** Menghitung aktivitas disetujui per jenis sejak tanggal batas. */
  countOnlineApprovedByType(salesId: string, since: Date): Promise<Record<string, number>>;
  /** Menghitung total + disetujui online pada rentang sebelumnya. */
  countOnlinePrevious(salesId: string, prevSince: Date, since: Date): Promise<{ total: number; approved: number }>;
  /** Mengambil target KPI satu channel dan periode. */
  getTargets(channel: string, period: string): Promise<SalesTarget[]>;
}

/** Angka-angka dashboard untuk seed tests. */
export interface DashboardFixtures {
  visitsToday?: number;
  activeStores?: number;
  unpaidCommissions?: number;
  visitsInPeriod?: number;
  validatedSalesInPeriod?: number;
  distinctStoresInPeriod?: number;
  onlineCounts?: OnlineStatusCounts;
  onlinePrevious?: { total: number; approved: number };
  onlineApprovedByType?: Record<string, number>;
  targets?: SalesTarget[];
}

/** Agregat dashboard di memori untuk tests (angka di-seed langsung). */
export class InMemoryDashboardRepository implements DashboardRepository {
  private fixtures: DashboardFixtures = {};

  /** Menanam angka dashboard untuk kebutuhan tests. */
  seedFixtures(fixtures: DashboardFixtures): void {
    this.fixtures = { ...this.fixtures, ...fixtures };
  }

  async countVisitsToday(_salesId: string): Promise<number> {
    return this.fixtures.visitsToday ?? 0;
  }

  async countActiveStores(_salesId: string): Promise<number> {
    return this.fixtures.activeStores ?? 0;
  }

  async sumUnpaidCommissions(_salesId: string, _period: string): Promise<number> {
    return this.fixtures.unpaidCommissions ?? 0;
  }

  async countVisitsInPeriod(_salesId: string, _since: Date): Promise<number> {
    return this.fixtures.visitsInPeriod ?? 0;
  }

  async sumValidatedSalesInPeriod(_salesId: string, _since: Date): Promise<number> {
    return this.fixtures.validatedSalesInPeriod ?? 0;
  }

  async countDistinctStoresInPeriod(_salesId: string, _since: Date): Promise<number> {
    return this.fixtures.distinctStoresInPeriod ?? 0;
  }

  async countOnlineByStatus(_salesId: string, _since: Date): Promise<OnlineStatusCounts> {
    return (
      this.fixtures.onlineCounts ?? {
        total: 0,
        approved: 0,
        inReview: 0,
        rejected: 0,
        byType: { posting: 0, live: 0, ads: 0, chat: 0, marketplace: 0 },
      }
    );
  }

  async countOnlinePrevious(
    _salesId: string,
    _prevSince: Date,
    _since: Date,
  ): Promise<{ total: number; approved: number }> {
    return this.fixtures.onlinePrevious ?? { total: 0, approved: 0 };
  }

  async countOnlineApprovedByType(_salesId: string, _since: Date): Promise<Record<string, number>> {
    return (
      this.fixtures.onlineApprovedByType ?? {
        posting: 0,
        live: 0,
        ads: 0,
        chat: 0,
        marketplace: 0,
      }
    );
  }

  async getTargets(_channel: string, _period: string): Promise<SalesTarget[]> {
    return this.fixtures.targets ?? [];
  }
}

/** Agregat dashboard di PostgreSQL: satu query per angka. */
export class PgDashboardRepository implements DashboardRepository {
  constructor(private readonly pool: Pool) {}

  /** Menghitung kunjungan hari ini (kalender Jakarta eksplisit). */
  async countVisitsToday(salesId: string): Promise<number> {
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM visits
       WHERE sales_id = $1
         AND (at AT TIME ZONE 'Asia/Jakarta')::date = (now() AT TIME ZONE 'Asia/Jakarta')::date`,
      [salesId],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Menghitung toko aktif milik sales. */
  async countActiveStores(salesId: string): Promise<number> {
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM stores WHERE owner_user_id = $1 AND status = 'active'`,
      [salesId],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Menjumlahkan komisi belum cair (estimasi s.d. terjadwal). */
  async sumUnpaidCommissions(salesId: string, period: string): Promise<number> {
    const { rows } = await this.pool.query<{ total: string | null }>(
      `SELECT COALESCE(SUM(commission_amount), 0) AS total FROM commission_items
       WHERE sales_id = $1 AND period = $2
         AND status IN ('estimated', 'eligible', 'approved', 'scheduled')`,
      [salesId, period],
    );
    return Number(rows[0]?.total ?? 0);
  }

  /** Menghitung kunjungan sejak tanggal batas. */
  async countVisitsInPeriod(salesId: string, since: Date): Promise<number> {
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM visits WHERE sales_id = $1 AND at >= $2`,
      [salesId, since],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Menjumlahkan penjualan tervalidasi sejak tanggal batas. */
  async sumValidatedSalesInPeriod(salesId: string, since: Date): Promise<number> {
    const { rows } = await this.pool.query<{ total: string | null }>(
      `SELECT COALESCE(SUM(total), 0) AS total FROM sales
       WHERE sales_id = $1 AND status = 'validated' AND at >= $2`,
      [salesId, since],
    );
    return Number(rows[0]?.total ?? 0);
  }

  /** Menghitung toko berbeda dari kunjungan + penjualan sejak batas. */
  async countDistinctStoresInPeriod(salesId: string, since: Date): Promise<number> {
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(DISTINCT store_id) AS count FROM (
         SELECT store_id FROM visits WHERE sales_id = $1 AND at >= $2
         UNION
         SELECT store_id FROM sales WHERE sales_id = $1 AND at >= $2
       ) AS touched`,
      [salesId, since],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Menghitung status + sebaran jenis aktivitas online sejak batas (draf dikecualikan ala aplikasi). */
  async countOnlineByStatus(salesId: string, since: Date): Promise<OnlineStatusCounts> {
    const { rows } = await this.pool.query<{
      total: string;
      approved: string;
      in_review: string;
      rejected: string;
      posting: string;
      live: string;
      ads: string;
      chat: string;
      marketplace: string;
    }>(
      `SELECT COUNT(*) AS total,
         COUNT(*) FILTER (WHERE status = 'approved') AS approved,
         COUNT(*) FILTER (WHERE status IN ('submitted', 'rm_review', 'awaiting_sh')) AS in_review,
         COUNT(*) FILTER (WHERE status = 'rejected') AS rejected,
         COUNT(*) FILTER (WHERE type = 'posting') AS posting,
         COUNT(*) FILTER (WHERE type = 'live') AS live,
         COUNT(*) FILTER (WHERE type = 'ads') AS ads,
         COUNT(*) FILTER (WHERE type = 'chat') AS chat,
         COUNT(*) FILTER (WHERE type = 'marketplace') AS marketplace
       FROM online_activities WHERE sales_id = $1 AND at >= $2 AND status <> 'draft'`,
      [salesId, since],
    );
    const row = rows[0];
    return {
      total: Number(row?.total ?? 0),
      approved: Number(row?.approved ?? 0),
      inReview: Number(row?.in_review ?? 0),
      rejected: Number(row?.rejected ?? 0),
      byType: {
        posting: Number(row?.posting ?? 0),
        live: Number(row?.live ?? 0),
        ads: Number(row?.ads ?? 0),
        chat: Number(row?.chat ?? 0),
        marketplace: Number(row?.marketplace ?? 0),
      },
    };
  }

  /** Menghitung aktivitas disetujui per jenis sejak tanggal batas. */
  async countOnlineApprovedByType(salesId: string, since: Date): Promise<Record<string, number>> {
    const { rows } = await this.pool.query<{ type: string; count: string }>(
      `SELECT type, COUNT(*) AS count FROM online_activities
       WHERE sales_id = $1 AND status = 'approved' AND at >= $2 GROUP BY type`,
      [salesId, since],
    );
    const byType: Record<string, number> = {
      posting: 0,
      live: 0,
      ads: 0,
      chat: 0,
      marketplace: 0,
    };
    for (const row of rows) {
      byType[row.type] = Number(row.count);
    }
    return byType;
  }

  /** Menghitung total + disetujui online pada rentang sebelumnya. */
  async countOnlinePrevious(
    salesId: string,
    prevSince: Date,
    since: Date,
  ): Promise<{ total: number; approved: number }> {
    const { rows } = await this.pool.query<{ total: string; approved: string }>(
      `SELECT COUNT(*) AS total,
         COUNT(*) FILTER (WHERE status = 'approved') AS approved
       FROM online_activities WHERE sales_id = $1 AND at >= $2 AND at < $3 AND status <> 'draft'`,
      [salesId, prevSince, since],
    );
    return { total: Number(rows[0]?.total ?? 0), approved: Number(rows[0]?.approved ?? 0) };
  }

  /** Mengambil target KPI satu channel dan periode. */
  async getTargets(channel: string, period: string): Promise<SalesTarget[]> {
    const { rows } = await this.pool.query<{
      metric: string;
      target_value: string | number;
      breakdown: Record<string, number> | null;
    }>(
      'SELECT metric, target_value, breakdown FROM sales_targets WHERE channel = $1 AND period = $2',
      [channel, period],
    );
    return rows.map((row) => ({
      metric: row.metric,
      value: Number(row.target_value),
      breakdown: row.breakdown,
    }));
  }
}
