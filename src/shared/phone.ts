import { z } from 'zod';

/** Pola HP Indonesia: 08xx, 628xx, atau +628xx (disalin dari aplikasi). */
export const phonePattern = /^(\+62|62|0)8\d{7,12}$/;

/** Menyeragamkan HP: spasi dan strip dibuang, misal "0812-3456" jadi "08123456". */
export function normalizePhone(value: string): string {
  return value.replace(/[\s-]/g, '');
}

/** Menyamarkan HP untuk tampil: 4 depan + tengah + 2 belakang. */
export function maskPhone(value: string): string {
  const digits = normalizePhone(value);
  if (digits.length <= 6) {
    return `${digits.slice(0, 2)}••••${digits.slice(-2)}`;
  }
  return `${digits.slice(0, 4)}••••••${digits.slice(-2)}`;
}

/** Validasi nomor HP Indonesia seperti di aplikasi. */
export const phoneSchema = z
  .string()
  .trim()
  .refine((v) => phonePattern.test(normalizePhone(v)), 'Masukkan nomor HP yang valid');
