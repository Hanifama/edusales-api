import type { Pool } from 'pg';

/** Wilayah apa adanya dari database. */
export interface Region {
  slug: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

/** Kontrak penyimpanan master wilayah. */
export interface RegionRepository {
  /** Mengambil wilayah aktif terurut. */
  listActiveRegions(): Promise<Region[]>;
  /** Mengambil satu wilayah aktif berdasarkan slug, null bila tidak ada. */
  findActiveRegionBySlug(slug: string): Promise<Region | null>;
}

/** Penyimpanan wilayah di memori untuk tests. */
export class InMemoryRegionRepository implements RegionRepository {
  private readonly regionsBySlug = new Map<string, Region>();

  /** Menanam wilayah untuk kebutuhan tests. */
  seedRegion(region: Region): void {
    this.regionsBySlug.set(region.slug, region);
  }

  /** Mengambil wilayah aktif dari Map terurut. */
  async listActiveRegions(): Promise<Region[]> {
    return [...this.regionsBySlug.values()]
      .filter((region) => region.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
  }

  /** Mengambil satu wilayah aktif dari Map. */
  async findActiveRegionBySlug(slug: string): Promise<Region | null> {
    const region = this.regionsBySlug.get(slug.trim().toLowerCase());
    return region && region.isActive ? region : null;
  }
}

/** Baris mentah tabel regions dari driver pg. */
interface RegionRow {
  slug: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

/** Memetakan baris database menjadi Region. */
function toRegion(row: RegionRow): Region {
  return {
    slug: row.slug,
    name: row.name,
    sortOrder: Number(row.sort_order),
    isActive: row.is_active,
  };
}

/** Penyimpanan wilayah di PostgreSQL memakai pool pg. */
export class PgRegionRepository implements RegionRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil wilayah aktif di Postgres terurut. */
  async listActiveRegions(): Promise<Region[]> {
    const { rows } = await this.pool.query<RegionRow>(
      `SELECT slug, name, sort_order, is_active FROM regions
       WHERE is_active = true ORDER BY sort_order ASC, slug ASC`,
    );
    return rows.map(toRegion);
  }

  /** Mengambil satu wilayah aktif di Postgres. */
  async findActiveRegionBySlug(slug: string): Promise<Region | null> {
    const { rows } = await this.pool.query<RegionRow>(
      `SELECT slug, name, sort_order, is_active FROM regions
       WHERE slug = $1 AND is_active = true`,
      [slug.trim().toLowerCase()],
    );
    const row = rows[0];
    return row ? toRegion(row) : null;
  }
}
