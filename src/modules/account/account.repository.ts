import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { toIsoDate } from '../../shared/dates.js';
import { ConflictError } from '../../shared/errors.js';

/** Profil sales gabungan identitas users dan data resmi sales_profiles. */
export interface SalesProfile {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  address: string | null;
  salesCode: string;
  channel: string;
  channelLabel: string;
  region: string;
  supervisorName: string;
  supervisorRole: string;
  status: string;
  activatedAt: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountHolder: string | null;
  bankVerification: string;
}

/** Pengajuan perubahan kontak/rekening yang menunggu verifikasi. */
export interface ProfileChangeRequest {
  id: string;
  userId: string;
  clientRequestId: string;
  contact: { email: string; phone: string } | null;
  bank: { bankName: string; accountNumber: string; accountHolder: string } | null;
  address: string | null;
  status: string;
  reviewerNote: string | null;
  requestedAt: Date;
}

/** Data untuk membuat profil sales resmi saat aktivasi HRD. */
export interface CreateSalesProfileInput {
  userId: string;
  salesCode: string;
  channel: string;
  channelLabel: string;
  region: string;
  supervisorName: string;
  supervisorRole: string;
  activatedAt: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  bankVerification: string;
}

/** Data rekening hasil persetujuan HRD. */
export interface UpdateProfileBankInput {
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  bankVerification: string;
}

/** Data untuk mencatat pengajuan perubahan baru. */
export interface CreateChangeRequestInput {
  userId: string;
  clientRequestId: string;
  contact: { email: string; phone: string } | null;
  bank: { bankName: string; accountNumber: string; accountHolder: string } | null;
  address: string | null;
}

/** Pengajuan hapus akun yang menunggu keputusan HRD. */
export interface AccountDeletionRequest {
  id: string;
  userId: string;
  clientRequestId: string;
  reason: string | null;
  note: string | null;
  status: string;
  reviewerNote: string | null;
  requestedAt: Date;
}

/** Data untuk mencatat pengajuan hapus akun baru. */
export interface CreateDeletionRequestInput {
  userId: string;
  clientRequestId: string;
  reason: string | null;
  note: string | null;
}

/** Saklar notifikasi per user. */
export interface NotificationPrefs {
  review: boolean;
  revision: boolean;
  announcement: boolean;
}

