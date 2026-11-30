/** Awalan kode role tim lapangan; sisanya dianggap staf berakses penuh. */
const SALES_ROLE_PREFIX = 'sales_';

/**
 * Menentukan apakah kumpulan role termasuk staf (akses penuh) atau sales
 * (terbatas milik sendiri). Aturan sementara sampai cakupan wilayah
 * (BRD W02) diimplementasikan.
 */
export function isStaffMember(roles: string[]): boolean {
  return roles.some((role) => !role.startsWith(SALES_ROLE_PREFIX));
}
