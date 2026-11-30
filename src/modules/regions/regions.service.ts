import type { RegionBody } from './regions.schemas.js';
import type { Region, RegionRepository } from './regions.repository.js';

/** Mengubah wilayah database menjadi respons value/label. */
export function toRegionBody(region: Region): RegionBody {
  return { value: region.slug, label: region.name };
}

/** Logika bisnis master wilayah: daftar publik untuk onboarding. */
export class RegionService {
  constructor(private readonly regions: RegionRepository) {}

  /** Mengambil daftar wilayah aktif terurut. */
  async listRegions(): Promise<RegionBody[]> {
    const rows = await this.regions.listActiveRegions();
    return rows.map(toRegionBody);
  }
}
