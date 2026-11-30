import { toJakartaDateString } from '../../shared/dates.js';
import type { Pagination } from '../../shared/envelope.js';
import { ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { paginate } from '../../shared/pagination.js';
import type { ListMaterialsQuery, MaterialBody } from './materials.schemas.js';
import type { MaterialRepository, SalesMaterial } from './materials.repository.js';

/** Hasil daftar materi beserta pagination untuk respons. */
export interface MaterialListResult {
  items: MaterialBody[];
  pagination: Pagination;
}

/** Baru: terbit dalam 14 hari terakhir (cerminan aplikasi). */
function isNewOn(publishedAt: string, todayJakarta: string): boolean {
  const dayMs = 24 * 60 * 60 * 1000;
  const published = new Date(`${publishedAt}T00:00:00+07:00`).getTime();
  const today = new Date(`${todayJakarta}T00:00:00+07:00`).getTime();
  const age = today - published;
  return age >= 0 && age < 14 * dayMs;
}

/** Mengubah materi database menjadi respons + penanda kedaluwarsa. */
export function toMaterialBody(material: SalesMaterial, todayJakarta: string): MaterialBody {
  return {
    material_id: material.id,
    title: material.title,
    kind: material.kind as MaterialBody['kind'],
    category: material.category as MaterialBody['category'],
    format: material.format as MaterialBody['format'],
    spec: material.spec,
    sizeBytes: material.sizeBytes,
    ...(material.durationLabel ? { durationLabel: material.durationLabel } : {}),
    publishedAt: material.publishedAt,
    expiresAt: material.expiresAt,
    canDownload: material.canDownload,
    canShare: material.canShare,
    fileUrl: material.fileUrl,
    isExpired: material.expiresAt !== null && todayJakarta > material.expiresAt,
    isNew: isNewOn(material.publishedAt, todayJakarta),
  };
}

/** Logika bisnis materi promosi: daftar + filter. */
export class MaterialService {
  constructor(private readonly materials: MaterialRepository) {}

  /** Mengambil halaman materi aktif sesuai filter dan urutan. */
  async listMaterials(query: ListMaterialsQuery): Promise<MaterialListResult> {
    const todayJakarta = toJakartaDateString(new Date());
    const filters = {
      q: query.q,
      kind: query.kind,
      category: query.category,
      format: query.format,
      hideExpired: query.hideExpired,
    };
    const total = await this.materials.countMaterials(filters, todayJakarta);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.materials.listMaterials(
      { ...filters, sort: query.sort, limit: query.per_page, offset },
      todayJakarta,
    );
    return { items: rows.map((row) => toMaterialBody(row, todayJakarta)), pagination };
  }

  /**
   * Menyelesaikan tautan unduh satu materi: menegakkan aturan
   * canDownload dan kedaluwarsa di server (cerminan gate MaterialCard).
   * Catatan: berkas /uploads masih publik bila URL-nya diketahui;
   * endpoint ini menutup jalur aplikasi resmi, bukan hotlink mentah.
   */
  async resolveDownload(id: string): Promise<{ fileUrl: string; filename: string }> {
    const material = await this.materials.findMaterialById(id);
    if (!material) {
      throw new NotFoundError('Materi tidak ditemukan');
    }
    const todayJakarta = toJakartaDateString(new Date());
    if (material.expiresAt !== null && todayJakarta > material.expiresAt) {
      throw new ForbiddenError('Materi sudah kedaluwarsa dan tidak bisa diunduh.');
    }
    if (!material.canDownload) {
      throw new ForbiddenError('Materi ini tidak boleh diunduh.');
    }
    return { fileUrl: material.fileUrl, filename: filenameOf(material.fileUrl, material.title) };
  }
}

/** Nama berkas dari URL upload (segmen terakhir path). */
function filenameOf(fileUrl: string, fallbackTitle: string): string {
  const path = fileUrl.split('?')[0] ?? '';
  const last = path.split('/').filter(Boolean).pop();
  return last && last.includes('.') ? last : `${fallbackTitle}.bin`;
}
