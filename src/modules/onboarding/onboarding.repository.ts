import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { ConflictError } from '../../shared/errors.js';

/** Pengajuan KYC apa adanya dari database. */
export interface KycApplication {
  userId: string;
  fullName: string;
  nik: string;
  address: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  status: string;
  reviewerNote: string | null;
  fixSections: string[];
  sectionNotes: Record<string, string>;
  version: number;
  submittedAt: Date;
  clientRequestId: string | null;
}

/** Satu versi pengajuan beserta snapshot nilainya. */
export interface KycVersion {
  userId: string;
  version: number;
  submittedAt: Date;
  resultLabel: string;
  snapshot: Record<string, string>;
  clientRequestId: string | null;
}

/** Data untuk membuat pengajuan KYC baru. */
export interface CreateKycRecord {
  userId: string;
  clientRequestId: string;
  fullName: string;
  nik: string;
  address: string;
  ktpPhoto: string;
  selfiePhoto: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

/** Data untuk menerapkan revisi ke pengajuan yang ada. */
export interface ApplyRevisionRecord {
  userId: string;
  clientRequestId: string;
  fullName: string;
  nik: string;
  address: string;
  ktpPhoto: string | null;
  selfiePhoto: string | null;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  version: number;
}

/** Pilihan channel + wilayah calon sales (tahap draft sebelum KYC). */
export interface OnboardingIntent {
  userId: string;
  channel: string;
  regionSlug: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Ringkasan pengajuan untuk antrean review HRD. */
export interface KycApplicationSummary {
  userId: string;
  fullName: string;
  channel: string | null;
  regionSlug: string | null;
  status: string;
  version: number;
  submittedAt: Date;
}

/** Hasil review HRD pada satu pengajuan. */
export interface ReviewApplicationInput {
  status: string;
  fixSections: string[];
  sectionNotes: Record<string, string>;
  reviewerNote: string | null;
}

/** Kontrak penyimpanan onboarding/KYC. */
export interface KycRepository {
  /** Mengambil pilihan channel/wilayah user, null bila belum memilih. */
  findIntentByUserId(userId: string): Promise<OnboardingIntent | null>;
  /** Menyimpan pilihan channel/wilayah (buat baru atau timpa). */
  saveIntent(userId: string, channel: string, regionSlug: string): Promise<OnboardingIntent>;
  /** Mengambil pengajuan milik user, null bila belum pernah mengajukan. */
  findApplicationByUserId(userId: string): Promise<KycApplication | null>;
  /** Mengambil pengajuan berdasarkan idempotency key, null bila belum pernah. */
  findApplicationByClientRequestId(clientRequestId: string): Promise<KycApplication | null>;
  /** Mengambil versi pengajuan berdasarkan idempotency key revisi. */
  findVersionByClientRequestId(clientRequestId: string): Promise<KycVersion | null>;
  /** Mengambil riwayat versi pengajuan terurut menaik. */
  listVersions(userId: string): Promise<KycVersion[]>;
  /** Menyimpan pengajuan baru beserta dokumen dan versi 1 secara atomik. */
  createApplicationFull(input: CreateKycRecord): Promise<KycApplication>;
  /** Menerapkan revisi: nilai baru, dokumen baru, versi +1, status submitted. */
  applyRevisionFull(input: ApplyRevisionRecord): Promise<KycApplication>;
  /** Menetapkan hasil review HRD pada satu pengajuan. */
  updateReview(userId: string, review: ReviewApplicationInput): Promise<KycApplication>;
  /** Menghitung pengajuan per status untuk antrean HRD. */
  countApplications(status: string): Promise<number>;
  /** Mengambil halaman antrean pengajuan HRD, terlama dulu. */
  listApplications(status: string, limit: number, offset: number): Promise<KycApplicationSummary[]>;
  /** Menerbitkan kode sales berikutnya per prefix secara atomik. */
  nextSalesCode(prefix: string): Promise<string>;
}

/** Penyimpanan KYC di memori untuk tests. */
export class InMemoryKycRepository implements KycRepository {
  private readonly applicationsByUserId = new Map<string, KycApplication>();
  private readonly versionsByUserId = new Map<string, KycVersion[]>();
  private readonly userIdsByNik = new Map<string, string>();
  private readonly intentsByUserId = new Map<string, OnboardingIntent>();
  private readonly salesCodeSeqByPrefix = new Map<string, number>();

