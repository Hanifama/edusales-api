/** Menyamarkan email untuk tampil: huruf depan + domain (s***@example.com). */
export function maskEmail(value: string): string {
  const [local = '', domain = ''] = value.split('@');
  if (!domain) {
    return '***';
  }
  return `${local.slice(0, 1) || '*'}***@${domain}`;
}
