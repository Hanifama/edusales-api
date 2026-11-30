import type { Pool } from 'pg';

/** Produk katalog apa adanya dari database. */
export interface Product {
  id: string;
  sku: string;
  name: string;
  tagline: string;
  brand: string;
  categories: string[];
  unit: string;
  price: number;
  rrp: number;
  featured: boolean;
  summary: string;
  description: string;
  benefits: string[];
  specs: { label: string; value: string }[];
  terms: string | null;
  imageUrl: string | null;
  isActive: boolean;
  createdAt: Date;
}

/** Filter daftar produk. */
export interface ProductFilters {
  q?: string;
  category?: string;
  brand?: string;
}

/** Urutan daftar produk. */
export type ProductSort = 'recent' | 'name' | 'price_asc' | 'price_desc';

/** Input daftar produk plus sort dan jendela halaman. */
export interface ListProductsInput extends ProductFilters {
  sort: ProductSort;
  limit: number;
  offset: number;
}

/** Kontrak penyimpanan katalog produk. */
export interface CatalogRepository {
  /** Mengambil produk aktif berdasarkan id, null bila tidak ada. */
  findProductById(id: string): Promise<Product | null>;
  /** Menghitung total produk aktif yang cocok dengan filter. */
  countProducts(filters: ProductFilters): Promise<number>;
  /** Mengambil halaman produk aktif yang cocok dengan filter. */
  listProducts(input: ListProductsInput): Promise<Product[]>;
  /** Mengambil daftar brand unik terurut. */
  listBrands(): Promise<string[]>;
}

/** Mengecek kecocokan filter untuk satu produk (dipakai implementasi memori). */
function matchesFilters(product: Product, filters: ProductFilters): boolean {
  if (!product.isActive) {
    return false;
  }
  if (filters.category && !product.categories.includes(filters.category)) {
    return false;
  }
  if (filters.brand && product.brand !== filters.brand) {
    return false;
  }
  const q = filters.q?.trim().toLowerCase();
  if (!q) {
    return true;
  }
  const haystack = [
    product.name,
    product.tagline,
    product.brand,
    product.sku,
    product.summary,
    ...product.categories,
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

/** Mengurutkan produk cerminan aplikasi. */
function sortProductsInMemory(products: Product[], sort: ProductSort): Product[] {
  const copy = [...products];
  switch (sort) {
    case 'name':
      return copy.sort(
        (a, b) => a.name.localeCompare(b.name, 'id') || a.id.localeCompare(b.id),
      );
    case 'price_asc':
      return copy.sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
    case 'price_desc':
      return copy.sort((a, b) => b.price - a.price || a.id.localeCompare(b.id));
    case 'recent':
      return copy.sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id),
      );
  }
}

/** Penyimpanan katalog di memori untuk tests. */
export class InMemoryCatalogRepository implements CatalogRepository {
  private readonly productsById = new Map<string, Product>();

  /** Menanam produk untuk kebutuhan tests. */
  seedProduct(product: Product): void {
    this.productsById.set(product.id, product);
  }

  /** Mengambil produk aktif dari Map berdasarkan id. */
  async findProductById(id: string): Promise<Product | null> {
    const product = this.productsById.get(id);
    return product && product.isActive ? product : null;
  }

  /** Menghitung produk yang cocok dari Map. */
  async countProducts(filters: ProductFilters): Promise<number> {
    return [...this.productsById.values()].filter((product) => matchesFilters(product, filters))
      .length;
  }

  /** Mengambil halaman produk yang cocok dari Map. */
  async listProducts(input: ListProductsInput): Promise<Product[]> {
    const filtered = [...this.productsById.values()].filter((product) =>
      matchesFilters(product, input),
    );
    const sorted = sortProductsInMemory(filtered, input.sort);
    return sorted.slice(input.offset, input.offset + input.limit);
  }

  /** Mengambil brand unik terurut dari Map. */
  async listBrands(): Promise<string[]> {
    const brands = new Set<string>();
    for (const product of this.productsById.values()) {
      if (product.isActive) {
        brands.add(product.brand);
      }
    }
    return [...brands].sort((a, b) => a.localeCompare(b, 'id'));
  }
}