  /** Mengambil pilihan channel/wilayah dari Map. */
  async findIntentByUserId(userId: string): Promise<OnboardingIntent | null> {
    return this.intentsByUserId.get(userId) ?? null;
  }

  /** Menyimpan pilihan channel/wilayah ke Map (buat baru atau timpa). */
  async saveIntent(userId: string, channel: string, regionSlug: string): Promise<OnboardingIntent> {
    const now = new Date();
    const existing = this.intentsByUserId.get(userId);
    const intent: OnboardingIntent = {
      userId,
      channel,
      regionSlug,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.intentsByUserId.set(userId, intent);
    return intent;
  }

  /** Menanam pengajuan untuk kebutuhan tests. */
  seedApplication(application: KycApplication, versions: KycVersion[] = []): void {
    this.applicationsByUserId.set(application.userId, application);
    this.versionsByUserId.set(application.userId, versions);
    this.userIdsByNik.set(application.nik, application.userId);
  }

  /** Mengambil pengajuan dari Map berdasarkan user. */
  async findApplicationByUserId(userId: string): Promise<KycApplication | null> {
    return this.applicationsByUserId.get(userId) ?? null;
  }

  /** Mengambil pengajuan dari Map berdasarkan idempotency key. */
  async findApplicationByClientRequestId(clientRequestId: string): Promise<KycApplication | null> {
    for (const application of this.applicationsByUserId.values()) {
      if (application.clientRequestId === clientRequestId) {
        return application;
      }
    }
    return null;
  }

  /** Mengambil versi dari Map berdasarkan idempotency key revisi. */
  async findVersionByClientRequestId(clientRequestId: string): Promise<KycVersion | null> {
    for (const versions of this.versionsByUserId.values()) {
      const found = versions.find((version) => version.clientRequestId === clientRequestId);
      if (found) return found;
    }
    return null;
  }

  /** Mengambil riwayat versi dari Map terurut menaik. */
  async listVersions(userId: string): Promise<KycVersion[]> {
    return [...(this.versionsByUserId.get(userId) ?? [])].sort((a, b) => a.version - b.version);
  }

  /** Menyimpan pengajuan baru ke Map. */
  async createApplicationFull(input: CreateKycRecord): Promise<KycApplication> {
    const nikOwner = this.userIdsByNik.get(input.nik);
    if (nikOwner && nikOwner !== input.userId) {
      throw new ConflictError('NIK sudah dipakai pengajuan lain');
    }
    if (this.applicationsByUserId.has(input.userId)) {
      throw new ConflictError('Pengajuan sudah ada');
    }
    const now = new Date();
    const application: KycApplication = {
      userId: input.userId,
      fullName: input.fullName,
      nik: input.nik,
      address: input.address,
      bankName: input.bankName,
      accountNumber: input.accountNumber,
      accountHolder: input.accountHolder,
      status: 'submitted',
      reviewerNote: null,
      fixSections: [],
      sectionNotes: {},
      version: 1,
      submittedAt: now,
      clientRequestId: input.clientRequestId,
    };
    this.applicationsByUserId.set(input.userId, application);
    this.userIdsByNik.set(input.nik, input.userId);
    this.versionsByUserId.set(input.userId, [
      {
        userId: input.userId,
        version: 1,
        submittedAt: now,
        resultLabel: 'Diajukan',
        snapshot: snapshotOf(input),
        clientRequestId: input.clientRequestId,
      },
    ]);
    return application;
  }

  /** Menerapkan revisi ke Map. */
  async applyRevisionFull(input: ApplyRevisionRecord): Promise<KycApplication> {
    const existing = this.applicationsByUserId.get(input.userId);
    if (!existing) {
      throw new ConflictError('Pengajuan tidak ditemukan');
    }
    const nikOwner = this.userIdsByNik.get(input.nik);
    if (nikOwner && nikOwner !== input.userId) {
      throw new ConflictError('NIK sudah dipakai pengajuan lain');
    }
    const now = new Date();
    const updated: KycApplication = {
      ...existing,
      fullName: input.fullName,
      nik: input.nik,
      address: input.address,
      bankName: input.bankName,
      accountNumber: input.accountNumber,
      accountHolder: input.accountHolder,
      status: 'submitted',
      fixSections: [],
      sectionNotes: {},
      version: input.version,
      submittedAt: now,
      clientRequestId: input.clientRequestId,
    };
    this.applicationsByUserId.set(input.userId, updated);
    this.userIdsByNik.set(input.nik, input.userId);
    const versions = this.versionsByUserId.get(input.userId) ?? [];
    versions.push({
      userId: input.userId,
      version: input.version,
      submittedAt: now,
      resultLabel: 'Diajukan',
      snapshot: snapshotOf(input),
      clientRequestId: input.clientRequestId,
    });
    this.versionsByUserId.set(input.userId, versions);
    return updated;
  }

  /** Menetapkan hasil review HRD pada satu pengajuan di Map. */
  async updateReview(userId: string, review: ReviewApplicationInput): Promise<KycApplication> {
    const existing = this.applicationsByUserId.get(userId);
    if (!existing) {
      throw new ConflictError('Pengajuan tidak ditemukan');
    }
    const updated: KycApplication = {
      ...existing,
      status: review.status,
      fixSections: review.fixSections,
      sectionNotes: review.sectionNotes,
      reviewerNote: review.reviewerNote,
    };
    this.applicationsByUserId.set(userId, updated);
    return updated;
  }

  /** Menghitung pengajuan per status di Map. */
  async countApplications(status: string): Promise<number> {
    let total = 0;
    for (const application of this.applicationsByUserId.values()) {
      if (status === 'all' || application.status === status) {
        total += 1;
      }
    }
    return total;
  }

  /** Mengambil halaman antrean pengajuan dari Map, terlama dulu. */
  async listApplications(
    status: string,
    limit: number,
    offset: number,
  ): Promise<KycApplicationSummary[]> {
    const filtered = [...this.applicationsByUserId.values()]
      .filter((application) => status === 'all' || application.status === status)
      .sort(
        (a, b) =>
          a.submittedAt.getTime() - b.submittedAt.getTime() || a.userId.localeCompare(b.userId),
      )
      .slice(offset, offset + limit);
    return filtered.map((application) => {
      const intent = this.intentsByUserId.get(application.userId);
      return {
        userId: application.userId,
        fullName: application.fullName,
        channel: intent?.channel ?? null,
        regionSlug: intent?.regionSlug ?? null,
        status: application.status,
        version: application.version,
        submittedAt: application.submittedAt,
      };
    });
  }

  /** Menerbitkan kode sales berikutnya per prefix di Map. */
  async nextSalesCode(prefix: string): Promise<string> {
    const seq = (this.salesCodeSeqByPrefix.get(prefix) ?? 0) + 1;
    this.salesCodeSeqByPrefix.set(prefix, seq);
    return `${prefix}${String(seq).padStart(6, '0')}`;
  }
}

/** Snapshot nilai teks pengajuan untuk prefill revisi (tanpa foto). */
function snapshotOf(input: {
  fullName: string;
  nik: string;
  address: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}): Record<string, string> {
  return {
    fullName: input.fullName,
    nik: input.nik,
    address: input.address,
    bankName: input.bankName,
    accountNumber: input.accountNumber,
    accountHolder: input.accountHolder,
  };
}

/** Baris mentah tabel kyc_applications dari driver pg. */
interface KycApplicationRow {
  user_id: string;
  full_name: string;
  nik: string;
  address: string;
  bank_name: string;
  account_number: string;
  account_holder: string;
  status: string;
  reviewer_note: string | null;
  fix_sections: string[];
  section_notes: Record<string, string> | null;
  version: number;
  submitted_at: Date;
  client_request_id: string | null;
}

/** Memetakan baris database menjadi KycApplication. */
function toApplication(row: KycApplicationRow): KycApplication {
  return {
    userId: row.user_id,
    fullName: row.full_name,
    nik: row.nik,
    address: row.address,
    bankName: row.bank_name,
    accountNumber: row.account_number,
    accountHolder: row.account_holder,
    status: row.status,
    reviewerNote: row.reviewer_note,
    fixSections: row.fix_sections ?? [],
    sectionNotes: row.section_notes ?? {},
    version: Number(row.version),
    submittedAt: row.submitted_at,
    clientRequestId: row.client_request_id,
  };
}

/** Kolom standar tabel kyc_applications. */
const SELECT_APPLICATION = `SELECT user_id, full_name, nik, address, bank_name,
  account_number, account_holder, status, reviewer_note, fix_sections,
  section_notes, version, submitted_at, client_request_id FROM kyc_applications`;

/** Baris mentah tabel kyc_versions dari driver pg. */
interface KycVersionRow {
  user_id: string;
  version: number;
  submitted_at: Date;
  result_label: string;
  snapshot: Record<string, string>;
  client_request_id: string | null;
}

/** Memetakan baris database menjadi KycVersion. */
function toVersion(row: KycVersionRow): KycVersion {
  return {
    userId: row.user_id,
    version: Number(row.version),
    submittedAt: row.submitted_at,
    resultLabel: row.result_label,
    snapshot: row.snapshot ?? {},
    clientRequestId: row.client_request_id,
  };
}

/** Baris mentah tabel onboarding_intent dari driver pg. */
interface OnboardingIntentRow {
  user_id: string;
  channel: string;
  region_slug: string;
  created_at: Date;
  updated_at: Date;
}

/** Memetakan baris database menjadi OnboardingIntent. */
function toIntent(row: OnboardingIntentRow): OnboardingIntent {
  return {
    userId: row.user_id,
    // CHAR(n) Postgres di-padding spasi; trim agar lolos enum zod.
    channel: row.channel.trim(),
    regionSlug: row.region_slug,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Penyimpanan KYC di PostgreSQL memakai pool pg. */
export class PgKycRepository implements KycRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil pilihan channel/wilayah di Postgres. */
  async findIntentByUserId(userId: string): Promise<OnboardingIntent | null> {
    const { rows } = await this.pool.query<OnboardingIntentRow>(
      `SELECT user_id, channel, region_slug, created_at, updated_at
       FROM onboarding_intent WHERE user_id = $1`,
      [userId],
    );
    const row = rows[0];
    return row ? toIntent(row) : null;
  }

  /** Menyimpan pilihan channel/wilayah ke Postgres (buat baru atau timpa). */
  async saveIntent(userId: string, channel: string, regionSlug: string): Promise<OnboardingIntent> {
    const { rows } = await this.pool.query<OnboardingIntentRow>(
      `INSERT INTO onboarding_intent (user_id, channel, region_slug)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET
         channel = EXCLUDED.channel,
         region_slug = EXCLUDED.region_slug,
         updated_at = now()
       RETURNING user_id, channel, region_slug, created_at, updated_at`,
      [userId, channel, regionSlug],
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan pilihan channel');
    }
    return toIntent(row);
  }

  /** Mengambil pengajuan di Postgres berdasarkan user. */
  async findApplicationByUserId(userId: string): Promise<KycApplication | null> {
    const { rows } = await this.pool.query<KycApplicationRow>(
      `${SELECT_APPLICATION} WHERE user_id = $1`,
      [userId],
    );
    const row = rows[0];
    return row ? toApplication(row) : null;
  }

  /** Mengambil pengajuan di Postgres berdasarkan idempotency key. */
  async findApplicationByClientRequestId(clientRequestId: string): Promise<KycApplication | null> {
    const { rows } = await this.pool.query<KycApplicationRow>(
      `${SELECT_APPLICATION} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toApplication(row) : null;
  }

  /** Mengambil versi di Postgres berdasarkan idempotency key revisi. */
  async findVersionByClientRequestId(clientRequestId: string): Promise<KycVersion | null> {
    const { rows } = await this.pool.query<KycVersionRow>(
      `SELECT user_id, version, submitted_at, result_label, snapshot, client_request_id
       FROM kyc_versions WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toVersion(row) : null;
  }

  /** Mengambil riwayat versi di Postgres terurut menaik. */
  async listVersions(userId: string): Promise<KycVersion[]> {
    const { rows } = await this.pool.query<KycVersionRow>(
      `SELECT user_id, version, submitted_at, result_label, snapshot, client_request_id
       FROM kyc_versions WHERE user_id = $1 ORDER BY version ASC`,
      [userId],
    );
    return rows.map(toVersion);
  }

  /** Menyimpan pengajuan + dokumen + versi 1 dalam satu transaksi. */
  async createApplicationFull(input: CreateKycRecord): Promise<KycApplication> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<KycApplicationRow>(
        `INSERT INTO kyc_applications (user_id, full_name, nik, address, bank_name,
           account_number, account_holder, status, fix_sections, section_notes,
           version, submitted_at, client_request_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'submitted', ARRAY[]::TEXT[], '{}', 1, now(), $8)
         RETURNING user_id, full_name, nik, address, bank_name, account_number,
           account_holder, status, reviewer_note, fix_sections, section_notes,
           version, submitted_at, client_request_id`,
        [
          input.userId,
          input.fullName,
          input.nik,
          input.address,
          input.bankName,
          input.accountNumber,
          input.accountHolder,
          input.clientRequestId,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal menyimpan pengajuan');
      }
      for (const [kind, fileUrl] of [
        ['ktp', input.ktpPhoto],
        ['selfie', input.selfiePhoto],
      ] as const) {
        await client.query(
          `INSERT INTO kyc_documents (kyc_document_id, user_id, kind, file_url, version)
           VALUES ($1, $2, $3, $4, 1)`,
          [randomUUID(), input.userId, kind, fileUrl],
        );
      }
      await client.query(
        `INSERT INTO kyc_versions (kyc_version_id, user_id, version, submitted_at,
           result_label, snapshot, client_request_id)
         VALUES ($1, $2, 1, now(), 'Diajukan', $3, $4)`,
        [randomUUID(), input.userId, JSON.stringify(snapshotOf(input)), input.clientRequestId],
      );
      await client.query('COMMIT');
      return toApplication(row);
    } catch (err) {
      await client.query('ROLLBACK');
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Pengajuan sudah ada atau NIK sudah dipakai');
      }
      throw err;
    } finally {
      client.release();
    }
  }

  /** Menerapkan revisi di Postgres dalam satu transaksi. */
  async applyRevisionFull(input: ApplyRevisionRecord): Promise<KycApplication> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<KycApplicationRow>(
        `UPDATE kyc_applications SET full_name = $2, nik = $3, address = $4,
           bank_name = $5, account_number = $6, account_holder = $7,
           status = 'submitted', fix_sections = ARRAY[]::TEXT[], section_notes = '{}',
           version = $8, submitted_at = now(), client_request_id = $9, updated_at = now()
         WHERE user_id = $1
         RETURNING user_id, full_name, nik, address, bank_name, account_number,
           account_holder, status, reviewer_note, fix_sections, section_notes,
           version, submitted_at, client_request_id`,
        [
          input.userId,
          input.fullName,
          input.nik,
          input.address,
          input.bankName,
          input.accountNumber,
          input.accountHolder,
          input.version,
          input.clientRequestId,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new ConflictError('Pengajuan tidak ditemukan');
      }
      const documents: [string, string][] = [];
      if (input.ktpPhoto) documents.push(['ktp', input.ktpPhoto]);
      if (input.selfiePhoto) documents.push(['selfie', input.selfiePhoto]);
      for (const [kind, fileUrl] of documents) {
        await client.query(
          `INSERT INTO kyc_documents (kyc_document_id, user_id, kind, file_url, version)
           VALUES ($1, $2, $3, $4, $5)`,
          [randomUUID(), input.userId, kind, fileUrl, input.version],
        );
      }
      await client.query(
        `INSERT INTO kyc_versions (kyc_version_id, user_id, version, submitted_at,
           result_label, snapshot, client_request_id)
         VALUES ($1, $2, $3, now(), 'Diajukan', $4, $5)`,
        [
          randomUUID(),
          input.userId,
          input.version,
          JSON.stringify(snapshotOf(input)),
          input.clientRequestId,
        ],
      );
      await client.query('COMMIT');
      return toApplication(row);
    } catch (err) {
      await client.query('ROLLBACK');
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('NIK sudah dipakai pengajuan lain');
      }
      throw err;
    } finally {
      client.release();
    }
  }