/** Kontrak penyimpanan data akun: profil, pengajuan, dan preferensi. */
export interface AccountRepository {
  /** Mengambil profil sales berdasarkan id user, null bila belum ada. */
  findSalesProfileByUserId(userId: string): Promise<SalesProfile | null>;
  /** Membuat profil sales resmi saat aktivasi HRD. */
  createSalesProfile(input: CreateSalesProfileInput): Promise<SalesProfile>;
  /** Memperbarui rekening + status verifikasi profil. */
  updateProfileBank(userId: string, bank: UpdateProfileBankInput): Promise<void>;
  /** Menyelaraskan kontak/alamat cache profil setelah persetujuan HRD. */
  syncProfileContact(
    userId: string,
    patch: { email?: string; phone?: string; address?: string },
  ): Promise<void>;
  /** Mengubah status profil (active|suspended). */
  setProfileStatus(userId: string, status: string): Promise<void>;
  /** Mengambil pengajuan pending milik user, null bila tidak ada. */
  findPendingChangeRequestByUserId(userId: string): Promise<ProfileChangeRequest | null>;
  /** Mengambil pengajuan berdasarkan idempotency key, null bila belum pernah. */
  findChangeRequestByClientId(clientRequestId: string): Promise<ProfileChangeRequest | null>;
  /** Mengambil pengajuan berdasarkan id, null bila tidak ada. */
  findChangeRequestById(id: string): Promise<ProfileChangeRequest | null>;
  /** Mencatat pengajuan perubahan baru; duplikat menjadi ConflictError. */
  createChangeRequest(input: CreateChangeRequestInput): Promise<ProfileChangeRequest>;
  /** Menghitung pengajuan per status untuk antrean HRD. */
  countChangeRequests(status: string): Promise<number>;
  /** Mengambil halaman antrean pengajuan HRD, terlama dulu. */
  listChangeRequests(status: string, limit: number, offset: number): Promise<ProfileChangeRequest[]>;
  /** Menetapkan hasil review HRD pada satu pengajuan. */
  reviewChangeRequest(
    id: string,
    review: { status: string; reviewerNote: string | null; reviewedBy: string },
  ): Promise<ProfileChangeRequest>;
  /** Mengambil pengajuan hapus akun pending milik user, null bila tidak ada. */
  findPendingDeletionRequestByUserId(userId: string): Promise<AccountDeletionRequest | null>;
  /** Mengambil pengajuan hapus akun berdasarkan idempotency key, null bila belum pernah. */
  findDeletionRequestByClientId(clientRequestId: string): Promise<AccountDeletionRequest | null>;
  /** Mengambil pengajuan hapus akun berdasarkan id, null bila tidak ada. */
  findDeletionRequestById(id: string): Promise<AccountDeletionRequest | null>;
  /** Mencatat pengajuan hapus akun baru; duplikat menjadi ConflictError. */
  createDeletionRequest(input: CreateDeletionRequestInput): Promise<AccountDeletionRequest>;
  /** Menghitung pengajuan hapus akun per status untuk antrean HRD. */
  countDeletionRequests(status: string): Promise<number>;
  /** Mengambil halaman antrean pengajuan hapus akun HRD, terlama dulu. */
  listDeletionRequests(status: string, limit: number, offset: number): Promise<AccountDeletionRequest[]>;
  /** Menetapkan hasil review HRD pada satu pengajuan hapus akun. */
  reviewDeletionRequest(
    id: string,
    review: { status: string; reviewerNote: string | null; reviewedBy: string },
  ): Promise<AccountDeletionRequest>;
  /** Mengambil preferensi notifikasi, null bila belum pernah disimpan. */
  findNotificationPrefsByUserId(userId: string): Promise<NotificationPrefs | null>;
  /** Menyimpan preferensi notifikasi baru atau menimpa yang ada. */
  upsertNotificationPrefs(userId: string, prefs: NotificationPrefs): Promise<NotificationPrefs>;
}

/** Penyimpanan akun di memori untuk tests. */
export class InMemoryAccountRepository implements AccountRepository {
  private readonly profilesByUserId = new Map<string, SalesProfile>();
  private readonly requestsById = new Map<string, ProfileChangeRequest>();
  private readonly requestIdsByClientId = new Map<string, string>();
  private readonly deletionsById = new Map<string, AccountDeletionRequest>();
  private readonly deletionIdsByClientId = new Map<string, string>();
  private readonly prefsByUserId = new Map<string, NotificationPrefs>();

  /** Menanam profil sales untuk kebutuhan tests. */
  seedSalesProfile(profile: SalesProfile): void {
    this.profilesByUserId.set(profile.userId, profile);
  }

  /** Mengambil profil sales dari Map. */
  async findSalesProfileByUserId(userId: string): Promise<SalesProfile | null> {
    return this.profilesByUserId.get(userId) ?? null;
  }

  /** Membuat profil sales di Map; user ganda menjadi ConflictError. */
  async createSalesProfile(input: CreateSalesProfileInput): Promise<SalesProfile> {
    if (this.profilesByUserId.has(input.userId)) {
      throw new ConflictError('Profil sales sudah ada');
    }
    for (const profile of this.profilesByUserId.values()) {
      if (profile.salesCode === input.salesCode) {
        throw new ConflictError('Kode sales sudah dipakai');
      }
    }
    const profile: SalesProfile = {
      userId: input.userId,
      name: '',
      email: '',
      phone: null,
      address: null,
      salesCode: input.salesCode,
      channel: input.channel,
      channelLabel: input.channelLabel,
      region: input.region,
      supervisorName: input.supervisorName,
      supervisorRole: input.supervisorRole,
      status: 'active',
      activatedAt: input.activatedAt,
      bankName: input.bankName,
      bankAccountNumber: input.bankAccountNumber,
      bankAccountHolder: input.bankAccountHolder,
      bankVerification: input.bankVerification,
    };
    this.profilesByUserId.set(input.userId, profile);
    return profile;
  }

