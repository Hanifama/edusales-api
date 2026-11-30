import type { Pool } from 'pg';

/** Entri bantuan apa adanya dari database. */
export interface HelpEntry {
  id: string;
  channels: string[];
  category: string;
  type: string;
  question: string;
  answer: string | null;
  steps: string[] | null;
  sortOrder: number;
  isActive: boolean;
}

/** Filter daftar bantuan. */
export interface HelpFilters {
  q?: string;
  category?: string;
  channel?: string;
}

/** Input daftar bantuan plus jendela halaman. */
export interface ListHelpInput extends HelpFilters {
  limit: number;
  offset: number;
}

/** Kontrak penyimpanan entri bantuan. */
export interface HelpRepository {
  /** Menghitung total entri yang cocok dengan filter. */
  countHelpEntries(filters: HelpFilters): Promise<number>;
  /** Mengambil halaman entri yang cocok dengan filter. */
  listHelpEntries(input: ListHelpInput): Promise<HelpEntry[]>;
}

/** Label kategori untuk pencarian (cerminan aplikasi). */
const CATEGORY_LABELS: Record<string, string> = {
  account: 'Akun',
  visit: 'Kunjungan',
  sale: 'Penjualan',
  store: 'Toko',
  activity: 'Aktivitas',
  product: 'Produk',
  general: 'Umum',
};

/** Cek kecocokan filter untuk satu entri (dipakai implementasi memori). */
function matchesHelpFilters(entry: HelpEntry, filters: HelpFilters): boolean {
  if (!entry.isActive) {
    return false;
  }
  if (filters.channel && !entry.channels.includes(filters.channel)) {
    return false;
  }
  if (filters.category && filters.category !== 'all' && entry.category !== filters.category) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (!q) {
    return true;
  }
  const haystack = [
    entry.question,
    entry.answer ?? '',
    ...(entry.steps ?? []),
    CATEGORY_LABELS[entry.category] ?? '',
    entry.type === 'faq' ? 'faq' : 'panduan',
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

/** Penyimpanan bantuan di memori untuk tests. */
export class InMemoryHelpRepository implements HelpRepository {
  private readonly entriesById = new Map<string, HelpEntry>();

  /** Menanam entri untuk kebutuhan tests. */
  seedEntry(entry: HelpEntry): void {
    this.entriesById.set(entry.id, entry);
  }

  /** Menghitung entri yang cocok dari Map. */
  async countHelpEntries(filters: HelpFilters): Promise<number> {
    return [...this.entriesById.values()].filter((entry) => matchesHelpFilters(entry, filters)).length;
  }

  /** Mengambil halaman entri yang cocok dari Map. */
  async listHelpEntries(input: ListHelpInput): Promise<HelpEntry[]> {
    const filtered = [...this.entriesById.values()]
      .filter((entry) => matchesHelpFilters(entry, input))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    return filtered.slice(input.offset, input.offset + input.limit);
  }
}

/** Baris mentah tabel help_entries dari driver pg. */
interface HelpEntryRow {
  entry_id: string;
  channels: string[];
  category: string;
  type: string;
  question: string;
  answer: string | null;
  steps: string[] | null;
  sort_order: number;
  is_active: boolean;
}

/** Memetakan baris database menjadi HelpEntry. */
function toHelpEntry(row: HelpEntryRow): HelpEntry {
  return {
    id: row.entry_id,
    channels: row.channels ?? [],
    category: row.category,
    type: row.type,
    question: row.question,
    answer: row.answer,
    steps: row.steps,
    sortOrder: Number(row.sort_order),
    isActive: row.is_active,
  };
}

/** Label kategori untuk pencarian di SQL. */
const CATEGORY_LABEL_SQL = `CASE category
  WHEN 'account' THEN 'Akun' WHEN 'visit' THEN 'Kunjungan'
  WHEN 'sale' THEN 'Penjualan' WHEN 'store' THEN 'Toko'
  WHEN 'activity' THEN 'Aktivitas' WHEN 'product' THEN 'Produk'
  ELSE 'Umum' END`;

/** Klausa WHERE daftar bantuan; urutan parameter mengikuti argumen. */
function helpFilterWhere(
  filters: HelpFilters,
  startAt: number,
): { text: string; values: unknown[] } {
  const conditions = ['is_active = true'];
  const values: unknown[] = [];
  // Nomor placeholder diambil SEBELUM push agar $1 merujuk values[0].
  const next = (): string => `$${startAt + values.length}`;
  if (filters.channel) {
    const param = next();
    values.push(filters.channel);
    conditions.push(`${param} = ANY (channels)`);
  }
  if (filters.category && filters.category !== 'all') {
    const param = next();
    values.push(filters.category);
    conditions.push(`category = ${param}`);
  }
  const q = filters.q?.trim();
  if (q) {
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const pattern = next();
    values.push(`%${escaped}%`);
    conditions.push(
      `(question ILIKE ${pattern} OR COALESCE(answer, '') ILIKE ${pattern} ` +
        `OR array_to_string(COALESCE(steps, ARRAY[]::TEXT[]), ' ') ILIKE ${pattern} ` +
        `OR ${CATEGORY_LABEL_SQL} ILIKE ${pattern} ` +
        `OR (CASE type WHEN 'faq' THEN 'faq' ELSE 'panduan' END) ILIKE ${pattern})`,
    );
  }
  return { text: `WHERE ${conditions.join(' AND ')}`, values };
}

/** Penyimpanan bantuan di PostgreSQL memakai pool pg. */
export class PgHelpRepository implements HelpRepository {
  constructor(private readonly pool: Pool) {}

  /** Menghitung entri yang cocok di Postgres. */
  async countHelpEntries(filters: HelpFilters): Promise<number> {
    const where = helpFilterWhere(filters, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM help_entries ${where.text}`,
      where.values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman entri yang cocok di Postgres. */
  async listHelpEntries(input: ListHelpInput): Promise<HelpEntry[]> {
    const where = helpFilterWhere(input, 1);
    const values = [...where.values, input.limit, input.offset];
    const limitParam = where.values.length + 1;
    const offsetParam = where.values.length + 2;
    const { rows } = await this.pool.query<HelpEntryRow>(
      `SELECT entry_id, channels, category, type, question, answer, steps, sort_order, is_active
       FROM help_entries ${where.text} ORDER BY sort_order ASC, entry_id ASC
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map(toHelpEntry);
  }
}
