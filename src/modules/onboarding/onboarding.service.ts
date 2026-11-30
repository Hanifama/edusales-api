import { ConflictError, NotFoundError, PhoneNotVerifiedError } from '../../shared/errors.js';
import type { AuditLogService } from '../audit-logs/audit-logs.service.js';
import type { AuthUserRepository } from '../auth/auth.repository.js';
import type { RegionRepository } from '../regions/regions.repository.js';
import type {
  ChannelBody,
  ChannelSubmissionInput,
  KycSubmissionInput,
  OnboardingStatusBody,
  RevisionInfoBody,
  RevisionSubmissionInput,
} from './onboarding.schemas.js';
import type { KycApplication, KycRepository } from './onboarding.repository.js';

/** Hasil kirim KYC/revisi: status, versi, waktu, flag baru. */
export interface SubmittedKycResult {
  status: OnboardingStatusBody['status'];
  version: number;
  submittedAt: string;
  created: boolean;
}

/** Label checklist per bagian KYC cerminan aplikasi. */
const SECTION_LABELS: Record<string, string> = {
  identity: 'Data diri',
  ktp: 'Foto KTP',
  selfie: 'Foto diri',
  bank: 'Rekening',
  training: 'Training',
  agreement: 'Perjanjian kemitraan',
};

/** Label channel cerminan aplikasi (channelLabel). */
export const CHANNEL_LABELS: Record<string, string> = {
  FL: 'Sales Lapangan (FL)',
  OL: 'Sales Online (OL)',
  HY: 'Sales Hybrid (HY)',
};

/** Logika bisnis onboarding: channel, ajukan KYC, status, dan revisi. */
export class OnboardingService {
  constructor(
    private readonly kyc: KycRepository,
    private readonly regions?: RegionRepository,
    private readonly users?: AuthUserRepository,
    private readonly audit?: AuditLogService,
  ) {}

  /** Mencatat satu peristiwa onboarding milik user yang bersangkutan. */
  private async auditOnboardingEvent(
    action: string,
    userId: string,
    meta?: Record<string, unknown>,
  ): Promise<void> {
    await this.audit?.recordAction({
      userId,
      roles: [],
      module: 'onboarding',
      action,
      outcome: 'success',
      targetType: 'user',
      targetId: userId,
      meta: meta ?? null,
    });
  }

