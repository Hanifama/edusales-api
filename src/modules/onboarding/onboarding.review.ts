import { toJakartaDateString } from '../../shared/dates.js';
import type { Pagination } from '../../shared/envelope.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { paginate } from '../../shared/pagination.js';
import type { AuditLogService } from '../audit-logs/audit-logs.service.js';
import type { AccountRepository } from '../account/account.repository.js';
import type { AuthUserRepository, RoleRepository } from '../auth/auth.repository.js';
import type { RegionRepository } from '../regions/regions.repository.js';
import { CHANNEL_LABELS } from './onboarding.service.js';
import type {
  ApplicationSummaryBody,
  ListApplicationsQuery,
  ReviewDecisionInput,
  ReviewResultBody,
} from './onboarding.schemas.js';
import type {
  KycApplicationSummary,
  KycRepository,
} from './onboarding.repository.js';

/** Hasil antrean pengajuan beserta pagination untuk respons. */
export interface ApplicationListResult {
  items: ApplicationSummaryBody[];
  pagination: Pagination;
}

/** Prefix kode sales per channel cerminan aplikasi (FL/HY: EDU-, OL: D-OL-). */
const SALES_CODE_PREFIX: Record<string, string> = {
  FL: 'EDU-',
  OL: 'D-OL-',
  HY: 'EDU-',
};

/** Role sales per channel. */
const CHANNEL_ROLE: Record<string, string> = {
  FL: 'sales_fl',
  OL: 'sales_ol',
  HY: 'sales_hy',
};

/** Role yang boleh mereview pengajuan KYC. */
const REVIEW_ROLES = ['hrd', 'mis_admin'];

/** Mengubah ringkasan database menjadi baris antrean respons. */
function toApplicationListItem(row: KycApplicationSummary): ApplicationSummaryBody {
  return {
    userId: row.userId,
    fullName: row.fullName,
    channel: row.channel as ApplicationSummaryBody['channel'],
    region: row.regionSlug,
    status: row.status as ApplicationSummaryBody['status'],
    version: row.version,
    submittedAt: row.submittedAt.toISOString(),
  };
}

/** Logika bisnis review HRD: antrean, keputusan, dan aktivasi sales. */
export class OnboardingReviewService {
  constructor(
    private readonly kyc: KycRepository,
    private readonly users: AuthUserRepository,
    private readonly roles: RoleRepository,
    private readonly account: AccountRepository,
    private readonly regions: RegionRepository,
    private readonly audit?: AuditLogService,
  ) {}

  /** Mengambil halaman antrean pengajuan HRD, terlama dulu. */
  async listApplications(
    query: ListApplicationsQuery,
    viewerRoles: string[],
  ): Promise<ApplicationListResult> {
    this.assertReviewer(viewerRoles);
    const total = await this.kyc.countApplications(query.status);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.kyc.listApplications(query.status, query.per_page, offset);
    return { items: rows.map(toApplicationListItem), pagination };
  }

  /**
   * Memutuskan satu pengajuan: under_review/needs_revision/rejected
   * hanya mengubah status; approved sekaligus mengaktivasi sales
   * (profil + role + kode sales + salin identitas KYC).
   */
  async reviewApplication(
    targetUserId: string,
    reviewerUserId: string,
    viewerRoles: string[],
    input: ReviewDecisionInput,
  ): Promise<ReviewResultBody> {
    this.assertReviewer(viewerRoles);
    const application = await this.kyc.findApplicationByUserId(targetUserId);
    if (!application) {
      throw new NotFoundError('Pengajuan tidak ditemukan');
    }
    if (application.status === 'approved' || application.status === 'rejected') {
      throw new ConflictError('Pengajuan sudah diputuskan HRD.');
    }
    if (input.decision !== 'approved') {
      const updated = await this.kyc.updateReview(targetUserId, {
        status: input.decision,
        fixSections: input.decision === 'needs_revision' ? input.fixSections : [],
        sectionNotes: input.decision === 'needs_revision' ? input.sectionNotes : {},
        reviewerNote: input.reviewerNote?.trim() || null,
      });
      await this.audit?.recordAction({
        userId: reviewerUserId,
        roles: viewerRoles,
        module: 'onboarding',
        action: `kyc.review.${input.decision}`,
        outcome: 'success',
        targetType: 'user',
        targetId: targetUserId,
        meta: { decision: input.decision, fixSections: input.fixSections },
      });
      return {
        status: updated.status as ReviewResultBody['status'],
        salesCode: null,
        channel: null,
        region: null,
        activatedAt: null,
      };
    }
    return this.approveAndActivate(
      application,
      input.reviewerNote?.trim() || null,
      reviewerUserId,
      viewerRoles,
    );
  }

