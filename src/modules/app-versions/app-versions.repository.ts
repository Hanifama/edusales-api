import type { Pool } from 'pg';

/** Kebijakan versi satu platform apa adanya dari database. */
export interface AppVersionPolicy {
  platform: string;
  minSupportedVersion: string;
  latestVersion: string;
  forceUpdate: boolean;
  message: string | null;
  storeUrl: string | null;
  updatedAt: Date;
}

/** Data untuk membuat/memperbarui kebijakan versi. */
export interface UpsertPolicyRecord {
  platform: string;
  minSupportedVersion: string;
  latestVersion: string;
  forceUpdate: boolean;
  message: string | null;
  storeUrl: string | null;
}

/** Kontrak penyimpanan kebijakan versi aplikasi. */
export interface AppVersionRepository {
  /** Mengambil kebijakan semua platform terurut. */
  listPolicies(): Promise<AppVersionPolicy[]>;
  /** Mengambil kebijakan satu platform, null bila belum ada. */
  findPolicyByPlatform(platform: string): Promise<AppVersionPolicy | null>;
  /** Membuat atau menimpa kebijakan satu platform. */
  upsertPolicy(input: UpsertPolicyRecord): Promise<AppVersionPolicy>;
}

/** Penyimpanan kebijakan versi di memori untuk tests. */
export class InMemoryAppVersionRepository implements AppVersionRepository {
  private readonly policiesByPlatform = new Map<string, AppVersionPolicy>();

  /** Menanam kebijakan untuk kebutuhan tests. */
  seedPolicy(policy: AppVersionPolicy): void {
    this.policiesByPlatform.set(policy.platform, policy);
  }

  /** Mengambil kebijakan dari Map terurut platform. */
  async listPolicies(): Promise<AppVersionPolicy[]> {
    return [...this.policiesByPlatform.values()].sort((a, b) =>
      a.platform.localeCompare(b.platform),
    );
  }

  /** Mengambil satu kebijakan dari Map. */
  async findPolicyByPlatform(platform: string): Promise<AppVersionPolicy | null> {
    return this.policiesByPlatform.get(platform) ?? null;
  }

  /** Menyimpan kebijakan ke Map (buat baru atau timpa). */
  async upsertPolicy(input: UpsertPolicyRecord): Promise<AppVersionPolicy> {
    const existing = this.policiesByPlatform.get(input.platform);
    const policy: AppVersionPolicy = {
      platform: input.platform,
      minSupportedVersion: input.minSupportedVersion,
      latestVersion: input.latestVersion,
      forceUpdate: input.forceUpdate,
      message: input.message,
      storeUrl: input.storeUrl,
      updatedAt: existing && samePolicy(existing, input) ? existing.updatedAt : new Date(),
    };
    this.policiesByPlatform.set(input.platform, policy);
    return policy;
  }
}

/** Mengecek dua kebijakan sama isinya (untuk updated_at idempotent). */
function samePolicy(existing: AppVersionPolicy, input: UpsertPolicyRecord): boolean {
  return (
    existing.minSupportedVersion === input.minSupportedVersion &&
    existing.latestVersion === input.latestVersion &&
    existing.forceUpdate === input.forceUpdate &&
    existing.message === input.message &&
    existing.storeUrl === input.storeUrl
  );
}

/** Baris mentah tabel app_versions dari driver pg. */
interface AppVersionRow {
  platform: string;
  min_supported_version: string;
  latest_version: string;
  force_update: boolean;
  message: string | null;
  store_url: string | null;
  updated_at: Date;
}

/** Memetakan baris database menjadi AppVersionPolicy. */
function toPolicy(row: AppVersionRow): AppVersionPolicy {
  return {
    platform: row.platform,
    minSupportedVersion: row.min_supported_version,
    latestVersion: row.latest_version,
    forceUpdate: row.force_update,
    message: row.message,
    storeUrl: row.store_url,
    updatedAt: row.updated_at,
  };
}

/** Kolom standar tabel app_versions. */
const SELECT_POLICY = `SELECT platform, min_supported_version, latest_version,
  force_update, message, store_url, updated_at FROM app_versions`;

/** Penyimpanan kebijakan versi di PostgreSQL memakai pool pg. */
export class PgAppVersionRepository implements AppVersionRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil kebijakan di Postgres terurut platform. */
  async listPolicies(): Promise<AppVersionPolicy[]> {
    const { rows } = await this.pool.query<AppVersionRow>(
      `${SELECT_POLICY} ORDER BY platform ASC`,
    );
    return rows.map(toPolicy);
  }

  /** Mengambil satu kebijakan di Postgres. */
  async findPolicyByPlatform(platform: string): Promise<AppVersionPolicy | null> {
    const { rows } = await this.pool.query<AppVersionRow>(
      `${SELECT_POLICY} WHERE platform = $1`,
      [platform],
    );
    const row = rows[0];
    return row ? toPolicy(row) : null;
  }

  /** Menyimpan kebijakan ke Postgres (buat baru atau timpa). */
  async upsertPolicy(input: UpsertPolicyRecord): Promise<AppVersionPolicy> {
    const { rows } = await this.pool.query<AppVersionRow>(
      `INSERT INTO app_versions (
         platform, min_supported_version, latest_version, force_update, message, store_url
       ) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (platform) DO UPDATE SET
         min_supported_version = EXCLUDED.min_supported_version,
         latest_version = EXCLUDED.latest_version,
         force_update = EXCLUDED.force_update,
         message = EXCLUDED.message,
         store_url = EXCLUDED.store_url,
         updated_at = now()
       RETURNING platform, min_supported_version, latest_version,
         force_update, message, store_url, updated_at`,
      [
        input.platform,
        input.minSupportedVersion,
        input.latestVersion,
        input.forceUpdate,
        input.message,
        input.storeUrl,
      ],
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan kebijakan versi');
    }
    return toPolicy(row);
  }
}
