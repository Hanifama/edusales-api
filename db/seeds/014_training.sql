-- 014_training.sql — 3 modul training + kuis + perjanjian kemitraan.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- Isi disalin dari mock aplikasi agar layar mobile langsung terisi.

INSERT INTO training_modules (
  module_id, title, category, duration_minutes, summary, passing_score, sort_order, is_active
) VALUES
  (
    'tr-1', 'Pengenalan Produk & Paket Kemitraan eduSales', 'product', 15,
    'Memahami produk unggulan Edunomic, segmentasi sekolah/toko mitra, dan poin nilai jual utama.',
    70, 1, true
  ),
  (
    'tr-2', 'SOP Kunjungan Toko & Pencatatan Penjualan', 'sop', 12,
    'Standar operasional check-in lokasi kunjungan, pengambilan foto bukti, serta pelaporan transaksi sah.',
    70, 2, true
  ),
  (
    'tr-3', 'Etika Kemitraan, Anti-Fraud & Kerahasiaan Data', 'compliance', 10,
    'Aturan integritas pelaporan aktivitas, perlindungan data toko/pelanggan, dan konsekuensi pelanggaran.',
    70, 3, true
  )
ON CONFLICT (module_id) DO NOTHING;

INSERT INTO training_sections (section_id, module_id, heading, body, bullets, sort_order) VALUES
  (
    'trs-1', 'tr-1', '1. Portofolio Produk Utama',
    'Edunomic menyediakan paket buku ajar, modul pembelajaran digital, dan perlengkapan edukasi terintegrasi untuk sekolah serta toko mitra.',
    ARRAY[
      'Paket Kurikulum Sekolah: buku cetak + akses bank soal digital.',
      'Paket Toko Mitra: stok buku populer dengan margin kompetitif.',
      'Layanan pendampingan aktivasi untuk sekolah dan mitra baru.'
    ],
    1
  ),
  (
    'trs-2', 'tr-1', '2. Menentukan Kebutuhan Pelanggan',
    'Sebelum menawarkan paket, pastikan sales menggali kebutuhan jumlah siswa, jenjang pendidikan, dan jadwal pengadaan mitra.',
    NULL, 2
  ),
  (
    'trs-3', 'tr-2', '1. Verifikasi Kunjungan Lapangan',
    'Setiap kunjungan toko wajib mencatat lokasi GPS yang akurat dan melampirkan foto kondisi atau aktivitas di toko terkait.',
    ARRAY[
      'Pastikan GPS aktif saat berada di lokasi toko.',
      'Jika koneksi lemah, simpan sebagai draf lalu kirim ulang saat sinyal stabil.',
      'Catat hasil kunjungan dan tindak lanjut yang disepakati.'
    ],
    1
  ),
  (
    'trs-4', 'tr-2', '2. Pencatatan Penjualan & Atribusi',
    'Setiap transaksi harus menyertakan nomor referensi faktur/nota dan bukti pembayaran atau serah terima yang jelas agar lolos validasi.',
    NULL, 2
  ),
  (
    'trs-5', 'tr-3', '1. Integritas Pelaporan',
    'Seluruh data kunjungan, tautan promosi online, dan bukti penjualan harus berasal dari aktivitas nyata dan dapat dipertanggungjawabkan.',
    ARRAY[
      'Dilarang memanipulasi foto, lokasi GPS, atau duplikasi faktur.',
      'Setiap koreksi atau pembatalan transaksi wajib diajukan melalui alur resmi.'
    ],
    1
  ),
  (
    'trs-6', 'tr-3', '2. Kerahasiaan Data Mitra',
    'Kontak pemilik toko, riwayat pembelian, dan data internal perusahaan tidak boleh dibagikan kepada pihak luar di luar kepentingan operasional eduSales.',
    NULL, 2
  )
ON CONFLICT (section_id) DO NOTHING;

