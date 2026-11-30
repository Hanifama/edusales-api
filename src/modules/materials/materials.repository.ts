import type { Pool } from 'pg';

/** Materi promosi apa adanya dari database. */
export interface SalesMaterial {
  id: string;
  title: string;
  kind: string;
  category: string;
  format: string;
  spec: string;
  sizeBytes: number;
  durationLabel: string | null;
  publishedAt: string;
  expiresAt: string | null;
  canDownload: boolean;
  canShare: boolean;
  fileUrl: string;
}

/** Urutan daftar materi. */
export type MaterialSort = 'recent' | 'name' | 'size_asc' | 'size_desc';

/** Filter daftar materi. */
export interface MaterialFilters {
  q?: string;
  kind?: string;
  category?: string;
  format?: string;
  hideExpired?: boolean;
}

/** Input daftar materi plus urut dan jendela halaman. */
export interface ListMaterialsInput extends MaterialFilters {
  sort: MaterialSort;
  limit: number;
  offset: number;
}

/** Kontrak penyimpanan materi promosi. */
export interface MaterialRepository {
  /** Menghitung total materi yang cocok dengan filter. */
  countMaterials(filters: MaterialFilters, todayJakarta: string): Promise<number>;
  /** Mengambil halaman materi yang cocok dengan filter. */
  listMaterials(input: ListMaterialsInput, todayJakarta: string): Promise<SalesMaterial[]>;
  /** Mengambil satu materi aktif, null bila tidak ada. */
  findMaterialById(id: string): Promise<SalesMaterial | null>;
}

/** Label jenis untuk pencarian (cerminan aplikasi). */
const KIND_LABELS: Record<string, string> = {
  brochure: 'Brosur',
  photo: 'Foto',
  video: 'Video',
  social: 'Sosial Media',
};

/** Label kategori untuk pencarian (cerminan aplikasi). */
const CATALOG_LABELS: Record<string, string> = {
  herbal: 'Herbal',
  kosmetik: 'Kosmetik',
  suplemen: 'Suplemen',
  kesehatan: 'Kesehatan',
};

/** Kedaluwarsa: hari ini Jakarta melewati tanggal kedaluwarsa. */
function isExpiredOn(material: SalesMaterial, todayJakarta: string): boolean {
  return material.expiresAt !== null && todayJakarta > material.expiresAt;
}