  /**
   * Mengajukan verifikasi KYC: HP wajib terverifikasi dulu (pendaftar
   * email melengkapi HP via /auth/phone), idempotent per
   * clientRequestId, satu pengajuan per user, NIK tidak boleh dipakai
   * orang lain.
   */
  async submitKyc(userId: string, input: KycSubmissionInput): Promise<SubmittedKycResult> {
    if (this.users) {
      const user = await this.users.findById(userId);
      if (!user?.phone || !user.phoneVerifiedAt) {
        throw new PhoneNotVerifiedError('Verifikasi nomor HP dulu sebelum mengajukan KYC.');
      }
    }
    const replay = await this.kyc.findApplicationByClientRequestId(input.clientRequestId);
    if (replay) {
      if (replay.userId !== userId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      return toSubmittedResult(replay, false);
    }
    const existing = await this.kyc.findApplicationByUserId(userId);
    if (existing) {
      if (existing.status === 'rejected') {
        throw new ConflictError('Pengajuan ditolak. Hubungi HRD untuk informasi lebih lanjut.');
      }
      throw new ConflictError('Pengajuan sudah ada. Pantau lewat status pendaftaran.');
    }
    const created = await this.kyc.createApplicationFull({
      userId,
      clientRequestId: input.clientRequestId,
      fullName: input.fullName.trim(),
      nik: input.nik,
      address: input.address.trim(),
      ktpPhoto: input.ktpPhoto.trim(),
      selfiePhoto: input.selfiePhoto.trim(),
      bankName: input.bankName.trim(),
      accountNumber: input.accountNumber,
      accountHolder: input.accountHolder.trim(),
    });
    await this.auditOnboardingEvent('kyc.submit', userId, { version: created.version });
    return toSubmittedResult(created, true);
  }

  /**
   * Menyimpan pilihan channel + wilayah (ChannelScreen): menimpa
   * pilihan lama bila ada, wilayah harus ada di master.
   */
  async saveChannel(userId: string, input: ChannelSubmissionInput): Promise<ChannelBody> {
    const slug = input.region.trim().toLowerCase();
    const region = this.regions ? await this.regions.findActiveRegionBySlug(slug) : null;
    if (this.regions && !region) {
      throw new NotFoundError('Wilayah tidak ditemukan di master.');
    }
    const intent = await this.kyc.saveIntent(userId, input.channel, slug);
    return {
      channel: intent.channel as ChannelBody['channel'],
      channelLabel: CHANNEL_LABELS[intent.channel] ?? intent.channel,
      region: intent.regionSlug,
      regionLabel: region?.name ?? null,
    };
  }

  /** Mengambil status pendaftaran beserta channel dan checklist kelengkapan. */
  async getOnboardingStatus(userId: string): Promise<OnboardingStatusBody> {
    const application = await this.kyc.findApplicationByUserId(userId);
    if (!application) {
      throw new NotFoundError('Belum ada pengajuan. Ajukan verifikasi dulu.');
    }
    const intent = await this.kyc.findIntentByUserId(userId);
    const region = intent && this.regions
      ? await this.regions.findActiveRegionBySlug(intent.regionSlug)
      : null;
    return {
      status: application.status as OnboardingStatusBody['status'],
      submittedAt: application.submittedAt.toISOString(),
      reviewerNote: application.reviewerNote,
      channel: (intent?.channel ?? null) as OnboardingStatusBody['channel'],
      channelLabel: intent ? (CHANNEL_LABELS[intent.channel] ?? intent.channel) : null,
      region: intent?.regionSlug ?? null,
      regionLabel: region?.name ?? null,
      checklist: buildChecklist(application),
    };
  }

  /**
   * Mengambil info revisi untuk layar Perbaiki pengajuan: bagian yang
   * diminta, masalahnya, riwayat versi, dan nilai sebelumnya.
   */
  async getRevisionInfo(userId: string): Promise<RevisionInfoBody> {
    const application = await this.kyc.findApplicationByUserId(userId);
    if (!application) {
      throw new NotFoundError('Belum ada pengajuan. Ajukan verifikasi dulu.');
    }
    if (application.status !== 'needs_revision') {
      throw new ConflictError('Tidak ada perbaikan yang diminta HRD.');
    }
    const versions = await this.kyc.listVersions(userId);
    const checklist = buildChecklist(application);
    const latest = versions[versions.length - 1]?.snapshot ?? {};
    return {
      sections: application.fixSections as RevisionInfoBody['sections'],
      reviewerNote: application.reviewerNote,
      issues: checklist.filter((item) => item.state === 'issue'),
      history: versions.map((version) => ({
        version: version.version,
        submittedAt: version.submittedAt.toISOString(),
        result: version.resultLabel,
      })),
      previous: {
        fullName: latest.fullName ?? '',
        nik: latest.nik ?? '',
        address: latest.address ?? '',
        bankName: latest.bankName ?? '',
        accountNumber: latest.accountNumber ?? '',
        accountHolder: latest.accountHolder ?? '',
      },
    };
  }

  /**
   * Mengirim ulang perbaikan: hanya saat needs_revision, hanya bagian
   * yang diminta, foto wajib upload ulang. Idempotent per clientRequestId.
   */
  async submitRevision(
    userId: string,
    input: RevisionSubmissionInput,
  ): Promise<SubmittedKycResult> {
    const replay = await this.kyc.findVersionByClientRequestId(input.clientRequestId);
    if (replay) {
      if (replay.userId !== userId) {
        throw new ConflictError('clientRequestId sudah dipakai');
      }
      const current = await this.kyc.findApplicationByUserId(userId);
      if (!current) {
        throw new NotFoundError('Belum ada pengajuan. Ajukan verifikasi dulu.');
      }
      return toSubmittedResult(current, false);
    }
    const application = await this.kyc.findApplicationByUserId(userId);
    if (!application) {
      throw new NotFoundError('Belum ada pengajuan. Ajukan verifikasi dulu.');
    }
    if (application.status !== 'needs_revision') {
      throw new ConflictError('Tidak ada perbaikan yang diminta HRD.');
    }
    const unrequested = input.sections.filter(
      (section) => !application.fixSections.includes(section),
    );
    if (unrequested.length > 0) {
      throw new ConflictError(`Bagian ${unrequested.join(', ')} tidak diminta perbaikannya.`);
    }
    const values = input.values;
    const updated = await this.kyc.applyRevisionFull({
      userId,
      clientRequestId: input.clientRequestId,
      fullName: values.fullName?.trim() ?? application.fullName,
      nik: values.nik ?? application.nik,
      address: values.address?.trim() ?? application.address,
      ktpPhoto: values.ktpPhoto?.trim() ?? null,
      selfiePhoto: values.selfiePhoto?.trim() ?? null,
      bankName: values.bankName?.trim() ?? application.bankName,
      accountNumber: values.accountNumber ?? application.accountNumber,
      accountHolder: values.accountHolder?.trim() ?? application.accountHolder,
      version: application.version + 1,
    });
    await this.auditOnboardingEvent('kyc.revise', userId, {
      version: updated.version,
      sections: input.sections,
    });
    return toSubmittedResult(updated, true);
  }
}

/** Mengubah pengajuan menjadi hasil kirim respons. */
function toSubmittedResult(application: KycApplication, created: boolean): SubmittedKycResult {
  return {
    status: application.status as SubmittedKycResult['status'],
    version: application.version,
    submittedAt: application.submittedAt.toISOString(),
    created,
  };
}

/**
 * Menyusun checklist kelengkapan: bagian KYC mengikuti fix_sections
 * HRD; training dan perjanjian menunggu modulnya (batch 4).
 */
function buildChecklist(application: KycApplication): OnboardingStatusBody['checklist'] {
  const items: OnboardingStatusBody['checklist'] = [];
  for (const section of ['identity', 'ktp', 'selfie', 'bank']) {
    if (application.fixSections.includes(section)) {
      items.push({
        id: section,
        label: SECTION_LABELS[section] ?? section,
        state: 'issue',
        ...(application.sectionNotes[section]
          ? { note: application.sectionNotes[section] }
          : {}),
      });
    } else {
      items.push({ id: section, label: SECTION_LABELS[section] ?? section, state: 'done' });
    }
  }
  const completionState = application.status === 'approved' ? 'done' : 'pending';
  items.push({ id: 'training', label: SECTION_LABELS.training ?? 'Training', state: completionState });
  items.push({
    id: 'agreement',
    label: SECTION_LABELS.agreement ?? 'Perjanjian kemitraan',
    state: completionState,
  });
  return items;
}