  /** Memperbarui rekening profil di Map. */
  async updateProfileBank(userId: string, bank: UpdateProfileBankInput): Promise<void> {
    const profile = this.profilesByUserId.get(userId);
    if (profile) {
      this.profilesByUserId.set(userId, {
        ...profile,
        bankName: bank.bankName,
        bankAccountNumber: bank.bankAccountNumber,
        bankAccountHolder: bank.bankAccountHolder,
        bankVerification: bank.bankVerification,
      });
    }
  }

  /** Mengubah status profil di Map. */
  async setProfileStatus(userId: string, status: string): Promise<void> {
    const profile = this.profilesByUserId.get(userId);
    if (profile) {
      this.profilesByUserId.set(userId, { ...profile, status });
    }
  }

  /** Menyelaraskan kontak/alamat profil seed di Map. */
  async syncProfileContact(
    userId: string,
    patch: { email?: string; phone?: string; address?: string },
  ): Promise<void> {
    const profile = this.profilesByUserId.get(userId);
    if (profile) {
      this.profilesByUserId.set(userId, {
        ...profile,
        email: patch.email ?? profile.email,
        phone: patch.phone ?? profile.phone,
        address: patch.address ?? profile.address,
      });
    }
  }

  /** Mengambil pengajuan pending milik user dari Map. */
  async findPendingChangeRequestByUserId(userId: string): Promise<ProfileChangeRequest | null> {
    for (const request of this.requestsById.values()) {
      if (request.userId === userId && request.status === 'pending') {
        return request;
      }
    }
    return null;
  }

  /** Mengambil pengajuan berdasarkan idempotency key dari Map. */
  async findChangeRequestByClientId(clientRequestId: string): Promise<ProfileChangeRequest | null> {
    const id = this.requestIdsByClientId.get(clientRequestId);
    if (!id) return null;
    return this.requestsById.get(id) ?? null;
  }

  /** Mengambil pengajuan dari Map berdasarkan id. */
  async findChangeRequestById(id: string): Promise<ProfileChangeRequest | null> {
    return this.requestsById.get(id) ?? null;
  }

  /** Mencatat pengajuan baru; idempotency key ganda menjadi ConflictError. */
  async createChangeRequest(input: CreateChangeRequestInput): Promise<ProfileChangeRequest> {
    if (this.requestIdsByClientId.has(input.clientRequestId)) {
      throw new ConflictError('Pengajuan perubahan sudah ada');
    }
    const request: ProfileChangeRequest = {
      id: randomUUID(),
      userId: input.userId,
      clientRequestId: input.clientRequestId,
      contact: input.contact,
      bank: input.bank,
      address: input.address,
      status: 'pending',
      reviewerNote: null,
      requestedAt: new Date(),
    };
    this.requestsById.set(request.id, request);
    this.requestIdsByClientId.set(request.clientRequestId, request.id);
    return request;
  }

  /** Menghitung pengajuan per status di Map. */
  async countChangeRequests(status: string): Promise<number> {
    let total = 0;
    for (const request of this.requestsById.values()) {
      if (status === 'all' || request.status === status) {
        total += 1;
      }
    }
    return total;
  }

  /** Mengambil halaman antrean pengajuan dari Map, terlama dulu. */
  async listChangeRequests(
    status: string,
    limit: number,
    offset: number,
  ): Promise<ProfileChangeRequest[]> {
    const filtered = [...this.requestsById.values()]
      .filter((request) => status === 'all' || request.status === status)
      .sort(
        (a, b) => a.requestedAt.getTime() - b.requestedAt.getTime() || a.id.localeCompare(b.id),
      );
    return filtered.slice(offset, offset + limit);
  }

  /** Menetapkan hasil review HRD pada satu pengajuan di Map. */
  async reviewChangeRequest(
    id: string,
    review: { status: string; reviewerNote: string | null; reviewedBy: string },
  ): Promise<ProfileChangeRequest> {
    const request = this.requestsById.get(id);
    if (!request) {
      throw new ConflictError('Pengajuan tidak ditemukan');
    }
    const updated: ProfileChangeRequest = {
      ...request,
      status: review.status,
      reviewerNote: review.reviewerNote,
    };
    this.requestsById.set(id, updated);
    return updated;
  }