INSERT INTO training_quiz (
  question_id, module_id, question, options, correct_index, explanation, sort_order
) VALUES
  (
    'q1-1', 'tr-1',
    'Langkah pertama sebelum menawarkan paket produk ke toko atau sekolah mitra adalah?',
    ARRAY[
      'Langsung mengirim tagihan pembayaran',
      'Menggali kebutuhan jenjang, kapasitas, dan jadwal pengadaan mitra',
      'Menjanjikan diskon khusus tanpa konfirmasi'
    ],
    1, 'Penawaran yang tepat selalu dimulai dari identifikasi kebutuhan mitra.', 1
  ),
  (
    'q1-2', 'tr-1',
    'Apa keunggulan utama Paket Kurikulum Sekolah Edunomic?',
    ARRAY[
      'Menggabungkan buku cetak dengan akses bank soal digital',
      'Hanya tersedia untuk pembelian tunai harian',
      'Tidak memerlukan pencatatan penjualan di aplikasi'
    ],
    0, 'Paket Kurikulum menggabungkan materi cetak dan pendukung digital.', 2
  ),
  (
    'q2-1', 'tr-2',
    'Apa yang harus dilakukan sales jika koneksi internet melemah saat mengisi form kunjungan?',
    ARRAY[
      'Menutup aplikasi tanpa menyimpan',
      'Menyimpan draf di aplikasi dan mengirim ulang saat koneksi stabil',
      'Menginput kunjungan dari lokasi rumah keesokan harinya'
    ],
    1, 'Simpan draf agar catatan dan foto tetap tersimpan aman di perangkat.', 1
  ),
  (
    'q2-2', 'tr-2',
    'Dokumen apa yang wajib dilampirkan saat mencatat transaksi penjualan?',
    ARRAY[
      'Foto kartu keluarga sales',
      'Nomor referensi transaksi dan bukti penjualan yang jelas',
      'Screenshot beranda aplikasi'
    ],
    1, 'Nomor referensi dan bukti sah diperlukan untuk proses validasi.', 2
  ),
  (
    'q3-1', 'tr-3',
    'Jika terdapat kesalahan input jumlah atau harga pada penjualan yang sudah dikirim, tindakan yang benar adalah?',
    ARRAY[
      'Membiarkannya tanpa laporan',
      'Mengajukan koreksi atau pembatalan melalui menu resmi di detail penjualan',
      'Membuat transaksi fiktif baru sebagai penyeimbang'
    ],
    1, 'Perubahan pasca-kirim dilakukan lewat pengajuan koreksi/pembatalan resmi.', 1
  ),
  (
    'q3-2', 'tr-3',
    'Bagaimana perlakuan terhadap data kontak toko dan pelanggan mitra?',
    ARRAY[
      'Boleh dibagikan bebas di grup publik',
      'Dijaga kerahasiaannya dan hanya digunakan untuk operasional eduSales',
      'Boleh dijual ke pihak ketiga'
    ],
    1, 'Data mitra bersifat rahasia dan hanya untuk kepentingan operasional.', 2
  )
ON CONFLICT (question_id) DO NOTHING;

INSERT INTO agreements (
  version, title, effective_date, first_party, second_party_role, summary, is_active
) VALUES (
  'v1.2',
  'Perjanjian Kemitraan Sales eduSales',
  '1 November 2026',
  'PT Edunomic Edukasi Indonesia (eduSales)',
  'Mitra Sales (Lapangan / Online / Hybrid)',
  'Mengatur hak, kewajiban, standar operasional, kerahasiaan data, serta ketentuan komisi dan penangguhan kemitraan antara perusahaan dan mitra sales.',
  true
)
ON CONFLICT (version) DO NOTHING;

INSERT INTO agreement_clauses (clause_id, version, title, content, sort_order) VALUES
  (
    'agc-1', 'v1.2', '1. Ruang Lingkup Kemitraan',
    'Mitra Sales bertindak sebagai perwakilan resmi pemasaran produk dan layanan eduSales sesuai wilayah serta channel yang ditetapkan (Lapangan, Online, atau Hybrid).',
    1
  ),
  (
    'agc-2', 'v1.2', '2. Standar Operasional & Integritas Data',
    'Mitra Sales wajib menyampaikan informasi produk secara jujur, mencatat kunjungan, aktivitas online, dan transaksi penjualan sesuai fakta di lapangan tanpa rekayasa bukti maupun lokasi.',
    2
  ),
  (
    'agc-3', 'v1.2', '3. Komisi & Pencairan',
    'Perhitungan dan pencairan komisi mengacu pada transaksi tervalidasi sesuai ketentuan perusahaan yang berlaku serta rekening terdaftar milik Mitra Sales.',
    3
  ),
  (
    'agc-4', 'v1.2', '4. Kerahasiaan Informasi',
    'Seluruh data toko, pelanggan, harga khusus, dan materi internal eduSales wajib dijaga kerahasiaannya selama masa kemitraan maupun setelah kemitraan berakhir.',
    4
  ),
  (
    'agc-5', 'v1.2', '5. Penangguhan & Penghentian Kemitraan',
    'Pelanggaran terhadap integritas pelaporan atau penyalahgunaan data dapat mengakibatkan penangguhan hingga penghentian akses operasional, sementara riwayat transaksi dan hak komisi tetap ditinjau sesuai ketentuan.',
    5
  )
ON CONFLICT (clause_id) DO NOTHING;

-- Progres contoh Rizky: tr-1 selesai (skor 100), tr-2 sedang dipelajari.
INSERT INTO training_progress (
  progress_id, sales_id, module_id, material_read, status,
  best_score, best_correct, best_total, best_passed, best_answers, best_at,
  last_score, last_correct, last_total, last_passed, last_answers, last_at
) VALUES (
  'tp-seed-1', 'b2b2b2b2-0000-4000-8000-000000000002', 'tr-1', true, 'completed',
  100, 2, 2, true, ARRAY[1, 0], now() - interval '6 days',
  100, 2, 2, true, ARRAY[1, 0], now() - interval '6 days'
)
ON CONFLICT (progress_id) DO NOTHING;

INSERT INTO training_progress (progress_id, sales_id, module_id, material_read, status) VALUES (
  'tp-seed-2', 'b2b2b2b2-0000-4000-8000-000000000002', 'tr-2', true, 'in_progress'
)
ON CONFLICT (progress_id) DO NOTHING;
