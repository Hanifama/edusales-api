import { UnauthorizedError } from '../../shared/errors.js';
import type { AccountRepository } from '../account/account.repository.js';
import type { AuthUserRepository, RoleRepository } from './auth.repository.js';
import { type PublicUser, toPublicUser } from './auth.service.js';
import { CHANNEL_LABELS } from '../onboarding/onboarding.service.js';
import type { KycRepository } from '../onboarding/onboarding.repository.js';
import type { RegionRepository } from '../regions/regions.repository.js';

/** Status akun untuk routing aplikasi: active bila profil sales aktif. */
export type SessionAccountStatus = 'active' | 'inactive';

/** Status pendaftaran untuk routing: none/draft + 6 status KYC. */
export type SessionRegistrationStatus =
  | 'none'
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'needs_revision'
  | 'awaiting_completion'
  | 'approved'
  | 'rejected';

/** Bentuk sesi login untuk routing aplikasi (cerminan Session + HomeRoute). */
export interface SessionBody {
  user: PublicUser;
  roles: string[];
  account: SessionAccountStatus;
  registration: SessionRegistrationStatus;
  channel: string | null;
  channelLabel: string | null;
  region: string | null;
  regionLabel: string | null;
  salesCode: string | null;
}

/** Logika sesi: merakit status akun + pendaftaran + channel untuk routing aplikasi. */
export class SessionService {
  constructor(
    private readonly users: AuthUserRepository,
    private readonly roles: RoleRepository,
    private readonly account: AccountRepository,
    private readonly kyc: KycRepository,
    private readonly regions: RegionRepository,
  ) {}

  /** Merakit sesi milik user login; tidak pernah 404. */
  async getSession(userId: string): Promise<SessionBody> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedError('Pengguna tidak ditemukan');
    }
    const [roles, profile, application, intent] = await Promise.all([
      this.roles.findUserRolesByUserId(userId),
      this.account.findSalesProfileByUserId(userId),
      this.kyc.findApplicationByUserId(userId),
      this.kyc.findIntentByUserId(userId),
    ]);
    const account: SessionAccountStatus =
      profile && profile.status === 'active' ? 'active' : 'inactive';
    const registration: SessionRegistrationStatus = application
      ? (application.status as SessionRegistrationStatus)
      : intent
        ? 'draft'
        : 'none';
    const channel = profile?.channel ?? intent?.channel ?? null;
    const regionSlug = intent?.regionSlug ?? null;
    const region = await this.resolveRegionLabel(profile?.region ?? null, regionSlug);
    return {
      user: toPublicUser(user),
      roles,
      account,
      registration,
      channel,
      channelLabel: channel ? (CHANNEL_LABELS[channel] ?? channel) : null,
      region: profile?.region ?? regionSlug,
      regionLabel: region,
      salesCode: profile?.salesCode ?? null,
    };
  }

  /**
   * Menyelesaikan label wilayah: profil menyimpan label tampil,
   * intent menyimpan slug yang dipetakan via master.
   */
  private async resolveRegionLabel(
    profileRegion: string | null,
    regionSlug: string | null,
  ): Promise<string | null> {
    if (profileRegion) {
      return profileRegion;
    }
    if (!regionSlug) {
      return null;
    }
    const region = await this.regions.findActiveRegionBySlug(regionSlug);
    return region?.name ?? regionSlug;
  }
}
