/**
 * Mengubah nilai DATE Postgres menjadi string YYYY-MM-DD. Driver pg
 * mem-parse DATE sebagai tengah malam lokal server, jadi komponen lokal
 * (bukan toISOString UTC) yang merefleksikan tanggal tersimpan persis.
 */
export function toIsoDate(value: Date | string | null): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${day}`;
  }
  return value.slice(0, 10);
}

/**
 * Mengambil tanggal kalender Jakarta (UTC+7, tanpa DST) dari sebuah waktu.
 * Dipakai agar lastVisitOn mengikuti tanggal yang dilihat user Indonesia.
 */
export function toJakartaDateString(value: Date): string {
  return new Date(value.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Nama bulan Indonesia untuk label periode. */
const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/** Mengambil periode YYYY-MM kalender Jakarta dari sebuah waktu. */
export function toJakartaPeriod(value: Date): string {
  return toJakartaDateString(value).slice(0, 7);
}

/** Mengubah periode YYYY-MM menjadi label "November 2026". */
export function periodLabelId(period: string): string {
  const [year, month] = period.split('-');
  const name = MONTH_NAMES_ID[Number(month) - 1] ?? month;
  return `${name} ${year}`;
}

/** Nama bulan pendek Indonesia untuk rentang tanggal. */
const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

/** Awal bulan (UTC) untuk periode YYYY-MM. */
export function periodStartUtc(period: string): Date {
  return new Date(`${period}-01T00:00:00.000Z`);
}

/** Awal bulan berikut (UTC) untuk periode YYYY-MM. */
export function nextPeriodStartUtc(period: string): Date {
  const [year, month] = period.split('-').map(Number);
  const next = month === 12 ? new Date(Date.UTC(year + 1, 0, 1)) : new Date(Date.UTC(year, month, 1));
  return next;
}

/** Label rentang "1 Nov 2026 – 30 Nov 2026" untuk periode YYYY-MM. */
export function periodRangeLabelId(period: string): string {
  const [year, month] = period.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const short = MONTH_SHORT_ID[month - 1] ?? String(month);
  return `1 ${short} ${year} – ${lastDay} ${short} ${year}`;
}

/** Sisa hari kalender Jakarta sampai akhir periode YYYY-MM. */
export function remainingDaysInPeriod(period: string, now: Date): number {
  const [year, month] = period.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const endDay = `${period}-${String(lastDay).padStart(2, '0')}`;
  const today = toJakartaDateString(now);
  const dayNumber = (day: string): number =>
    Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) /
    (24 * 60 * 60 * 1000);
  return Math.max(0, Math.round(dayNumber(endDay) - dayNumber(today)));
}
