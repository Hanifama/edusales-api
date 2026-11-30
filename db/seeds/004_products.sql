-- 004_products.sql — 10 produk contoh, id stabil (p1-p5, c1-c5).
-- Dijalankan via: npm run db:seed (atau npm run db:setup)
-- Idempotent: aman dijalankan berulang (ON CONFLICT DO NOTHING).

INSERT INTO products (
  product_id, sku, name, tagline, brand, categories, unit,
  price, rrp, featured, summary, description, benefits, specs,
  terms, is_active, created_at
) VALUES
  (
    'p1', 'SRM-001', 'Serum Herbal 30 ml', 'Serum Herbal 30 ml', 'ImunHerb',
    ARRAY['herbal'], 'botol', 125000, 175000, false,
    'Serum herbal untuk perawatan harian.',
    'Serum Herbal 30 ml adalah produk resmi dari ImunHerb. Gunakan informasi ini sebagai acuan saat menawarkan ke pelanggan.',
    ARRAY['Produk resmi dan terdaftar', 'Kualitas terjaga'],
    '[{"label": "Satuan", "value": "botol"}]',
    'Gunakan sesuai petunjuk pada kemasan. Simpan di tempat sejuk dan kering, jauhkan dari jangkauan anak.',
    true, '2026-11-02'
  ),
  (
    'p2', 'KRM-002', 'Krim Wajah Malam', 'Krim Wajah Malam', 'DermaGlow',
    ARRAY['kosmetik'], 'pcs', 98000, 137000, false,
    'Krim malam untuk melembapkan kulit.',
    'Krim Wajah Malam adalah produk resmi dari DermaGlow. Gunakan informasi ini sebagai acuan saat menawarkan ke pelanggan.',
    ARRAY['Produk resmi dan terdaftar', 'Kualitas terjaga'],
    '[{"label": "Satuan", "value": "pcs"}]',
    'Gunakan sesuai petunjuk pada kemasan. Simpan di tempat sejuk dan kering, jauhkan dari jangkauan anak.',
    true, '2026-11-02'
  ),
  (
    'p3', 'SBN-003', 'Sabun Herbal (karton isi 12)', 'Sabun Herbal (karton isi 12)', 'CareClean',
    ARRAY['herbal', 'kesehatan'], 'karton', 240000, 336000, false,
    'Sabun herbal kemasan karton.',
    'Sabun Herbal (karton isi 12) adalah produk resmi dari CareClean. Gunakan informasi ini sebagai acuan saat menawarkan ke pelanggan.',
    ARRAY['Produk resmi dan terdaftar', 'Kualitas terjaga'],
    '[{"label": "Satuan", "value": "karton"}]',
    'Gunakan sesuai petunjuk pada kemasan. Simpan di tempat sejuk dan kering, jauhkan dari jangkauan anak.',
    true, '2026-11-02'
  ),
  (
    'p4', 'MSK-004', 'Masker Wajah Sachet', 'Masker Wajah Sachet', 'DermaGlow',
    ARRAY['kosmetik'], 'box', 75000, 105000, false,
    'Masker wajah sachet isi 10.',
    'Masker Wajah Sachet adalah produk resmi dari DermaGlow. Gunakan informasi ini sebagai acuan saat menawarkan ke pelanggan.',
    ARRAY['Produk resmi dan terdaftar', 'Kualitas terjaga'],
    '[{"label": "Satuan", "value": "box"}]',
    'Gunakan sesuai petunjuk pada kemasan. Simpan di tempat sejuk dan kering, jauhkan dari jangkauan anak.',
    true, '2026-11-02'
  ),
  (
    'p5', 'TNR-005', 'Toner Alami 100 ml', 'Toner Alami 100 ml', 'DermaGlow',
    ARRAY['kosmetik'], 'botol', 65000, 91000, false,
    'Toner alami penyegar kulit.',
    'Toner Alami 100 ml adalah produk resmi dari DermaGlow. Gunakan informasi ini sebagai acuan saat menawarkan ke pelanggan.',
    ARRAY['Produk resmi dan terdaftar', 'Kualitas terjaga'],
    '[{"label": "Satuan", "value": "botol"}]',
    'Gunakan sesuai petunjuk pada kemasan. Simpan di tempat sejuk dan kering, jauhkan dari jangkauan anak.',
    true, '2026-11-02'
  ),
  (
    'c1', 'IMH-101', 'ImunHerb Extract', 'Ekstrak herbal daya tahan tubuh', 'ImunHerb',
    ARRAY['herbal'], 'botol', 125000, 165000, true,
    'Membantu menjaga daya tahan tubuh dan kebugaran harian.',
    'ImunHerb Extract adalah ekstrak herbal alami untuk membantu menjaga daya tahan tubuh dan kebugaran harian.',
    ARRAY['Menjaga daya tahan tubuh', 'Membantu kebugaran harian', 'Bahan herbal alami'],
    '[{"label": "Isi", "value": "60 kapsul"}, {"label": "Bentuk", "value": "Kapsul"}, {"label": "Satuan", "value": "botol"}]',
    'Gunakan sesuai petunjuk pada kemasan. Simpan di tempat sejuk dan kering, jauhkan dari jangkauan anak.',
    true, '2026-11-15'
  ),
  (
    'c2', 'DGL-102', 'DermaGlow Brightening Cream', 'Krim pencerah wajah', 'DermaGlow',
    ARRAY['kosmetik'], 'pcs', 149000, 199000, false,
    'Krim perawatan wajah untuk mencerahkan dan melembapkan kulit.',
    'DermaGlow Brightening Cream membantu mencerahkan dan melembapkan kulit wajah untuk pemakaian harian.',
    ARRAY['Mencerahkan kulit', 'Melembapkan', 'Cocok untuk pemakaian harian'],
    '[{"label": "Isi", "value": "30 gram"}, {"label": "Bentuk", "value": "Krim"}, {"label": "Satuan", "value": "pcs"}]',
    'Gunakan sesuai petunjuk pada kemasan. Simpan di tempat sejuk dan kering, jauhkan dari jangkauan anak.',
    true, '2026-11-14'
  ),
  (
    'c3', 'OMG-103', 'Omega-3 Fish Oil 1000 mg', 'Suplemen minyak ikan', 'OmegaLife',
    ARRAY['suplemen'], 'botol', 165000, 215000, false,
    'Suplemen Omega-3 untuk menjaga kesehatan jantung.',
    'Omega-3 Fish Oil 1000 mg membantu menjaga kesehatan jantung sebagai bagian dari pola hidup sehat.',
    ARRAY['Mendukung kesehatan jantung', 'Sumber Omega-3'],
    '[{"label": "Isi", "value": "60 softgel"}, {"label": "Bentuk", "value": "Softgel"}, {"label": "Satuan", "value": "botol"}]',
    'Gunakan sesuai petunjuk pada kemasan. Simpan di tempat sejuk dan kering, jauhkan dari jangkauan anak.',
    true, '2026-11-13'
  ),
  (
    'c4', 'CLN-104', 'CareClean Body Wash', 'Sabun mandi antibakteri', 'CareClean',
    ARRAY['kesehatan'], 'botol', 59000, 79000, false,
    'Sabun mandi antibakteri untuk membersihkan dan melindungi kulit.',
    'CareClean Body Wash adalah sabun mandi cair antibakteri untuk membersihkan dan melindungi kulit.',
    ARRAY['Membersihkan kulit', 'Melindungi dari kuman'],
    '[{"label": "Isi", "value": "250 ml"}, {"label": "Bentuk", "value": "Cair"}, {"label": "Satuan", "value": "botol"}]',
    'Gunakan sesuai petunjuk pada kemasan. Simpan di tempat sejuk dan kering, jauhkan dari jangkauan anak.',
    true, '2026-11-12'
  ),
  (
    'c5', 'HBF-105', 'HerbaFit+', 'Suplemen Daya Tahan Tubuh', 'HerbaFit',
    ARRAY['kesehatan', 'herbal'], 'botol', 125000, 175000, false,
    'Suplemen herbal untuk daya tahan tubuh dan stamina.',
    'HerbaFit+ adalah suplemen herbal berkualitas tinggi dengan kombinasi ekstrak meniran, jahe merah, temulawak, dan madu murni yang membantu menjaga daya tahan tubuh, meningkatkan stamina, dan mendukung aktivitas harian Anda.',
    ARRAY['Meningkatkan daya tahan tubuh', 'Menjaga stamina dan energi', 'Membantu pemulihan saat lelah', 'Mendukung kesehatan saluran pernapasan', 'Dengan bahan herbal alami dan aman dikonsumsi harian'],
    '[{"label": "Isi", "value": "60 kapsul"}, {"label": "Bentuk", "value": "Kapsul"}, {"label": "Registrasi", "value": "POM TR223456789"}, {"label": "Komposisi Utama", "value": "Meniran, Jahe Merah, Temulawak, Madu"}, {"label": "Cara Konsumsi", "value": "2 kapsul, 1-2 kali sehari setelah makan"}]',
    'Tidak untuk ibu hamil dan menyusui tanpa konsultasi dokter. Simpan di tempat sejuk dan kering.',
    true, '2026-11-11'
  )
ON CONFLICT (sku) DO NOTHING;
