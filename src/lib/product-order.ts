import type { Product } from '@/lib/catalog'
import { pick } from '@/lib/catalog'

/**
 * One deterministic ordering for every product list on the site.
 *
 * Why it exists: the database query has no ORDER BY on purpose (see
 * `fetchAllDbProducts`), so any list that fell back to its own `.sort()` with a
 * single key was ordered arbitrarily inside each tie — and pagination could
 * repeat or drop a product between pages. Every branch below ends on the slug,
 * which is unique, so the same data always produces the same order.
 */

export type ProductSort = 'featured' | 'new' | 'price-asc' | 'price-desc' | 'name-asc' | 'name-desc'

/** Unknown or missing URL value falls back to the default order. */
export function parseProductSort(value: string | undefined): ProductSort {
  switch (value) {
    case 'featured':
    case 'new':
    case 'price-asc':
    case 'price-desc':
    case 'name-asc':
    case 'name-desc':
      return value
    default:
      return 'featured'
  }
}

/**
 * A product is orderable when it can be added to the cart. `stock` is optional
 * in the model (quote-only lines have no counter), and those count as available
 * rather than as out of stock.
 */
export function isInStock(product: Pick<Product, 'stock'>): boolean {
  return typeof product.stock !== 'number' || product.stock > 0
}

function byNameThenSlug(a: Product, b: Product, locale: string): number {
  const name = pick(a.name, locale).localeCompare(pick(b.name, locale), locale === 'ar' ? 'ar' : 'en')
  if (name !== 0) return name
  return a.slug.localeCompare(b.slug, 'en')
}

function timestamp(product: Product): number {
  const value = product.createdAt ? Date.parse(product.createdAt) : Number.NaN
  return Number.isFinite(value) ? value : 0
}

/**
 * Default order: in stock, then featured, then newest, then English name, then
 * slug.
 *
 * Two deliberate choices, both because the owner reads the shop in both
 * languages:
 *
 * - The name step compares the English name in every locale. Sorting by the
 *   displayed name made the same category come out in a different order on
 *   /en and /ar (Arabic and Latin collation disagree), which reads as "the
 *   products moved" when the visitor switches language. The arrangement is now
 *   identical in both locales; only the labels differ.
 * - "Newest" uses the row's `created_at`. The schema has no `sort_order` on
 *   `products`, so there is no manual pin position to honour — that step is
 *   absent rather than faked. Bundled mock rows have no timestamp and therefore
 *   sort after real rows, then by name.
 *
 * `slug` is unique, so the comparison is total: the same data always produces
 * the same order, and pagination cannot drop or repeat a row.
 */
export function compareDefault(a: Product, b: Product): number {
  const stock = Number(isInStock(b)) - Number(isInStock(a))
  if (stock !== 0) return stock
  const featured = Number(!!b.isFeatured) - Number(!!a.isFeatured)
  if (featured !== 0) return featured
  const newest = timestamp(b) - timestamp(a)
  if (newest !== 0) return newest
  const name = a.name.en.localeCompare(b.name.en, 'en')
  if (name !== 0) return name
  return a.slug.localeCompare(b.slug, 'en')
}

/** Sorts a copy; the user-facing sort options keep their own primary key. */
export function sortProducts(products: readonly Product[], sort: ProductSort, locale: string): Product[] {
  const rows = [...products]
  switch (sort) {
    case 'price-asc':
      return rows.sort((a, b) => a.price - b.price || byNameThenSlug(a, b, locale))
    case 'price-desc':
      return rows.sort((a, b) => b.price - a.price || byNameThenSlug(a, b, locale))
    case 'name-desc':
      return rows.sort((a, b) => -byNameThenSlug(a, b, locale))
    case 'name-asc':
      return rows.sort((a, b) => byNameThenSlug(a, b, locale))
    case 'new':
      return rows.sort(
        (a, b) => Number(!!b.isNew) - Number(!!a.isNew) || byNameThenSlug(a, b, locale),
      )
    case 'featured':
    default:
      return rows.sort((a, b) => compareDefault(a, b))
  }
}

/** Featured picks and related rows use the same rules as the default listing. */
export function sortForShowcase(products: readonly Product[]): Product[] {
  return [...products].sort((a, b) => compareDefault(a, b))
}
