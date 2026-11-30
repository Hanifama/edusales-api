import { NotFoundError } from '../../shared/errors.js';
import type { Pagination } from '../../shared/envelope.js';
import { paginate } from '../../shared/pagination.js';
import type {
  ListProductsQuery,
  ProductDetailBody,
  ProductSummaryBody,
} from './catalog.schemas.js';
import type { CatalogRepository, Product } from './catalog.repository.js';

/** Hasil daftar produk beserta pagination untuk respons. */
export interface ProductListResult {
  items: ProductSummaryBody[];
  pagination: Pagination;
}

/** Mengubah produk internal menjadi ringkasan kartu daftar. */
export function toProductSummaryBody(product: Product): ProductSummaryBody {
  return {
    product_id: product.id,
    sku: product.sku,
    name: product.name,
    tagline: product.tagline,
    brand: product.brand,
    categories: product.categories,
    unit: product.unit,
    price: product.price,
    rrp: product.rrp,
    featured: product.featured,
    summary: product.summary,
    imageUrl: product.imageUrl,
  };
}

/** Mengubah produk internal menjadi detail lengkap. */
export function toProductDetailBody(product: Product): ProductDetailBody {
  return {
    ...toProductSummaryBody(product),
    description: product.description,
    benefits: product.benefits,
    specs: product.specs,
    terms: product.terms,
    createdAt: product.createdAt.toISOString(),
  };
}

/** Logika bisnis katalog: daftar, cari, dan detail produk aktif. */
export class CatalogService {
  constructor(private readonly products: CatalogRepository) {}

  /** Mengambil halaman produk aktif sesuai filter, urut, dan halaman. */
  async listProducts(query: ListProductsQuery): Promise<ProductListResult> {
    const total = await this.products.countProducts(query);
    const { pagination, offset } = paginate(total, query.page, query.per_page);
    const items = await this.products.listProducts({
      q: query.q,
      category: query.category,
      brand: query.brand,
      sort: query.sort,
      limit: query.per_page,
      offset,
    });
    return { items: items.map(toProductSummaryBody), pagination };
  }

  /** Mengambil detail satu produk aktif, 404 bila tidak ada. */
  async getProductDetail(id: string): Promise<ProductDetailBody> {
    const product = await this.products.findProductById(id);
    if (!product) {
      throw new NotFoundError('Produk tidak ditemukan');
    }
    return toProductDetailBody(product);
  }

  /** Mengambil daftar brand unik terurut. */
  async listBrands(): Promise<string[]> {
    return this.products.listBrands();
  }
}
