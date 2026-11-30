import { z } from 'zod';
import { phoneSchema } from '../../shared/phone.js';
import { paginationQuerySchema } from '../../shared/pagination.js';

/** Status toko cerminan aplikasi. */
export const storeStatusSchema = z.enum(['active', 'followup', 'inactive']);

/** Urutan daftar toko cerminan aplikasi. */
export const storeSortSchema = z.enum(['recent', 'name', 'sales']).default('recent');

/** Query daftar toko: cari, filter, urut, dan halaman. */
export const listStoresQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'followup', 'inactive', 'all']).default('all'),
  region: z.string().trim().max(100).optional(),
  sort: storeSortSchema,
});

/** Query cek duplikat toko. */
export const storeDuplicatesQuerySchema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi'),
  phone: z.string().trim().min(1, 'Nomor HP wajib diisi'),
  region: z.string().trim().min(1, 'Wilayah wajib diisi'),
  excludeId: z.string().trim().min(1).optional(),
});

/** Titik GPS bukti lokasi toko. */
export const storeLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().nullable(),
});

/** Body tambah toko, cerminan skema aplikasi. */
export const createStoreSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    name: z.string().trim().min(3, 'Nama toko minimal 3 karakter').max(200),
    address: z.string().trim().min(10, 'Tulis alamat selengkapnya').max(500),
    pic: z.string().trim().min(2, 'Nama penanggung jawab (PIC) wajib diisi').max(100),
    phone: phoneSchema,
    region: z.string().trim().min(1, 'Pilih wilayah toko').max(100),
    photoUrl: z.string().trim().min(1).max(500).optional(),
    location: storeLocationSchema,
  })
  .meta({
    examples: [
      {
        clientRequestId: 'd9b1d8e0-7a6b-4c5d-9e8f-0123456789ab',
        name: 'Toko Sejahtera',
        address: 'Jl. Melati No. 12, Jakarta Selatan',
        pic: 'Hendra Gunawan',
        phone: '0812-3456-7890',
        region: 'Jakarta Selatan',
        location: { latitude: -6.2607, longitude: 106.8104, accuracy: 12 },
      },
    ],
  });

/** Body ubah toko: objek penuh cerminan form aplikasi. */
export const updateStoreSchema = z.object({
  name: z.string().trim().min(3, 'Nama toko minimal 3 karakter').max(200),
  address: z.string().trim().min(10, 'Tulis alamat selengkapnya').max(500),
  pic: z.string().trim().min(2, 'Nama penanggung jawab (PIC) wajib diisi').max(100),
  phone: phoneSchema,
  region: z.string().trim().min(1, 'Pilih wilayah toko').max(100),
  photoUrl: z.string().trim().min(1).max(500).optional(),
  reason: z.string().trim().min(1).max(500).optional(),
});

/** Bentuk ringkas toko untuk kartu daftar. */
export const storeSummarySchema = z.object({
  store_id: z.string(),
  name: z.string(),
  region: z.string(),
  phone: z.string(),
  photoUri: z.string().nullable(),
  status: z.string(),
  visitCount: z.number(),
  salesTotal: z.number(),
  lastVisit: z.string().nullable(),
  createdAt: z.string(),
});

/** Bentuk relasi toko-sales di respons detail. */
export const storeRelationshipSchema = z.object({
  assignedSince: z.string(),
  region: z.string(),
  assignedSalesName: z.string(),
  lastVisitAt: z.string().optional(),
  lastSaleAt: z.string().optional(),
  notes: z.string().optional(),
});

/** Bentuk aktivitas toko (kunjungan/penjualan); terisi modul berikutnya. */
export const storeActivitySchema = z.object({
  id: z.string(),
  kind: z.enum(['visit', 'sale']),
  at: z.string(),
  note: z.string().optional(),
  productCount: z.number().optional(),
  amount: z.number().optional(),
  status: z.string(),
});

