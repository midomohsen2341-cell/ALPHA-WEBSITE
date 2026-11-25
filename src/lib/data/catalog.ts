import { categories as mockCategories } from '@/data/categories'
import { draftProductSlugs, heldBackProductSlugs, products as mockProducts } from '@/data/products'
import brandsJson from '@/data/brands.json'
import type { Category, LocalizedText, Product } from '@/lib/catalog'
import {
  assetFileExists,
  normalizeImageSrc,
  PRODUCT_PLACEHOLDER,
  productImageFiles,
  resolveLocalAsset,
} from '@/lib/images'
import { sortForShowcase } from '@/lib/product-order'
import { isSupabaseConfigured } from '@/lib/supabase/config'

/**
 * Catalogue data layer.
 * Reads from Supabase when configured (NEXT_PUBLIC_SUPABASE_URL + ANON key),
 * otherwise falls back to mock data in `src/data/*` so the storefront works without credentials.
 * Keep function signatures stable: UI imports from `@/lib/data`.
 */

export type SearchItem = {
  slug: string
  name: LocalizedText
  categorySlug: string
  categoryName: LocalizedText
}

export type BrandItem = { slug: string; name: LocalizedText; logoPath?: string | null }

const featuredSlugs = [
  'wifi-dome-camera-4mp',
  'gigabit-switch-24-port',
  'video-intercom-7-inch',
  'ups-1500va',
]

function asBrandItems(): BrandItem[] {
  return (brandsJson as Array<{ slug: string; name: string; logoPath?: string | null }>).map((b) => ({
    slug: b.slug,
    name: { en: b.name, ar: b.name },
    logoPath: b.logoPath ?? null,
  }))
}

/**
 * Public catalogue reads use the cookie-less anon client.
 *
 * The cookie-bound server client was why every route built as `ƒ`: awaiting
 * `cookies()` inside the shared data layer opts the whole tree into dynamic
 * rendering. Catalogue data is public under RLS (`status = 'published'`), so the
 * session cookie is not needed and pages can be prerendered / served from ISR.
 */
async function getSupabase() {
  if (!isSupabaseConfigured()) return null
  try {
    const { publicSupabase } = await import('@/lib/supabase/public')
    return publicSupabase()
  } catch {
    return null
  }
}

type DbCategory = {
  slug: string
  parent_id: string | null
  name: LocalizedText
  tagline?: LocalizedText | null
  summary?: LocalizedText | null
  highlights?: LocalizedText[] | null
  accent?: [string, string] | null
  sort_order?: number | null
}

type DbProduct = {
  slug: string
  sku?: string | null
  stock?: number | null
  name: LocalizedText
  summary?: LocalizedText | null
  description?: LocalizedText | null
  specs?: LocalizedText[] | null
  price: number | string
  discount_percent?: number | string | null
  rating_avg?: number | string | null
  is_new?: boolean | null
  is_featured?: boolean | null
  created_at?: string | null
  images?: string[] | null
  seo?: Product['seo'] | null
  category?: { slug: string } | { slug: string }[] | null
  subcategory?: { slug: string } | { slug: string }[] | null
  brand?: { slug: string } | { slug: string }[] | null
}

function relSlug(rel: DbProduct['category']): string | undefined {
  if (!rel) return undefined
  if (Array.isArray(rel)) return rel[0]?.slug
  return rel.slug
}

function mapDbProduct(p: DbProduct): Product | null {
  const category = relSlug(p.category)
  if (!category) return null

  // Correct stale extensions (a row saying `1.jpg` while the file is `1.webp`),
  // drop local paths with no file, and drop the placeholder so it can never be
  // mistaken for a photo.
  const storedImages = (Array.isArray(p.images) ? p.images : [])
    .map(resolveLocalAsset)
    .filter((src) => normalizeImageSrc(src) !== PRODUCT_PLACEHOLDER && assetFileExists(src))
  // Rows that still hold only the placeholder while the owner's photos already
  // exist on disk: use the scanned files instead of showing "no photo".
  const images = storedImages.length > 0 ? storedImages : productImageFiles(p.slug)

  return {
    slug: p.slug,
    category: category as Product['category'],
    subcategory: relSlug(p.subcategory),
    brand: relSlug(p.brand),
    sku: p.sku || undefined,
    stock: typeof p.stock === 'number' ? p.stock : undefined,
    name: p.name,
    summary: p.summary || p.description || { en: '', ar: '' },
    description: p.description || undefined,
    specs: Array.isArray(p.specs) ? p.specs : [],
    price: Number(p.price),
    discount: p.discount_percent ? Number(p.discount_percent) : undefined,
    rating: p.rating_avg ? Number(p.rating_avg) : undefined,
    isNew: !!p.is_new,
    isFeatured: !!p.is_featured,
    createdAt: p.created_at || undefined,
    images,
    seo: p.seo || undefined,
  }
}