  /** Menetapkan hasil review HRD pada satu pengajuan di Postgres. */
  async updateReview(userId: string, review: ReviewApplicationInput): Promise<KycApplication> {
    const { rows } = await this.pool.query<KycApplicationRow>(
      `UPDATE kyc_applications SET status = $1, fix_sections = $2,
         section_notes = $3, reviewer_note = $4, updated_at = now()
       WHERE user_id = $5
       RETURNING user_id, full_name, nik, address, bank_name, account_number,
         account_holder, status, reviewer_note, fix_sections, section_notes,
         version, submitted_at, client_request_id`,
      [review.status, review.fixSections, JSON.stringify(review.sectionNotes), review.reviewerNote, userId],
    );
    const row = rows[0];
    if (!row) {
      throw new ConflictError('Pengajuan tidak ditemukan');
    }
    return toApplication(row);
  }

  /** Menghitung pengajuan per status di Postgres. */
  async countApplications(status: string): Promise<number> {
    const { rows } = await this.pool.query<{ count: string }>(
      status === 'all'
        ? 'SELECT COUNT(*) AS count FROM kyc_applications'
        : 'SELECT COUNT(*) AS count FROM kyc_applications WHERE status = $1',
      status === 'all' ? [] : [status],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman antrean pengajuan di Postgres, terlama dulu. */
  async listApplications(
    status: string,
    limit: number,
    offset: number,
  ): Promise<KycApplicationSummary[]> {
    const { rows } = await this.pool.query<KycApplicationSummaryRow>(
      status === 'all'
        ? `${SELECT_APPLICATION_SUMMARY} ORDER BY a.submitted_at ASC, a.user_id ASC LIMIT $1 OFFSET $2`
        : `${SELECT_APPLICATION_SUMMARY} WHERE a.status = $1 ORDER BY a.submitted_at ASC, a.user_id ASC LIMIT $2 OFFSET $3`,
      status === 'all' ? [limit, offset] : [status, limit, offset],
    );
    return rows.map(toApplicationSummary);
  }

  /** Menerbitkan kode sales berikutnya per prefix secara atomik. */
  async nextSalesCode(prefix: string): Promise<string> {
    const { rows } = await this.pool.query<{ last_seq: number }>(
      `INSERT INTO sales_code_counters (prefix, last_seq) VALUES ($1, 1)
       ON CONFLICT (prefix) DO UPDATE SET last_seq = sales_code_counters.last_seq + 1
       RETURNING last_seq`,
      [prefix],
    );
    const seq = rows[0]?.last_seq ?? 1;
    return `${prefix}${String(seq).padStart(6, '0')}`;
  }
}

/** Baris mentah ringkasan pengajuan + intent dari driver pg. */
interface KycApplicationSummaryRow {
  user_id: string;
  full_name: string;
  channel: string | null;
  region_slug: string | null;
  status: string;
  version: number;
  submitted_at: Date;
}

/** Kolom ringkasan pengajuan + channel/wilayah intent. */
const SELECT_APPLICATION_SUMMARY = `SELECT a.user_id, a.full_name, i.channel,
  i.region_slug, a.status, a.version, a.submitted_at
  FROM kyc_applications a LEFT JOIN onboarding_intent i ON i.user_id = a.user_id`;

/** Memetakan baris database menjadi KycApplicationSummary. */
function toApplicationSummary(row: KycApplicationSummaryRow): KycApplicationSummary {
  return {
    userId: row.user_id,
    fullName: row.full_name,
    channel: row.channel?.trim() ?? null,
    regionSlug: row.region_slug,
    status: row.status,
    version: Number(row.version),
    submittedAt: row.submitted_at,
  };
}
