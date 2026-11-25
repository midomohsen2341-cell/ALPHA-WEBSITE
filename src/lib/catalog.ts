/** A string that exists in both storefront languages. */
export type LocalizedText = { en: string; ar: string }

export type CategorySlug =
  | 'surveillance'
  | 'networks'
  | 'intercoms'
  | 'pos'
  | 'attendance'
  | 'access-control'
  | 'sound'
  | 'communication'
  | 'ups'
  | 'accessories'

/**
 * A main-category slug as the storefront receives it. The bundled rows use one
 * of the ten `CategorySlug` values, but a database row can carry any slug, so
 * the type stays open: the UI keeps the row and falls back where it only has
 * artwork or copy for the known slugs.
 */
export type CategoryKey = CategorySlug | (string & {})

export type Category = {
  slug: CategoryKey
  name: LocalizedText
  tagline: LocalizedText
  summary: LocalizedText
  highlights: LocalizedText[]
  /** Two hex colours used by the card illustration. */
  accent: [string, string]
  /** Optional subcategory filters for the storefront UI. */
  subcategories?: { slug: string; name: LocalizedText }[]
}

export type Product = {
  slug: string
  category: CategorySlug
  subcategory?: string
  brand?: string
  /** SKU/stock are populated from Supabase in Phase 2; optional in mock data. */
  sku?: string
  stock?: number
  name: LocalizedText
  /** Short summary (card/list). */
  summary: LocalizedText
  /** Longer description (detail page); falls back to summary when absent. */
  description?: LocalizedText
  specs: LocalizedText[]
  /** Base price in Egyptian pounds. */
  price: number
  /** Discount percentage (0 means no discount). */
  discount?: number
  /** Average rating 0-5 (0/undefined means unrated). */
  rating?: number
  /** True if listed as a new arrival. */
  isNew?: boolean
  /** True if featured on home/catalog pages. */
  isFeatured?: boolean
  /** True for seed/sample catalogue entries (Phase 1/2 placeholders). */
  isSample?: boolean
  /** ISO timestamp of the database row; absent for bundled mock products. */
  createdAt?: string
  /** `draft` keeps a catalogue entry out of the storefront while it is finished. */
  status?: 'published' | 'draft'
  /** Paths under /public/products/... (mock) or absolute/relative URLs (Supabase). */
  images?: string[]
  /** SEO metadata (Phase 2). */
  seo?: { en?: { title?: string; description?: string }; ar?: { title?: string; description?: string } }
}

/** Picks the right language out of a bilingual string. */
export function pick(text: LocalizedText, locale: string): string {
  return locale === 'ar' ? text.ar : text.en
}

/** Formats a price in EGP without locale-dependent digits. */
export function formatPrice(value: number, locale: string): string {
  const amount = new Intl.NumberFormat('en-US').format(value)
  return locale === 'ar' ? `${amount} ج.م` : `${amount} EGP`
}

/** Looks up a category by its slug from the src/data/categories.ts export. */
import { categories } from '@/data/categories'

export function getCategory(slug: CategorySlug): Category | undefined {
  return categories.find((c: Category) => c.slug === slug)
}

/** Looks up a subcategory by its slug from within a category. */
export function getSubcategory(
  categorySlug: CategorySlug,
  subSlug: string,
): { category: Category; sub: { slug: string; name: LocalizedText } } | undefined {
  const cat = getCategory(categorySlug)
  if (!cat || !cat.subcategories) return undefined
  const sub = cat.subcategories.find((s) => s.slug === subSlug)
  if (!sub) return undefined
  return { category: cat, sub }
}