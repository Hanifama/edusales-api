-- 008_products.sql — master katalog produk (BRD M25-M26).

CREATE TABLE IF NOT EXISTS products (
  product_id VARCHAR(36) PRIMARY KEY,
  sku VARCHAR(50),
  name VARCHAR(200),
  tagline VARCHAR(255),
  brand VARCHAR(100),
  categories TEXT[],
  unit VARCHAR(30),
  price INTEGER,
  rrp INTEGER,
  featured BOOLEAN DEFAULT false,
  summary TEXT,
  description TEXT,
  benefits TEXT[],
  specs JSONB,
  terms TEXT,
  image_url TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- SKU unik antar semua produk.
CREATE UNIQUE INDEX IF NOT EXISTS products_sku_unique ON products (sku);

-- Filter brand dan urut nama.
CREATE INDEX IF NOT EXISTS products_brand_idx ON products (brand);

-- Filter keanggotaan kategori (array).
CREATE INDEX IF NOT EXISTS products_categories_idx ON products USING GIN (categories);

-- Urut terbaru.
CREATE INDEX IF NOT EXISTS products_created_at_idx ON products (created_at);