  /** Mengambil pengajuan hapus akun pending milik user dari Map. */
  async findPendingDeletionRequestByUserId(userId: string): Promise<AccountDeletionRequest | null> {
    for (const request of this.deletionsById.values()) {
      if (request.userId === userId && request.status === 'pending') {
        return request;
      }
    }
    return null;
  }

  /** Mengambil pengajuan hapus akun berdasarkan idempotency key dari Map. */
  async findDeletionRequestByClientId(clientRequestId: string): Promise<AccountDeletionRequest | null> {
    const id = this.deletionIdsByClientId.get(clientRequestId);
    if (!id) return null;
    return this.deletionsById.get(id) ?? null;
  }

  /** Mengambil pengajuan hapus akun dari Map berdasarkan id. */
  async findDeletionRequestById(id: string): Promise<AccountDeletionRequest | null> {
    return this.deletionsById.get(id) ?? null;
  }

  /** Mencatat pengajuan hapus akun baru; idempotency key ganda menjadi ConflictError. */
  async createDeletionRequest(input: CreateDeletionRequestInput): Promise<AccountDeletionRequest> {
    if (this.deletionIdsByClientId.has(input.clientRequestId)) {
      throw new ConflictError('Pengajuan hapus akun sudah ada');
    }
    const request: AccountDeletionRequest = {
      id: randomUUID(),
      userId: input.userId,
      clientRequestId: input.clientRequestId,
      reason: input.reason,
      note: input.note,
      status: 'pending',
      reviewerNote: null,
      requestedAt: new Date(),
    };
    this.deletionsById.set(request.id, request);
    this.deletionIdsByClientId.set(request.clientRequestId, request.id);
    return request;
  }

  /** Menghitung pengajuan hapus akun per status di Map. */
  async countDeletionRequests(status: string): Promise<number> {
    let total = 0;
    for (const request of this.deletionsById.values()) {
      if (status === 'all' || request.status === status) {
        total += 1;
      }
    }
    return total;
  }

  /** Mengambil halaman antrean pengajuan hapus akun dari Map, terlama dulu. */
  async listDeletionRequests(
    status: string,
    limit: number,
    offset: number,
  ): Promise<AccountDeletionRequest[]> {
    const filtered = [...this.deletionsById.values()]
      .filter((request) => status === 'all' || request.status === status)
      .sort(
        (a, b) => a.requestedAt.getTime() - b.requestedAt.getTime() || a.id.localeCompare(b.id),
      );
    return filtered.slice(offset, offset + limit);
  }

  /** Menetapkan hasil review HRD pada satu pengajuan hapus akun di Map. */
  async reviewDeletionRequest(
    id: string,
    review: { status: string; reviewerNote: string | null; reviewedBy: string },
  ): Promise<AccountDeletionRequest> {
    const request = this.deletionsById.get(id);
    if (!request) {
      throw new ConflictError('Pengajuan tidak ditemukan');
    }
    const updated: AccountDeletionRequest = {
      ...request,
      status: review.status,
      reviewerNote: review.reviewerNote,
    };
    this.deletionsById.set(id, updated);
    return updated;
  }

  /** Mengambil preferensi notifikasi dari Map. */
  async findNotificationPrefsByUserId(userId: string): Promise<NotificationPrefs | null> {
    return this.prefsByUserId.get(userId) ?? null;
  }

  /** Menyimpan preferensi notifikasi ke Map. */
  async upsertNotificationPrefs(userId: string, prefs: NotificationPrefs): Promise<NotificationPrefs> {
    this.prefsByUserId.set(userId, { ...prefs });
    return prefs;
  }
}

/** Baris mentah gabungan users + sales_profiles dari driver pg. */
interface SalesProfileRow {
  user_id: string;
  name: string;
  email: string;
  phone: string | null;
  address: string | null;
  sales_code: string;
  channel: string;
  channel_label: string;
  region: string;
  supervisor_name: string;
  supervisor_role: string;
  status: string;
  activated_at: Date | string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  bank_verification: string;
}