/** Bentuk pengajuan edit yang menunggu review di detail toko. */
export const pendingEditRequestSchema = z.object({
  requestedAt: z.string(),
  reason: z.string(),
});

/** Bentuk detail toko. */
export const storeDetailSchema = storeSummarySchema.extend({
  address: z.string(),
  pic: z.string(),
  whatsapp: z.string(),
  // Null untuk toko lama tanpa GPS; app menyembunyikan tombol Maps.
  location: storeLocationSchema.nullable(),
  relationship: storeRelationshipSchema,
  activities: z.array(storeActivitySchema),
  pendingEditRequest: pendingEditRequestSchema.nullable(),
});

/** Query riwayat aktivitas toko: halaman saja. */
/** Kelompok status lintas jenis cerminan aplikasi. */
export const activityGroupSchema = z.enum(['processing', 'needs_revision', 'done', 'closed']);

/** Periode tanggal riwayat cerminan aplikasi. */
export const activityPeriodSchema = z.enum(['all', '7d', '30d']);

/** Query riwayat aktivitas toko: jenis, kelompok status, periode, cari. */
export const listActivitiesQuerySchema = paginationQuerySchema.extend({
  kind: z.enum(['visit', 'sale', 'all']).default('all'),
  group: z.enum([...activityGroupSchema.options, 'all']).default('all'),
  period: activityPeriodSchema.default('all'),
  q: z.string().trim().max(100).optional(),
});

/** Body ajukan perubahan data toko (nilai lengkap + alasan wajib). */
export const createEditRequestSchema = z
  .object({
    clientRequestId: z.string().trim().min(1, 'clientRequestId wajib diisi').max(100),
    name: z.string().trim().min(3, 'Nama toko minimal 3 karakter').max(200),
    address: z.string().trim().min(10, 'Tulis alamat selengkapnya').max(500),
    pic: z.string().trim().min(2, 'Nama penanggung jawab (PIC) wajib diisi').max(100),
    phone: phoneSchema,
    region: z.string().trim().min(1, 'Pilih wilayah toko').max(100),
    photoUrl: z.string().trim().min(1).max(500).optional(),
    reason: z.string().trim().min(5, 'Tulis alasan perubahan').max(500),
  })
  .meta({
    examples: [
      {
        clientRequestId: 'e9f1a8e0-7a6b-4c5d-9e8f-0123456789ab',
        name: 'Toko Sejahtera Baru',
        address: 'Jl. Melati No. 12, Jakarta Selatan',
        pic: 'Hendra Gunawan',
        phone: '0812-3456-7890',
        region: 'Jakarta Selatan',
        reason: 'Koreksi nama dari kunjungan terakhir',
      },
    ],
  });

/** Bentuk pengajuan edit toko. */
export const storeEditRequestSchema = z.object({
  request_id: z.string(),
  storeId: z.string(),
  status: z.string(),
  reason: z.string(),
  requestedAt: z.string(),
});

/** Bentuk hasil ajukan edit: pengajuan plus flag baru. */
export const editRequestCreatedSchema = z.object({
  request: storeEditRequestSchema,
  created: z.boolean(),
});

/** Bentuk hasil tambah toko: detail, flag baru, plus kandidat duplikat. */
export const storeCreatedSchema = z.object({
  store: storeDetailSchema,
  created: z.boolean(),
  duplicates: z.array(
    z.object({
      store: storeSummarySchema,
      reason: z.enum(['phone', 'name']),
    }),
  ),
});

export type ListStoresQuery = z.infer<typeof listStoresQuerySchema>;
export type ListActivitiesQuery = z.infer<typeof listActivitiesQuerySchema>;
export type StoreDuplicatesQuery = z.infer<typeof storeDuplicatesQuerySchema>;
export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;
export type CreateEditRequestInput = z.infer<typeof createEditRequestSchema>;
export type StoreSummaryBody = z.infer<typeof storeSummarySchema>;
export type StoreDetailBody = z.infer<typeof storeDetailSchema>;