function mapDbCategories(rows: DbCategory[]): Category[] {
  const mains = rows.filter((r) => !r.parent_id).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  // subcategories are rows with parent_id; group by parent slug not directly available here without join,
  // so we keep mock category structure for subcategory metadata when using DB categories, merging names.
  // Simpler: fall back to mock categories structure but prefer DB main rows; or just return mock categories
  // enriched? For Phase 2 foundation with mock fallback primary path, return mock categories when DB
  // doesn't give us the full shape. We'll try a best-effort map.
  if (!mains.length) return mockCategories
  const bySlug = new Map<string, Category>(mockCategories.map((c) => [c.slug, c]))
  return mains.map((m) => {
    // `m.slug` is a database value, not a compile-time constant: keep the row and
    // its own slug exactly as stored (links and filters must follow the row) even
    // when it is not one of the ten bundled slugs. Only the metadata that needs a
    // known slug is taken from the bundled entry, and the icon falls back in the
    // UI. Never drop a row here: a new category would disappear from the site.
    const mock = bySlug.get(m.slug)
    return {
      slug: m.slug,
      name: m.name,
      tagline: m.tagline || mock?.tagline || { en: '', ar: '' },
      summary: m.summary || mock?.summary || { en: '', ar: '' },
      highlights: (m.highlights as LocalizedText[] | null) || mock?.highlights || [],
      accent: (m.accent as [string, string] | null) || mock?.accent || ['#1A00A8', '#12007A'],
      subcategories: mock?.subcategories,
    }
  })
}

/**
 * One switch for the withheld "(Sample)" rows (`heldBackProductSlugs`).
 *
 * Hidden by default everywhere. `SHOW_SAMPLE_PRODUCTS=1` (or "true") brings them
 * back on a development or staging machine only: production ignores the flag, so
 * a mis-set host variable can never leak placeholder rows to customers.
 */
export function sampleProductsAllowed(): boolean {
  if (process.env.NODE_ENV === 'production') return false
  const flag = process.env.SHOW_SAMPLE_PRODUCTS?.trim().toLowerCase()
  return flag === '1' || flag === 'true'
}

/**
 * Visibility guard applied to every product that can reach a customer.
 *
 * Two independent tests, because the live catalogue comes from Supabase where
 * neither is trustworthy on its own:
 *
 * 1. Drafts: rows parked as drafts in `src/data/products.ts` must stay hidden
 *    even though the database row is published.
 * 2. Held back: the placeholder "(Sample)" rows listed in
 *    `heldBackProductSlugs` are published in the database but deliberately not
 *    for sale yet — a code-only switch, so no row is touched.
 * 3. Photos: a product needs at least one real photo. Database rows routinely
 *    still hold `/products/placeholder/placeholder.svg`, and a row is often
 *    published before its files arrive, so a stored placeholder or an empty
 *    array is not proof of a photo. The disk truth comes from the image scan
 *    (`productImageFiles`), which also covers the case where the photos exist but
 *    the row was never updated.
 */
export function hasProductPhotos(
  product: Pick<Product, 'slug' | 'images'>,
  filesForSlug: (slug: string) => string[] = productImageFiles,
): boolean {
  const images = Array.isArray(product.images) ? product.images : []
  const stored = images.some((src) => {
    if (!src || normalizeImageSrc(src) === PRODUCT_PLACEHOLDER) return false
    return assetFileExists(src)
  })
  if (stored) return true
  return filesForSlug(product.slug).length > 0
}

/** Draft and photo guard for a single product. */
export function isProductVisible(
  product: Pick<Product, 'slug' | 'images'>,
  options: {
    draftSlugs?: ReadonlySet<string>
    heldBackSlugs?: ReadonlySet<string>
    /** Local preview switch; defaults to `sampleProductsAllowed()`. */
    showHeldBack?: boolean
    filesForSlug?: (slug: string) => string[]
  } = {},
): boolean {
  const heldBack = options.heldBackSlugs ?? heldBackProductSlugs
  const showHeldBack = options.showHeldBack ?? sampleProductsAllowed()
  if (!showHeldBack && heldBack.has(product.slug)) return false
  const drafts = options.draftSlugs ?? draftProductSlugs
  if (drafts.has(product.slug)) return false
  return hasProductPhotos(product, options.filesForSlug ?? productImageFiles)
}

/** Drops every row a customer must not see (drafts and photo-less products). */
function visibleProducts(rows: Product[]): Product[] {
  return rows.filter((product) => isProductVisible(product))
}