/** Mengubah nilai DATE Postgres menjadi string YYYY-MM-DD. */
/** Memetakan baris database menjadi SalesProfile aplikasi. */
function toSalesProfile(row: SalesProfileRow): SalesProfile {
  return {
    userId: row.user_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    address: row.address,
    salesCode: row.sales_code,
    channel: row.channel,
    channelLabel: row.channel_label,
    region: row.region,
    supervisorName: row.supervisor_name,
    supervisorRole: row.supervisor_role,
    status: row.status,
    activatedAt: toIsoDate(row.activated_at),
    bankName: row.bank_name,
    bankAccountNumber: row.bank_account_number,
    bankAccountHolder: row.bank_account_holder,
    bankVerification: row.bank_verification,
  };
}

/** Baris mentah tabel profile_change_requests dari driver pg. */
interface ChangeRequestRow {
  request_id: string;
  user_id: string;
  client_request_id: string;
  contact_email: string | null;
  contact_phone: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  address: string | null;
  status: string;
  reviewer_note: string | null;
  requested_at: Date;
}

/** Memetakan baris database menjadi ProfileChangeRequest aplikasi. */
function toChangeRequest(row: ChangeRequestRow): ProfileChangeRequest {
  return {
    id: row.request_id,
    userId: row.user_id,
    clientRequestId: row.client_request_id,
    contact:
      row.contact_email && row.contact_phone
        ? { email: row.contact_email, phone: row.contact_phone }
        : null,
    bank:
      row.bank_name && row.bank_account_number && row.bank_account_holder
        ? {
            bankName: row.bank_name,
            accountNumber: row.bank_account_number,
            accountHolder: row.bank_account_holder,
          }
        : null,
    address: row.address,
    status: row.status,
    reviewerNote: row.reviewer_note,
    requestedAt: row.requested_at,
  };
}

/** Kolom standar gabungan users + sales_profiles. */
const SELECT_SALES_PROFILE = `SELECT u.user_id, u.name, u.email, u.phone, u.address,
  s.sales_code, s.channel, s.channel_label, s.region,
  s.supervisor_name, s.supervisor_role, s.status, s.activated_at,
  s.bank_name, s.bank_account_number, s.bank_account_holder, s.bank_verification
  FROM sales_profiles s JOIN users u ON u.user_id = s.user_id`;

/** Kolom standar tabel profile_change_requests. */
const SELECT_CHANGE_REQUEST = `SELECT request_id, user_id, client_request_id,
  contact_email, contact_phone, bank_name, bank_account_number,
  bank_account_holder, address, status, reviewer_note, requested_at
  FROM profile_change_requests`;

/** Baris mentah tabel account_deletion_requests dari driver pg. */
interface DeletionRequestRow {
  request_id: string;
  user_id: string;
  client_request_id: string;
  reason: string | null;
  note: string | null;
  status: string;
  reviewer_note: string | null;
  requested_at: Date;
}

/** Memetakan baris database menjadi AccountDeletionRequest aplikasi. */
function toDeletionRequest(row: DeletionRequestRow): AccountDeletionRequest {
  return {
    id: row.request_id,
    userId: row.user_id,
    clientRequestId: row.client_request_id,
    reason: row.reason,
    note: row.note,
    status: row.status,
    reviewerNote: row.reviewer_note,
    requestedAt: row.requested_at,
  };
}

/** Kolom standar tabel account_deletion_requests. */
const SELECT_DELETION_REQUEST = `SELECT request_id, user_id, client_request_id,
  reason, note, status, reviewer_note, requested_at
  FROM account_deletion_requests`;