/** Baris mentah tabel products dari driver pg. */
interface ProductRow {
  product_id: string;
  sku: string;
  name: string;
  tagline: string;
  brand: string;
  categories: string[];
  unit: string;
  price: number;
  rrp: number;
  featured: boolean;
  summary: string;
  description: string;
  benefits: string[];
  specs: { label: string; value: string }[];
  terms: string | null;
  image_url: string | null;
  is_active: boolean;
  created_at: Date;
}

/** Memetakan baris database menjadi Product aplikasi. */
function toProduct(row: ProductRow): Product {
  return {
    id: row.product_id,
    sku: row.sku,
    name: row.name,
    tagline: row.tagline,
    brand: row.brand,
    categories: row.categories ?? [],
    unit: row.unit,
    price: Number(row.price),
    rrp: Number(row.rrp),
    featured: row.featured,
    summary: row.summary,
    description: row.description,
    benefits: row.benefits ?? [],
    specs: row.specs ?? [],
    terms: row.terms,
    imageUrl: row.image_url,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

/** Kolom standar tabel products. */
const SELECT_PRODUCT = `SELECT product_id, sku, name, tagline, brand, categories, unit,
  price, rrp, featured, summary, description, benefits, specs, terms,
  image_url, is_active, created_at FROM products`;

/** Klausa WHERE pencarian produk; urutan parameter mengikuti argumen. */
function productFilterWhere(filters: ProductFilters): { text: string; values: unknown[] } {
  const conditions = ['is_active = true'];
  const values: unknown[] = [];
  if (filters.category) {
    values.push(filters.category);
    conditions.push(`$${values.length} = ANY (categories)`);
  }
  if (filters.brand) {
    values.push(filters.brand);
    conditions.push(`brand = $${values.length}`);
  }
  const q = filters.q?.trim();
  if (q) {
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    values.push(`%${escaped}%`);
    const pattern = `$${values.length}`;
    conditions.push(
      `(name ILIKE ${pattern} OR tagline ILIKE ${pattern} OR brand ILIKE ${pattern} ` +
        `OR sku ILIKE ${pattern} OR summary ILIKE ${pattern} ` +
        `OR array_to_string(categories, ' ') ILIKE ${pattern})`,
    );
  }
  return { text: `WHERE ${conditions.join(' AND ')}`, values };
}

/** Klausa ORDER BY yang aman (allowlist, bukan interpolasi mentah). */
function productOrderBy(sort: ProductSort): string {
  switch (sort) {
    case 'name':
      return 'ORDER BY name ASC, product_id ASC';
    case 'price_asc':
      return 'ORDER BY price ASC, product_id ASC';
    case 'price_desc':
      return 'ORDER BY price DESC, product_id ASC';
    case 'recent':
      return 'ORDER BY created_at DESC, product_id ASC';
  }
}

/** Penyimpanan katalog di PostgreSQL memakai pool pg. */
export class PgCatalogRepository implements CatalogRepository {
  constructor(private readonly pool: Pool) {}

  /** Mengambil produk aktif di Postgres berdasarkan id. */
  async findProductById(id: string): Promise<Product | null> {
    const { rows } = await this.pool.query<ProductRow>(
      `${SELECT_PRODUCT} WHERE product_id = $1 AND is_active = true`,
      [id],
    );
    const row = rows[0];
    return row ? toProduct(row) : null;
  }

  /** Menghitung produk yang cocok di Postgres. */
  async countProducts(filters: ProductFilters): Promise<number> {
    const where = productFilterWhere(filters);
    const { rows } = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM products ${where.text}`,
      where.values as unknown[],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /** Mengambil halaman produk yang cocok di Postgres. */
  async listProducts(input: ListProductsInput): Promise<Product[]> {
    const where = productFilterWhere(input);
    const values = [...where.values, input.limit, input.offset];
    const { rows } = await this.pool.query<ProductRow>(
      `${SELECT_PRODUCT} ${where.text} ${productOrderBy(input.sort)} LIMIT $${where.values.length + 1} OFFSET $${where.values.length + 2}`,
      values,
    );
    return rows.map(toProduct);
  }

  /** Mengambil brand unik terurut di Postgres. */
  async listBrands(): Promise<string[]> {
    const { rows } = await this.pool.query<{ brand: string }>(
      'SELECT DISTINCT brand FROM products WHERE is_active = true ORDER BY brand ASC',
    );
    return rows.map((row) => row.brand);
  }
}