  /**
   * Menyetujui dan mengaktivasi: wajib ada pilihan channel/wilayah,
   * membuat profil resmi, memberi role sales, menyalin nama/alamat
   * KYC ke user, dan menerbitkan kode sales.
   */
  private async approveAndActivate(
    application: {
      userId: string;
      fullName: string;
      address: string;
      bankName: string;
      accountNumber: string;
      accountHolder: string;
    },
    reviewerNote: string | null,
    reviewerUserId: string,
    viewerRoles: string[],
  ): Promise<ReviewResultBody> {
    const targetUserId = application.userId;
    const intent = await this.kyc.findIntentByUserId(targetUserId);
    if (!intent) {
      throw new ConflictError('Calon belum memilih channel dan wilayah.');
    }
    const region = await this.regions.findActiveRegionBySlug(intent.regionSlug);
    if (!region) {
      throw new ConflictError('Wilayah pilihan tidak aktif di master.');
    }
    // Retry-safe: aktivasi lintas tabel tanpa transaksi global; bila
    // percobaan sebelumnya berhenti di tengah jalan, ulangi langkah
    // yang kurang dengan kode sales yang sama (bukan 409 menyesatkan).
    const existingProfile = await this.account.findSalesProfileByUserId(targetUserId);
    let salesCode = existingProfile?.salesCode ?? null;
    const activatedAt = existingProfile?.activatedAt ?? toJakartaDateString(new Date());
    if (!existingProfile) {
      const prefix = SALES_CODE_PREFIX[intent.channel] ?? 'EDU-';
      salesCode = await this.kyc.nextSalesCode(prefix);
      await this.account.createSalesProfile({
        userId: targetUserId,
        salesCode,
        channel: intent.channel,
        channelLabel: CHANNEL_LABELS[intent.channel] ?? intent.channel,
        region: region.name,
        supervisorName: 'Belum ditetapkan',
        supervisorRole: '-',
        activatedAt,
        bankName: application.bankName,
        bankAccountNumber: application.accountNumber,
        bankAccountHolder: application.accountHolder,
        bankVerification: 'verified',
      });
    }
    const roleCode = CHANNEL_ROLE[intent.channel];
    if (roleCode) {
      const current = await this.roles.findUserRolesByUserId(targetUserId);
      if (!current.includes(roleCode)) {
        await this.roles.assignRoleToUser(targetUserId, roleCode);
      }
    }
    await this.users.updateIdentity(targetUserId, {
      name: application.fullName,
      address: application.address,
    });
    await this.kyc.updateReview(targetUserId, {
      status: 'approved',
      fixSections: [],
      sectionNotes: {},
      reviewerNote,
    });
    await this.audit?.recordAction({
      userId: reviewerUserId,
      roles: viewerRoles,
      module: 'onboarding',
      action: 'kyc.review.approved',
      outcome: 'success',
      targetType: 'user',
      targetId: targetUserId,
      meta: { decision: 'approved', salesCode, channel: intent.channel },
    });
    return {
      status: 'approved',
      salesCode,
      channel: intent.channel as ReviewResultBody['channel'],
      region: region.name,
      activatedAt,
    };
  }

  /** Menolak bila viewer bukan HRD atau admin. */
  private assertReviewer(viewerRoles: string[]): void {
    if (!viewerRoles.some((role) => REVIEW_ROLES.includes(role))) {
      throw new ForbiddenError('Hanya HRD yang boleh mereview pengajuan.');
    }
  }
}