/** Penyimpanan data akun di PostgreSQL memakai pool pg. */
export class PgAccountRepository implements AccountRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil profil sales di Postgres berdasarkan id user. */
  async findSalesProfileByUserId(userId: string): Promise<SalesProfile | null> {
    const { rows } = await this.pool.query<SalesProfileRow>(
      `${SELECT_SALES_PROFILE} WHERE s.user_id = $1`,
      [userId],
    );
    const row = rows[0];
    return row ? toSalesProfile(row) : null;
  }

  /** Membuat profil sales resmi di Postgres; ganda menjadi ConflictError. */
  async createSalesProfile(input: CreateSalesProfileInput): Promise<SalesProfile> {
    try {
      await this.pool.query(
        `INSERT INTO sales_profiles (user_id, sales_code, channel, channel_label,
           region, supervisor_name, supervisor_role, status, activated_at,
           bank_name, bank_account_number, bank_account_holder, bank_verification)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8, $9, $10, $11, $12)`,
        [
          input.userId,
          input.salesCode,
          input.channel,
          input.channelLabel,
          input.region,
          input.supervisorName,
          input.supervisorRole,
          input.activatedAt,
          input.bankName,
          input.bankAccountNumber,
          input.bankAccountHolder,
          input.bankVerification,
        ],
      );
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Profil sales atau kode sales sudah ada');
      }
      throw err;
    }
    const created = await this.findSalesProfileByUserId(input.userId);
    if (!created) {
      throw new Error('Gagal membuat profil sales');
    }
    return created;
  }

  /** Memperbarui rekening + verifikasi profil di Postgres. */
  async updateProfileBank(userId: string, bank: UpdateProfileBankInput): Promise<void> {
    await this.pool.query(
      `UPDATE sales_profiles SET bank_name = $1, bank_account_number = $2,
         bank_account_holder = $3, bank_verification = $4, updated_at = now()
       WHERE user_id = $5`,
      [bank.bankName, bank.bankAccountNumber, bank.bankAccountHolder, bank.bankVerification, userId],
    );
  }

  /** Mengubah status profil di Postgres. */
  async setProfileStatus(userId: string, status: string): Promise<void> {
    await this.pool.query(
      'UPDATE sales_profiles SET status = $1, updated_at = now() WHERE user_id = $2',
      [status, userId],
    );
  }

  /**
   * No-op di Postgres: profil di-JOIN langsung dari users sehingga
   * selalu segar; hanya InMemory yang perlu patch eksplisit.
   */
  async syncProfileContact(
    _userId: string,
    _patch: { email?: string; phone?: string; address?: string },
  ): Promise<void> {
    return;
  }

  /** Mengambil pengajuan pending milik user di Postgres. */
  async findPendingChangeRequestByUserId(userId: string): Promise<ProfileChangeRequest | null> {
    const { rows } = await this.pool.query<ChangeRequestRow>(
      `${SELECT_CHANGE_REQUEST} WHERE user_id = $1 AND status = 'pending'`,
      [userId],
    );
    const row = rows[0];
    return row ? toChangeRequest(row) : null;
  }

  /** Mengambil pengajuan di Postgres berdasarkan idempotency key. */
  async findChangeRequestByClientId(clientRequestId: string): Promise<ProfileChangeRequest | null> {
    const { rows } = await this.pool.query<ChangeRequestRow>(
      `${SELECT_CHANGE_REQUEST} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toChangeRequest(row) : null;
  }

  /** Mengambil pengajuan di Postgres berdasarkan id. */
  async findChangeRequestById(id: string): Promise<ProfileChangeRequest | null> {
    const { rows } = await this.pool.query<ChangeRequestRow>(
      `${SELECT_CHANGE_REQUEST} WHERE request_id = $1`,
      [id],
    );
    const row = rows[0];
    return row ? toChangeRequest(row) : null;
  }

  /** Mencatat pengajuan baru ke Postgres; duplikat menjadi ConflictError. */
  async createChangeRequest(input: CreateChangeRequestInput): Promise<ProfileChangeRequest> {
    try {
      const { rows } = await this.pool.query<ChangeRequestRow>(
        `INSERT INTO profile_change_requests (
           request_id, user_id, client_request_id, contact_email, contact_phone,
           bank_name, bank_account_number, bank_account_holder, address
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING request_id, user_id, client_request_id, contact_email,
           contact_phone, bank_name, bank_account_number, bank_account_holder,
           address, status, reviewer_note, requested_at`,
        [
          randomUUID(),
          input.userId,
          input.clientRequestId,
          input.contact?.email ?? null,
          input.contact?.phone ?? null,
          input.bank?.bankName ?? null,
          input.bank?.accountNumber ?? null,
          input.bank?.accountHolder ?? null,
          input.address,
        ],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal mencatat pengajuan perubahan');
      }
      return toChangeRequest(row);
    } catch (err) {
      // 23505 = unique_violation (client_request_id ganda atau pending ganda).
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Pengajuan perubahan sudah ada');
      }
      throw err;
    }
  }

  /** Menghitung pengajuan per status di Postgres. */
  async countChangeRequests(status: string): Promise<number> {
    const { rows } = await this.pool.query<{ count: string }>(
      status === 'all'
        ? 'SELECT COUNT(*) AS count FROM profile_change_requests'
        : 'SELECT COUNT(*) AS count FROM profile_change_requests WHERE status = $1',
      status === 'all' ? [] : [status],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman antrean pengajuan di Postgres, terlama dulu. */
  async listChangeRequests(
    status: string,
    limit: number,
    offset: number,
  ): Promise<ProfileChangeRequest[]> {
    const { rows } = await this.pool.query<ChangeRequestRow>(
      status === 'all'
        ? `${SELECT_CHANGE_REQUEST} ORDER BY requested_at ASC, request_id ASC LIMIT $1 OFFSET $2`
        : `${SELECT_CHANGE_REQUEST} WHERE status = $1 ORDER BY requested_at ASC, request_id ASC LIMIT $2 OFFSET $3`,
      status === 'all' ? [limit, offset] : [status, limit, offset],
    );
    return rows.map(toChangeRequest);
  }

  /** Menetapkan hasil review HRD pada satu pengajuan di Postgres. */
  async reviewChangeRequest(
    id: string,
    review: { status: string; reviewerNote: string | null; reviewedBy: string },
  ): Promise<ProfileChangeRequest> {
    const { rows } = await this.pool.query<ChangeRequestRow>(
      `UPDATE profile_change_requests
       SET status = $1, reviewer_note = $2, reviewed_at = now(), reviewed_by = $3
       WHERE request_id = $4
       RETURNING request_id, user_id, client_request_id, contact_email,
         contact_phone, bank_name, bank_account_number, bank_account_holder,
         address, status, reviewer_note, requested_at`,
      [review.status, review.reviewerNote, review.reviewedBy, id],
    );
    const row = rows[0];
    if (!row) {
      throw new ConflictError('Pengajuan tidak ditemukan');
    }
    return toChangeRequest(row);
  }

  /** Mengambil pengajuan hapus akun pending milik user di Postgres. */
  async findPendingDeletionRequestByUserId(userId: string): Promise<AccountDeletionRequest | null> {
    const { rows } = await this.pool.query<DeletionRequestRow>(
      `${SELECT_DELETION_REQUEST} WHERE user_id = $1 AND status = 'pending'`,
      [userId],
    );
    const row = rows[0];
    return row ? toDeletionRequest(row) : null;
  }

  /** Mengambil pengajuan hapus akun di Postgres berdasarkan idempotency key. */
  async findDeletionRequestByClientId(clientRequestId: string): Promise<AccountDeletionRequest | null> {
    const { rows } = await this.pool.query<DeletionRequestRow>(
      `${SELECT_DELETION_REQUEST} WHERE client_request_id = $1`,
      [clientRequestId],
    );
    const row = rows[0];
    return row ? toDeletionRequest(row) : null;
  }

  /** Mengambil pengajuan hapus akun di Postgres berdasarkan id. */
  async findDeletionRequestById(id: string): Promise<AccountDeletionRequest | null> {
    const { rows } = await this.pool.query<DeletionRequestRow>(
      `${SELECT_DELETION_REQUEST} WHERE request_id = $1`,
      [id],
    );
    const row = rows[0];
    return row ? toDeletionRequest(row) : null;
  }

  /** Mencatat pengajuan hapus akun baru ke Postgres; duplikat menjadi ConflictError. */
  async createDeletionRequest(input: CreateDeletionRequestInput): Promise<AccountDeletionRequest> {
    try {
      const { rows } = await this.pool.query<DeletionRequestRow>(
        `INSERT INTO account_deletion_requests (
           request_id, user_id, client_request_id, reason, note
         ) VALUES ($1, $2, $3, $4, $5)
         RETURNING request_id, user_id, client_request_id, reason, note,
           status, reviewer_note, requested_at`,
        [randomUUID(), input.userId, input.clientRequestId, input.reason, input.note],
      );
      const row = rows[0];
      if (!row) {
        throw new Error('Gagal mencatat pengajuan hapus akun');
      }
      return toDeletionRequest(row);
    } catch (err) {
      // 23505 = unique_violation (client_request_id ganda atau pending ganda).
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictError('Pengajuan hapus akun sudah ada');
      }
      throw err;
    }
  }

  /** Menghitung pengajuan hapus akun per status di Postgres. */
  async countDeletionRequests(status: string): Promise<number> {
    const { rows } = await this.pool.query<{ count: string }>(
      status === 'all'
        ? 'SELECT COUNT(*) AS count FROM account_deletion_requests'
        : 'SELECT COUNT(*) AS count FROM account_deletion_requests WHERE status = $1',
      status === 'all' ? [] : [status],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman antrean pengajuan hapus akun di Postgres, terlama dulu. */
  async listDeletionRequests(
    status: string,
    limit: number,
    offset: number,
  ): Promise<AccountDeletionRequest[]> {
    const { rows } = await this.pool.query<DeletionRequestRow>(
      status === 'all'
        ? `${SELECT_DELETION_REQUEST} ORDER BY requested_at ASC, request_id ASC LIMIT $1 OFFSET $2`
        : `${SELECT_DELETION_REQUEST} WHERE status = $1 ORDER BY requested_at ASC, request_id ASC LIMIT $2 OFFSET $3`,
      status === 'all' ? [limit, offset] : [status, limit, offset],
    );
    return rows.map(toDeletionRequest);
  }

  /** Menetapkan hasil review HRD pada satu pengajuan hapus akun di Postgres. */
  async reviewDeletionRequest(
    id: string,
    review: { status: string; reviewerNote: string | null; reviewedBy: string },
  ): Promise<AccountDeletionRequest> {
    const { rows } = await this.pool.query<DeletionRequestRow>(
      `UPDATE account_deletion_requests
       SET status = $1, reviewer_note = $2, reviewed_at = now(), reviewed_by = $3
       WHERE request_id = $4
       RETURNING request_id, user_id, client_request_id, reason, note,
         status, reviewer_note, requested_at`,
      [review.status, review.reviewerNote, review.reviewedBy, id],
    );
    const row = rows[0];
    if (!row) {
      throw new ConflictError('Pengajuan tidak ditemukan');
    }
    return toDeletionRequest(row);
  }

  /** Mengambil preferensi notifikasi di Postgres. */
  async findNotificationPrefsByUserId(userId: string): Promise<NotificationPrefs | null> {
    const { rows } = await this.pool.query<NotificationPrefs>(
      'SELECT review, revision, announcement FROM notification_prefs WHERE user_id = $1',
      [userId],
    );
    return rows[0] ?? null;
  }

  /** Menyimpan preferensi notifikasi ke Postgres (buat baru atau timpa). */
  async upsertNotificationPrefs(
    userId: string,
    prefs: NotificationPrefs,
  ): Promise<NotificationPrefs> {
    const { rows } = await this.pool.query<NotificationPrefs>(
      `INSERT INTO notification_prefs (user_id, review, revision, announcement)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) DO UPDATE SET
         review = EXCLUDED.review,
         revision = EXCLUDED.revision,
         announcement = EXCLUDED.announcement,
         updated_at = now()
       RETURNING review, revision, announcement`,
      [userId, prefs.review, prefs.revision, prefs.announcement],
    );
    const row = rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan preferensi notifikasi');
    }
    return row;
  }
}
