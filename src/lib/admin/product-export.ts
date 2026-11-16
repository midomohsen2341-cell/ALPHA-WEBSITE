/**
 * Shape of the staff catalogue export, shared by the route and its tests.
 *
 * `products` has **two** foreign keys to `categories` (`category_id` and
 * `subcategory_id`), so a bare `categories(name)` embed is ambiguous and
 * PostgREST answers with 300 / `PGRST201`. The relationship has to be named;
 * the constraint names below are the real ones reported by PostgREST:
 * `products_category_id_fkey` and `products_subcategory_id_fkey`.
 */

export const PRODUCT_EXPORT_MAX_ROWS = 5000

export const PRODUCT_EXPORT_SELECT = [
  'slug',
  'sku',
  'name',
  'price',
  'discount_percent',
  'stock',
  'status',
  'is_featured',
  'is_new',
  'category:categories!products_category_id_fkey(name)',
  'brand:brands(name)',
].join(',')

/** Column names match the import format for `sku`/`slug`, `price` and `stock`. */
export const PRODUCT_EXPORT_HEADER = [
  'slug',
  'sku',
  'name_en',
  'name_ar',
  'price',
  'discount_percent',
  'stock',
  'status',
  'category',
  'brand',
  'is_featured',
  'is_new',
] as const

/** Strips the characters that break a PostgREST `or`/`ilike` argument. */
export function sanitizeTerm(raw: string | null | undefined): string {
  return (raw ?? '').replace(/[%,()]/g, ' ').trim()
}

function localized(value: unknown, key: 'en' | 'ar'): string {
  if (value && typeof value === 'object' && key in (value as Record<string, unknown>)) {
    return String((value as Record<string, unknown>)[key] ?? '')
  }
  return ''
}

/** Maps one exported product row to the CSV columns, in header order. */
export function exportRow(product: Record<string, unknown>): unknown[] {
  return [
    product.slug,
    product.sku ?? '',
    localized(product.name, 'en'),
    localized(product.name, 'ar'),
    product.price,
    product.discount_percent,
    product.stock,
    product.status,
    localized((product.category as Record<string, unknown> | null)?.name, 'en'),
    localized((product.brand as Record<string, unknown> | null)?.name, 'en'),
    product.is_featured ? 'true' : 'false',
    product.is_new ? 'true' : 'false',
  ]
}