const PRODUCT_SELECT =
  'slug,sku,stock,name,summary,description,specs,price,discount_percent,rating_avg,is_new,is_featured,created_at,images,seo,category:categories!products_category_id_fkey(slug),subcategory:categories!products_subcategory_id_fkey(slug),brand:brands(slug)'

async function fetchAllDbProducts(): Promise<Product[] | null> {
  const supabase = await getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_SELECT)
    .eq('status', 'published')
    // Deterministic base order. Sorting still happens in the UI layer, but two
    // requests can never return the same rows in a different starting order.
    .order('slug')
  if (error || !data) return null
  return (data as unknown as DbProduct[]).map(mapDbProduct).filter((p): p is Product => !!p)
}

export async function getCategories(): Promise<Category[]> {
  const supabase = await getSupabase()
  if (!supabase) return mockCategories
  const { data, error } = await supabase
    .from('categories')
    .select('slug,parent_id,name,tagline,summary,highlights,accent,sort_order')
    .is('parent_id', null)
    .eq('is_active', true)
    .order('sort_order')
  if (error || !data?.length) return mockCategories
  // attach subcategories from mock structure for stable UI (seed keeps slugs aligned)
  return mapDbCategories(data as unknown as DbCategory[])
}

export async function getCategory(slug: string): Promise<Category | null> {
  return (await getCategories()).find((category) => category.slug === slug) ?? null
}

export async function getProducts(): Promise<Product[]> {
  const dbRows = await fetchAllDbProducts()
  // Database rows are real catalogue data; only the withheld sample entries are gated.
  // `visibleProducts` applies the held-back + draft + photo guard to whichever source answered.
  return visibleProducts(dbRows ?? mockProducts)
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const supabase = await getSupabase()
  if (supabase) {
    const { data, error } = await supabase
      .from('products')
      .select(PRODUCT_SELECT)
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle()

    // A failed query is an outage, not a deletion: fall back to the bundled
    // catalogue so a transient database error cannot 404 the whole storefront.
    if (error) {
      return visibleProducts(mockProducts).find((p) => p.slug === slug) ?? null
    }

    // The database is the source of truth: an unpublished, missing, draft or
    // photo-less row must 404. It must not be re-served from bundled data.
    if (!data) return null
    const product = mapDbProduct(data as unknown as DbProduct)
    if (!product) return null
    return isProductVisible(product) ? product : null
  }
  return visibleProducts(mockProducts).find((p) => p.slug === slug) ?? null
}

export async function getProductsByCategory(category: string): Promise<Product[]> {
  return (await getProducts()).filter((product) => product.category === category)
}

export async function getFeaturedProducts(): Promise<Product[]> {
  const all = await getProducts()
  const featured = all.filter((p) => p.isFeatured)
  if (featured.length) return sortForShowcase(featured)
  return sortForShowcase(featuredSlugs.flatMap((slug) => all.filter((product) => product.slug === slug)))
}

export async function getRelatedProducts(product: Product, limit = 4): Promise<Product[]> {
  const all = await getProducts()
  const related = all.filter(
    (p) => p.slug !== product.slug && (p.category === product.category || p.subcategory === product.subcategory),
  )
  return sortForShowcase(related).slice(0, limit)
}

export async function countProductsInCategory(category: string): Promise<number> {
  return (await getProducts()).filter((product) => product.category === category).length
}

export async function countProductsInSubcategory(category: string, subcategory: string): Promise<number> {
  return (await getProducts()).filter((p) => p.category === category && p.subcategory === subcategory).length
}

export async function getBrandItems(): Promise<BrandItem[]> {
  const supabase = await getSupabase()
  if (!supabase) return asBrandItems()
  const { data, error } = await supabase
    .from('brands')
    .select('slug,name,logo_url,sort_order')
    .eq('is_active', true)
    .order('sort_order')
  if (error || !data?.length) return asBrandItems()
  return (data as Array<{ slug: string; name: LocalizedText; logo_url?: string | null }>).map((b) => ({
    slug: b.slug,
    name: b.name,
    logoPath: b.logo_url || undefined,
  }))
}

/** Flat list used by the header search overlay. */
export async function getSearchIndex(): Promise<SearchItem[]> {
  const [all, cats] = await Promise.all([getProducts(), getCategories()])
  return all.flatMap((product) => {
    const category = cats.find((item) => item.slug === product.category)
    if (!category) return []
    return [
      {
        slug: product.slug,
        name: product.name,
        categorySlug: category.slug,
        categoryName: category.name,
      },
    ]
  })
}

export async function getRelatedCategories(slug: string, limit = 3): Promise<Category[]> {
  return (await getCategories()).filter((category) => category.slug !== slug).slice(0, limit)
}
