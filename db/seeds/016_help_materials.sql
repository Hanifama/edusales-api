-- 016_help_materials.sql — entri bantuan + materi promosi contoh.
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).
--
-- Isi disalin dari mock aplikasi. URL materi berbentuk URL upload asli;
-- file fisiknya menyusul lewat POST /api/v1/uploads folder materials.

INSERT INTO help_entries (
  entry_id, channels, category, type, question, answer, steps, sort_order, is_active
) VALUES
  (
    'h1', ARRAY['FL', 'HY'], 'visit', 'guide', 'Cara mencatat kunjungan', NULL,
    ARRAY[
      'Buka Beranda lalu ketuk Tambah Kunjungan, atau buka Detail Toko lalu ketuk Tambah Kunjungan.',
      'Langkah 1: pilih toko serta tanggal dan waktu kunjungan.',
      'Langkah 2: pastikan lokasi GPS didapat, pilih hasil kunjungan, dan tulis catatan bila perlu.',
      'Langkah 3: ambil 1 sampai 5 foto bukti.',
      'Langkah 4: periksa rangkuman lalu ketuk Kirim Kunjungan.'
    ],
    1, true
  ),
  (
    'h2', ARRAY['FL', 'HY'], 'visit', 'faq',
    'Kunjungan saya berstatus Perlu Perbaikan, apa yang harus dilakukan?',
    'Buka Kunjungan, ketuk kunjungan tersebut, baca alasan perbaikan, lalu ketuk Perbaiki Kunjungan. Perbaikan dikirim sebagai versi baru; versi sebelumnya tetap tersimpan di riwayat.',
    NULL, 2, true
  ),
  (
    'h3', ARRAY['FL', 'HY'], 'visit', 'faq',
    'Apakah draf kunjungan hilang bila aplikasi ditutup?',
    'Tidak. Draf disimpan di perangkat dan muncul di bagian Draf Kunjungan pada tab Kunjungan. Draf hanya ada di perangkat ini dan terhapus setelah kunjungan terkirim.',
    NULL, 3, true
  ),
  (
    'h4', ARRAY['FL', 'HY'], 'visit', 'faq',
    'Lokasi GPS tidak terbaca atau izin lokasi ditolak',
    'Aktifkan lokasi di perangkat, lalu ketuk Ambil Ulang Lokasi di form. Bila izin ditolak permanen, buka Akun, Pengaturan, lalu Buka Pengaturan Perangkat dan izinkan lokasi untuk eduSales.',
    NULL, 4, true
  ),
  (
    'h5', ARRAY['FL', 'HY'], 'sale', 'guide', 'Cara mencatat penjualan', NULL,
    ARRAY[
      'Ketuk Input Penjualan di Beranda, atau ikon Input Penjualan pada produk di Katalog.',
      'Pilih pelanggan (toko), tanggal, dan isi nomor referensi (nomor nota atau invoice).',
      'Tambahkan produk beserta jumlah, harga, dan diskon. Total dihitung otomatis.',
      'Tambahkan 1 sampai 5 foto bukti penjualan.',
      'Ketuk Ajukan Penjualan.'
    ],
    5, true
  ),
  (
    'h6', ARRAY['FL', 'HY'], 'sale', 'faq',
    'Mengapa penjualan saya belum masuk total tervalidasi?',
    'Hanya penjualan berstatus Tervalidasi yang dihitung. Penjualan Diajukan menunggu pemeriksaan validator, sedangkan yang Ditolak atau Dibatalkan tidak dihitung.',
    NULL, 6, true
  ),
  (
    'h7', ARRAY['FL', 'HY'], 'sale', 'faq',
    'Penjualan yang sudah tervalidasi salah, bagaimana mengubahnya?',
    'Penjualan tervalidasi terkunci dan tidak bisa diedit. Buka detail penjualan lalu ketuk Ajukan Koreksi atau Ajukan Pembatalan, tulis alasan, dan lampirkan bukti. Perubahan berlaku setelah disetujui.',
    NULL, 7, true
  ),
  (
    'h8', ARRAY['FL', 'HY'], 'store', 'faq',
    'Bagaimana menambah toko baru?',
    'Ketuk Tambah Toko di Beranda atau Daftar Toko, isi data dan foto toko, lalu ajukan. Bila ada toko yang mirip, aplikasi memberi peringatan agar Anda memeriksanya dulu. Toko baru diajukan untuk disetujui.',
    NULL, 8, true
  ),
  (
    'h9', ARRAY['FL', 'OL', 'HY'], 'account', 'faq',
    'Bagaimana mengubah nomor HP, email, atau rekening?',
    'Buka Akun, Profil Saya, lalu Ajukan Perubahan Data. Perubahan diverifikasi dulu, dan rekening baru dipakai untuk pembayaran hanya setelah diverifikasi. Nama, kode sales, channel, wilayah, dan atasan tidak dapat diubah dari aplikasi.',
    NULL, 9, true
  ),
  (
    'h10', ARRAY['FL', 'OL', 'HY'], 'account', 'faq',
    'Bagaimana mengganti password?',
    'Buka Akun, Keamanan, isi password saat ini dan password baru (minimal 8 karakter), lalu simpan.',
    NULL, 10, true
  ),
  (
    'h11', ARRAY['FL', 'OL', 'HY'], 'general', 'faq',
    'Bagaimana menghubungi tim bantuan?',
    'Buka Akun lalu pilih Tiket Bantuan (atau tekan tombol Buka Tiket Bantuan di bagian bawah Pusat Bantuan) untuk membuat pengaduan dan memantau balasan tim Support. Untuk pertanyaan cepat, Anda juga dapat menghubungi atasan Anda atau admin eduSales.',
    NULL, 11, true
  ),
  (
    'h12', ARRAY['FL', 'OL', 'HY'], 'account', 'guide', 'Cara mendaftar akun Sales eduSales', NULL,
    ARRAY[
      'Buka aplikasi lalu pilih Buat Akun Baru.',
      'Daftar dengan email atau nomor HP aktif dan buat password minimal 8 karakter.',
      'Masukkan 6 digit kode OTP yang dikirimkan ke kontak Anda.',
      'Pilih channel kemitraan (Sales Lapangan, Sales Online, atau Sales Hybrid) serta wilayah kerja.',
      'Lengkapi data diri, foto KTP, foto diri, dan nomor rekening pada tahapan KYC.',
      'Kirim pengajuan dan pantau status verifikasi dari tim HRD di layar Status Pendaftaran.'
    ],
    12, true
  ),
  (
    'h13', ARRAY['FL', 'OL', 'HY'], 'account', 'faq',
    'Berapa lama proses verifikasi pendaftaran akun?',
    'Proses verifikasi dokumen KYC dan penugasan channel oleh tim HRD biasanya membutuhkan waktu 1-3 hari kerja. Anda dapat memantau statusnya langsung melalui layar Status Pendaftaran.',
    NULL, 13, true
  ),
  (
    'h14', ARRAY['FL', 'OL', 'HY'], 'account', 'faq',
    'Pengajuan pendaftaran Perlu Perbaikan, apa yang harus dilakukan?',
    'Ketuk tombol Perbaiki Pengajuan pada layar status, periksa catatan dari HRD, lalu unggah ulang bagian dokumen yang bermasalah (misalnya foto KTP buram atau nomor rekening tidak sesuai nama).',
    NULL, 14, true
  ),
  (
    'h15', ARRAY['FL', 'OL', 'HY'], 'general', 'faq',
    'Kode OTP verifikasi tidak kunjung diterima',
    'Pastikan nomor HP atau email yang diisi sudah benar dan memiliki sinyal/koneksi aktif. Tunggu hitungan mundur jeda 60 detik selesai, lalu ketuk tombol Kirim Ulang Kode.',
    NULL, 15, true
  ),
  (
    'ol1', ARRAY['OL', 'HY'], 'activity', 'guide', 'Cara mengajukan aktivitas online', NULL,
    ARRAY[
      'Buka tab Aktivitas lalu ketuk Tambah Aktivitas.',
      'Pilih jenis aktivitas (Posting, Live, Ads, Chat, atau Marketplace), platform, dan produk yang dipromosikan.',
      'Isi tanggal dan waktu, deskripsi, serta isian khusus jenis yang muncul (mis. biaya untuk Ads).',
      'Tambahkan bukti berupa gambar atau video.',
      'Ketuk Ajukan Aktivitas. Status awalnya Diajukan lalu direview.'
    ],
    16, true
  ),
  (
    'ol2', ARRAY['OL', 'HY'], 'activity', 'faq',
    'Bukti apa yang bisa diunggah?',
    'Gambar (JPG, PNG, WebP, HEIC) atau video (MP4, MOV), maksimal 5 berkas dengan total 50 MB. Untuk bukti Chat, hindari memperlihatkan percakapan pribadi pelanggan.',
    NULL, 17, true
  ),
  (
    'ol3', ARRAY['OL', 'HY'], 'activity', 'faq',
    'Aktivitas saya berstatus Perlu Perbaikan, apa yang harus dilakukan?',
    'Buka Riwayat Aktivitas, ketuk aktivitas tersebut, baca alasan perbaikan, lalu ketuk Perbaiki Aktivitas. Perbaikan dikirim sebagai versi baru; versi sebelumnya tetap tersimpan di riwayat.',
    NULL, 18, true
  ),
  (
    'ol4', ARRAY['OL', 'HY'], 'activity', 'faq',
    'Apakah draf aktivitas hilang bila aplikasi ditutup?',
    'Tidak. Ketuk Simpan Draf di form. Draf disimpan di perangkat dan muncul di bagian Draf Tersimpan pada Riwayat Aktivitas. Draf hanya ada di perangkat ini dan terhapus setelah aktivitas diajukan.',
    NULL, 19, true
  ),
  (
    'ol5', ARRAY['OL', 'HY'], 'activity', 'faq',
    'Apa arti status aktivitas?',
    'Diajukan, Review RM, dan Menunggu SH berarti aktivitas sedang ditinjau. Perlu Perbaikan berarti ada yang harus Anda perbaiki. Disetujui dan Ditolak adalah hasil akhir. Hanya aktivitas Disetujui yang dihitung pada target.',
    NULL, 20, true
  ),
  (
    'ol6', ARRAY['OL', 'HY'], 'activity', 'faq',
    'Apakah angka tayangan, klik, dan biaya sudah terverifikasi?',
    'Belum. Angka tersebut diisi oleh sales dan ditinjau oleh reviewer; aplikasi tidak memverifikasinya secara otomatis.',
    NULL, 21, true
  ),
  (
    'ol7', ARRAY['OL', 'HY'], 'product', 'guide', 'Cara memakai Sales Material', NULL,
    ARRAY[
      'Buka tab Penjualan, pilih produk di Katalog Produk, lalu ketuk Lihat Sales Material. Anda juga bisa membukanya dari kartu Sales Material di Beranda.',
      'Cari materi atau saring berdasarkan jenis, produk, dan format.',
      'Ketuk ikon bagikan untuk membagikan materi.'
    ],
    22, true
  ),
  (
    'ol8', ARRAY['OL', 'HY'], 'product', 'faq',
    'Mengapa materi tidak bisa diunduh atau dibagikan?',
    'Materi yang kedaluwarsa ditandai dan tidak dapat diunduh atau dibagikan. Sebagian materi juga hanya boleh dibagikan atau hanya boleh diunduh sesuai izin dari eduSales.',
    NULL, 23, true
  ),
  (
    'ol9', ARRAY['OL', 'HY'], 'product', 'faq',
    'Harga apa yang ikut saat saya membagikan produk?',
    'Hanya harga konsumen yang disarankan. Harga Partner adalah acuan internal dan tidak ikut dibagikan.',
    NULL, 24, true
  )