/** Cek kecocokan filter untuk satu materi (dipakai implementasi memori). */
function matchesMaterialFilters(
  material: SalesMaterial,
  filters: MaterialFilters,
  todayJakarta: string,
): boolean {
  if (filters.kind && filters.kind !== 'all' && material.kind !== filters.kind) {
    return false;
  }
  if (filters.category && filters.category !== 'all' && material.category !== filters.category) {
    return false;
  }
  if (filters.format && filters.format !== 'all' && material.format !== filters.format) {
    return false;
  }
  if (filters.hideExpired && isExpiredOn(material, todayJakarta)) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (!q) {
    return true;
  }
  const haystack = [
    material.title,
    material.format,
    material.spec,
    KIND_LABELS[material.kind] ?? '',
    CATALOG_LABELS[material.category] ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

/** Mengurutkan materi cerminan aplikasi. */
function sortMaterialsInMemory(materials: SalesMaterial[], sort: MaterialSort): SalesMaterial[] {
  const copy = [...materials];
  switch (sort) {
    case 'name':
      return copy.sort((a, b) => a.title.localeCompare(b.title, 'id') || a.id.localeCompare(b.id));
    case 'size_asc':
      return copy.sort((a, b) => a.sizeBytes - b.sizeBytes || a.id.localeCompare(b.id));
    case 'size_desc':
      return copy.sort((a, b) => b.sizeBytes - a.sizeBytes || a.id.localeCompare(b.id));
    case 'recent':
      return copy.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
  }
}

/** Penyimpanan materi di memori untuk tests. */
export class InMemoryMaterialRepository implements MaterialRepository {
  private readonly materialsById = new Map<string, SalesMaterial>();

  /** Menanam materi untuk kebutuhan tests. */
  seedMaterial(material: SalesMaterial): void {
    this.materialsById.set(material.id, material);
  }

  /** Mengambil satu materi dari Map. */
  async findMaterialById(id: string): Promise<SalesMaterial | null> {
    return this.materialsById.get(id) ?? null;
  }

  /** Menghitung materi yang cocok dari Map. */
  async countMaterials(filters: MaterialFilters, todayJakarta: string): Promise<number> {
    return [...this.materialsById.values()].filter((material) =>
      matchesMaterialFilters(material, filters, todayJakarta),
    ).length;
  }

  /** Mengambil halaman materi yang cocok dari Map. */
  async listMaterials(input: ListMaterialsInput, todayJakarta: string): Promise<SalesMaterial[]> {
    const filtered = [...this.materialsById.values()].filter((material) =>
      matchesMaterialFilters(material, input, todayJakarta),
    );
    const sorted = sortMaterialsInMemory(filtered, input.sort);
    return sorted.slice(input.offset, input.offset + input.limit);
  }
}

/** Baris mentah tabel materials dari driver pg. */
interface MaterialRow {
  material_id: string;
  title: string;
  kind: string;
  category: string;
  format: string;
  spec: string;
  size_bytes: string | number;
  duration_label: string | null;
  published_at: Date | string;
  expires_at: Date | string | null;
  can_download: boolean;
  can_share: boolean;
  file_url: string;
}

/** Kolom DATE pg menjadi YYYY-MM-DD kalender tersimpan. */
function dateCellToString(value: Date | string): string {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}

/** Memetakan baris database menjadi SalesMaterial. */
function toMaterial(row: MaterialRow): SalesMaterial {
  return {
    id: row.material_id,
    title: row.title,
    kind: row.kind,
    category: row.category,
    format: row.format,
    spec: row.spec,
    sizeBytes: Number(row.size_bytes),
    durationLabel: row.duration_label,
    publishedAt: dateCellToString(row.published_at),
    expiresAt: row.expires_at === null ? null : dateCellToString(row.expires_at),
    canDownload: row.can_download,
    canShare: row.can_share,
    fileUrl: row.file_url,
  };
}

/** Label jenis untuk pencarian di SQL. */
const KIND_LABEL_SQL = `CASE kind
  WHEN 'brochure' THEN 'Brosur' WHEN 'photo' THEN 'Foto'
  WHEN 'video' THEN 'Video' ELSE 'Sosial Media' END`;

/** Label kategori untuk pencarian di SQL. */
const CATALOG_LABEL_SQL = `CASE category
  WHEN 'herbal' THEN 'Herbal' WHEN 'kosmetik' THEN 'Kosmetik'
  WHEN 'suplemen' THEN 'Suplemen' ELSE 'Kesehatan' END`;

/** Klausa WHERE daftar materi; urutan parameter mengikuti argumen. */
function materialFilterWhere(
  filters: MaterialFilters,
  todayJakarta: string,
  startAt: number,
): { text: string; values: unknown[] } {
  const conditions = ['is_active = true'];
  const values: unknown[] = [];
  // Nomor placeholder diambil SEBELUM push agar $1 merujuk values[0].
  const next = (): string => `$${startAt + values.length}`;
  if (filters.kind && filters.kind !== 'all') {
    const param = next();
    values.push(filters.kind);
    conditions.push(`kind = ${param}`);
  }
  if (filters.category && filters.category !== 'all') {
    const param = next();
    values.push(filters.category);
    conditions.push(`category = ${param}`);
  }
  if (filters.format && filters.format !== 'all') {
    const param = next();
    values.push(filters.format);
    conditions.push(`format = ${param}`);
  }
  if (filters.hideExpired) {
    const param = next();
    values.push(todayJakarta);
    conditions.push(`(expires_at IS NULL OR expires_at >= ${param})`);
  }
  const q = filters.q?.trim();
  if (q) {
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const pattern = next();
    values.push(`%${escaped}%`);
    conditions.push(
      `(title ILIKE ${pattern} OR format ILIKE ${pattern} OR spec ILIKE ${pattern} ` +
        `OR ${KIND_LABEL_SQL} ILIKE ${pattern} OR ${CATALOG_LABEL_SQL} ILIKE ${pattern})`,
    );
  }
  return { text: `WHERE ${conditions.join(' AND ')}`, values };
}

/** Klausa ORDER BY yang aman (allowlist, bukan interpolasi mentah). */
function materialOrderBy(sort: MaterialSort): string {
  switch (sort) {
    case 'name':
      return 'ORDER BY title ASC, material_id ASC';
    case 'size_asc':
      return 'ORDER BY size_bytes ASC, material_id ASC';
    case 'size_desc':
      return 'ORDER BY size_bytes DESC, material_id ASC';
    case 'recent':
      return 'ORDER BY published_at DESC, material_id ASC';
  }
}

/** Penyimpanan materi di PostgreSQL memakai pool pg. */
export class PgMaterialRepository implements MaterialRepository {
  constructor(private readonly pool: Pool) {}

  /** Menghitung materi yang cocok di Postgres. */
  async countMaterials(filters: MaterialFilters, todayJakarta: string): Promise<number> {
    const where = materialFilterWhere(filters, todayJakarta, 1);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM materials ${where.text}`,
      where.values,
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman materi yang cocok di Postgres. */
  async listMaterials(input: ListMaterialsInput, todayJakarta: string): Promise<SalesMaterial[]> {
    const where = materialFilterWhere(input, todayJakarta, 1);
    const values = [...where.values, input.limit, input.offset];
    const limitParam = where.values.length + 1;
    const offsetParam = where.values.length + 2;
    const { rows } = await this.pool.query<MaterialRow>(
      `SELECT material_id, title, kind, category, format, spec, size_bytes,
         duration_label, published_at, expires_at, can_download, can_share, file_url
       FROM materials ${where.text} ${materialOrderBy(input.sort)}
       LIMIT $${limitParam} OFFSET $${offsetParam}`,
      values,
    );
    return rows.map(toMaterial);
  }

  /** Mengambil satu materi aktif di Postgres. */
  async findMaterialById(id: string): Promise<SalesMaterial | null> {
    const { rows } = await this.pool.query<MaterialRow>(
      `SELECT material_id, title, kind, category, format, spec, size_bytes,
         duration_label, published_at, expires_at, can_download, can_share, file_url
       FROM materials WHERE material_id = $1 AND is_active = true`,
      [id],
    );
    const row = rows[0];
    return row ? toMaterial(row) : null;
  }
}
