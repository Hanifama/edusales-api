import { BadRequestError, NotFoundError } from '../../shared/errors.js';
import type {
  CheckVersionQuery,
  CheckVersionResultBody,
  UpsertPolicyInput,
} from './app-versions.schemas.js';
import type { AppVersionPolicy, AppVersionRepository } from './app-versions.repository.js';

/**
 * Membandingkan dua versi semver X.Y.Z: negatif bila a < b, nol bila
 * sama, positif bila a > b.
 */
export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

/** Mengubah kebijakan database menjadi respons. */
export function toPolicyBody(policy: AppVersionPolicy): {
  platform: 'android' | 'ios';
  minSupportedVersion: string;
  latestVersion: string;
  forceUpdate: boolean;
  message: string | null;
  storeUrl: string | null;
  updatedAt: string;
} {
  return {
    platform: policy.platform as 'android' | 'ios',
    minSupportedVersion: policy.minSupportedVersion,
    latestVersion: policy.latestVersion,
    forceUpdate: policy.forceUpdate,
    message: policy.message,
    storeUrl: policy.storeUrl,
    updatedAt: policy.updatedAt.toISOString(),
  };
}

/** Logika bisnis versi aplikasi: cek dukungan + kelola kebijakan. */
export class AppVersionService {
  constructor(private readonly versions: AppVersionRepository) {}

  /**
   * Mengecek satu versi terpasang: di bawah minimum berarti tidak
   * didukung (wajib update); di bawah terbaru berarti boleh jalan tapi
   * disarankan update (atau wajib bila force_update aktif).
   */
  async checkVersion(query: CheckVersionQuery): Promise<CheckVersionResultBody> {
    const policy = await this.versions.findPolicyByPlatform(query.platform);
    if (!policy) {
      throw new NotFoundError('Kebijakan versi platform ini belum dikonfigurasi.');
    }
    const supported = compareSemver(query.version, policy.minSupportedVersion) >= 0;
    const outdated = compareSemver(query.version, policy.latestVersion) < 0;
    return {
      supported,
      updateRequired: !supported || (outdated && policy.forceUpdate),
      updateAvailable: outdated,
      currentVersion: query.version,
      minSupportedVersion: policy.minSupportedVersion,
      latestVersion: policy.latestVersion,
      message: policy.message,
      storeUrl: policy.storeUrl,
    };
  }

  /** Mengambil kebijakan semua platform terurut. */
  async listPolicies(): Promise<ReturnType<typeof toPolicyBody>[]> {
    const rows = await this.versions.listPolicies();
    return rows.map(toPolicyBody);
  }

  /** Mengambil kebijakan satu platform. */
  async getPolicy(platform: string): Promise<ReturnType<typeof toPolicyBody>> {
    const policy = await this.versions.findPolicyByPlatform(platform);
    if (!policy) {
      throw new NotFoundError('Kebijakan versi platform ini belum dikonfigurasi.');
    }
    return toPolicyBody(policy);
  }

  /**
   * Membuat atau menimpa kebijakan satu platform: versi minimum tidak
   * boleh lebih baru dari versi terbaru.
   */
  async upsertPolicy(
    platform: string,
    input: UpsertPolicyInput,
  ): Promise<ReturnType<typeof toPolicyBody>> {
    if (compareSemver(input.minSupportedVersion, input.latestVersion) > 0) {
      throw new BadRequestError('Versi minimum tidak boleh lebih baru dari versi terbaru.');
    }
    const policy = await this.versions.upsertPolicy({
      platform,
      minSupportedVersion: input.minSupportedVersion,
      latestVersion: input.latestVersion,
      forceUpdate: input.forceUpdate,
      message: input.message ?? null,
      storeUrl: input.storeUrl ?? null,
    });
    return toPolicyBody(policy);
  }
}
