import type { Pagination } from '../../shared/envelope.js';
import { paginate } from '../../shared/pagination.js';
import type { HelpEntryBody, ListHelpQuery } from './help.schemas.js';
import type { HelpEntry, HelpRepository } from './help.repository.js';

/** Hasil daftar bantuan beserta pagination untuk respons. */
export interface HelpListResult {
  items: HelpEntryBody[];
  pagination: Pagination;
}

/** Mengubah entri database menjadi respons. */
export function toHelpEntryBody(entry: HelpEntry): HelpEntryBody {
  return {
    entry_id: entry.id,
    category: entry.category as HelpEntryBody['category'],
    type: entry.type as HelpEntryBody['type'],
    question: entry.question,
    answer: entry.answer,
    ...(entry.steps ? { steps: entry.steps } : {}),
  };
}

/** Logika bisnis bantuan: daftar entri publik. */
export class HelpService {
  constructor(private readonly help: HelpRepository) {}

  /** Mengambil halaman entri bantuan sesuai filter. */
  async listHelpEntries(query: ListHelpQuery): Promise<HelpListResult> {
    const filters = { q: query.q, category: query.category, channel: query.channel };
    const total = await this.help.countHelpEntries(filters);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const rows = await this.help.listHelpEntries({ ...filters, limit: query.per_page, offset });
    return { items: rows.map(toHelpEntryBody), pagination };
  }
}