ON CONFLICT (entry_id) DO NOTHING;

INSERT INTO materials (
  material_id, title, kind, category, format, spec, size_bytes,
  duration_label, published_at, expires_at, can_download, can_share, file_url, is_active
) VALUES
  ('m1', 'Banner Promosi Herbal Imun+', 'social', 'herbal', 'JPG', '1080 × 1080', 1258291, NULL, '2026-11-16', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m1.jpg', true),
  ('m2', 'Brosur Produk Lengkap', 'brochure', 'herbal', 'PDF', 'A4 (2 Halaman)', 5033165, NULL, '2026-11-10', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m2.pdf', true),
  ('m3', 'Video Edukasi Manfaat Herbal', 'video', 'herbal', 'MP4', 'Full HD (1080p)', 38479872, '02:15', '2026-11-08', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m3.mp4', true),
  ('m4', 'Template Instagram Promo', 'social', 'herbal', 'PSD', '1080 × 1080', 9751757, NULL, '2026-11-01', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m4.psd', true),
  ('m5', 'Foto Produk Serum Herbal', 'photo', 'kosmetik', 'PNG', '2000 × 2000', 3250586, NULL, '2026-11-15', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m5.png', true),
  ('m6', 'Katalog Kosmetik Musim Ini', 'brochure', 'kosmetik', 'PDF', 'A4 (8 Halaman)', 13002342, NULL, '2026-10-20', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m6.pdf', true),
  ('m7', 'Video Tutorial Perawatan Malam', 'video', 'kosmetik', 'MP4', 'Full HD (1080p)', 50541363, '01:45', '2026-10-28', NULL, true, false, 'http://localhost:3000/uploads/materials/seed-m7.mp4', true),
  ('m8', 'Story Instagram Flash Sale', 'social', 'kosmetik', 'JPG', '1080 × 1920', 943718, NULL, '2026-11-17', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m8.jpg', true),
  ('m9', 'Brosur Suplemen Harian', 'brochure', 'suplemen', 'PDF', 'A4 (2 Halaman)', 3774874, NULL, '2026-10-05', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m9.pdf', true),
  ('m10', 'Foto Lifestyle Suplemen', 'photo', 'suplemen', 'JPG', '3000 × 2000', 5662310, NULL, '2026-09-25', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m10.jpg', true),
  ('m11', 'Promo Akhir Bulan Oktober', 'social', 'suplemen', 'JPG', '1080 × 1350', 1153434, NULL, '2026-10-25', '2026-10-31', true, true, 'http://localhost:3000/uploads/materials/seed-m11.jpg', true),
  ('m12', 'Panduan Penggunaan Tensimeter', 'brochure', 'kesehatan', 'PDF', 'A5 (4 Halaman)', 2306867, NULL, '2026-10-12', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m12.pdf', true),
  ('m13', 'Video Demo Alat Kesehatan', 'video', 'kesehatan', 'MP4', 'HD (720p)', 23907533, '03:05', '2026-11-12', NULL, false, true, 'http://localhost:3000/uploads/materials/seed-m13.mp4', true),
  ('m14', 'Foto Produk Kesehatan', 'photo', 'kesehatan', 'PNG', '2000 × 2000', 3040870, NULL, '2026-11-14', NULL, true, true, 'http://localhost:3000/uploads/materials/seed-m14.png', true)
ON CONFLICT (material_id) DO NOTHING;
