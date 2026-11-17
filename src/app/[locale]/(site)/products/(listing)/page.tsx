import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ProductCard } from '@/components/catalog/ProductCard'
import { ProductsToolbar } from '@/components/catalog/ProductsToolbar'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { Link } from '@/i18n/navigation'
import { pick } from '@/lib/catalog'
import { cx } from '@/lib/cx'
import { categories } from '@/data/categories'
import { countProductsInSubcategory, getBrandItems, getCategories, getProducts } from '@/lib/data'
import { parseProductSort, sortProducts } from '@/lib/product-order'
import { absoluteUrl, alternatesFor, pageSocial } from '@/lib/seo'

/**
 * Products URL params (stable, URL-synced):
 *   category    - main category slug
 *   subcategory - subcategory slug (shown/filtered only when it has products; cleared if invalid/empty)
 *   brand       - brand slug
 *   priceMin    - minimum price (EGP, integer)
 *   priceMax    - maximum price (EGP, integer)
 *   rating      - minimum average rating (1-5)
 *   sort        - featured | new | price-asc | price-desc | name-asc | name-desc (default: featured)
 *   pageSize    - 12 | 24 | 48 (default: 12)
 *   page        - 1-based page number
 */

type Props = {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

function int(v: string | undefined): number | undefined {
  if (!v) return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

const ALLOWED_SIZES = new Set([12, 24, 48])

function buildHref(base: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const params = new URLSearchParams()
  const merged = { ...base, ...patch }
  for (const [k, v] of Object.entries(merged)) {
    if (v) params.set(k, v)
  }
  const qs = params.toString()
  return qs ? `/products?${qs}` : '/products'
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params
  const sp = await searchParams
  const t = await getTranslations({ locale, namespace: 'products' })
  // A category listing is a real page, not a variant: it is what the sitemap
  // points at (the `/categories/<slug>` routes only redirect here), so its
  // canonical keeps the category and does not fold back to /products.
  const rawCategory = one(sp.category)
  const category = rawCategory && categories.some((entry) => entry.slug === rawCategory) ? rawCategory : undefined
  const path = category ? `/products?category=${category}` : '/products'
  const entry = category ? categories.find((row) => row.slug === category) : undefined
  const title = entry ? `${pick(entry.name, locale)} | ${t('pageTitle')}` : t('pageTitle')
  // Each category listing describes its own category, so no two pages in the
  // sitemap share a description.
  const description = entry ? pick(entry.summary, locale) : t('pageDescription')
  return {
    title,
    description,
    alternates: alternatesFor(locale, path),
    ...pageSocial({ locale, path, title, description }),
  }
}

export default async function ProductsPage({ params, searchParams }: Props) {
  const { locale } = await params
  const spRaw = await searchParams
  setRequestLocale(locale)

  const t = await getTranslations('products')
  const tn = await getTranslations('nav')

  const [categories, allProducts, brandItems] = await Promise.all([
    getCategories(),
    getProducts(),
    getBrandItems(),
  ])

  const sp = {
    category: one(spRaw.category),
    subcategory: one(spRaw.subcategory),
    brand: one(spRaw.brand),
    priceMin: one(spRaw.priceMin),
    priceMax: one(spRaw.priceMax),
    rating: one(spRaw.rating),
    sort: one(spRaw.sort),
    pageSize: one(spRaw.pageSize),
    page: one(spRaw.page),
    // `q` backs the WebSite SearchAction in the layout's JSON-LD, so the URL a
    // search engine is told about actually filters.
    q: one(spRaw.q)?.trim().slice(0, 80),
  }

  const activeCategory = sp.category ? categories.find((c) => c.slug === sp.category) : undefined
  // Hide empty subcategories automatically (Phase 1.8): only show subcats that have products.
  const visibleSubcategories = activeCategory?.subcategories
    ? (
        await Promise.all(
          activeCategory.subcategories.map(async (s) => ({
            sub: s,
            count: await countProductsInSubcategory(activeCategory.slug, s.slug),
          })),
        )
      ).filter((x) => x.count > 0)
    : []
  const activeSubcategory =
    sp.subcategory && visibleSubcategories.some((x) => x.sub.slug === sp.subcategory) ? sp.subcategory : undefined

  const baseParams: Record<string, string | undefined> = {
    category: sp.category,
    subcategory: activeSubcategory,
    brand: sp.brand,
    priceMin: sp.priceMin,
    priceMax: sp.priceMax,
    rating: sp.rating,
    sort: sp.sort,
    pageSize: sp.pageSize,
  }

  // --- filtering ---
  let filtered = allProducts
  if (sp.q) {
    const needle = sp.q.toLocaleLowerCase()
    filtered = filtered.filter((p) =>
      [p.name.en, p.name.ar, p.summary.en, p.summary.ar, p.sku ?? '', p.brand ?? ''].some((value) =>
        value.toLocaleLowerCase().includes(needle),
      ),
    )
  }
  if (sp.category) filtered = filtered.filter((p) => p.category === sp.category)
  if (activeSubcategory) filtered = filtered.filter((p) => p.subcategory === activeSubcategory)
  if (sp.brand) filtered = filtered.filter((p) => p.brand === sp.brand)
  const minP = int(sp.priceMin)
  const maxP = int(sp.priceMax)
  if (minP !== undefined) filtered = filtered.filter((p) => p.price >= minP)
  if (maxP !== undefined) filtered = filtered.filter((p) => p.price <= maxP)
  const minRating = int(sp.rating)
  if (minRating !== undefined && minRating > 0) {
    filtered = filtered.filter((p) => (p.rating ?? 0) >= minRating)
  }

  // --- sorting ---
  // One shared helper for the whole site (see src/lib/product-order.ts): in
  // stock, then featured, then new, then name, then slug for the default order;
  // the dropdown options keep their own primary key plus that stable tiebreak.
  const sort = parseProductSort(sp.sort)
  filtered = sortProducts(filtered, sort, locale)

  // --- pagination ---
  const pageSizeRaw = int(sp.pageSize) ?? 12
  const pageSize = ALLOWED_SIZES.has(pageSizeRaw as 12 | 24 | 48) ? pageSizeRaw : 12
  const pageNum = Math.max(1, int(sp.page) || 1)
  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(pageNum, totalPages)
  const items = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)
  const from = total === 0 ? 0 : (safePage - 1) * pageSize + 1
  const to = Math.min(safePage * pageSize, total)

  const hasFilters = !!(sp.q || sp.category || sp.brand || sp.priceMin || sp.priceMax || sp.rating || activeSubcategory)

  // BreadcrumbList for the index itself: the visible PageHeader breadcrumb and
  // the structured data must describe the same trail, with absolute URLs from
  // the one origin helper in src/lib/seo.ts.
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { name: tn('home'), url: absoluteUrl(`/${locale}`) },
      { name: t('pageTitle'), url: absoluteUrl(`/${locale}/products`) },
    ].map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: item.url })),
  }

  return (
    <>
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, '\\u003c') }}
      />
      <PageHeader
        eyebrow={t('eyebrow')}
        title={t('pageTitle')}
        description={t('pageDescription')}
        breadcrumb={[{ label: tn('home'), href: '/' }, { label: t('pageTitle') }]}
      />

      <Container className="py-10 sm:py-14">
        <ProductsToolbar sort={sort} pageSize={pageSize} total={total} from={from} to={to} />

        {/* Main category filters */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Link
            href="/products"
            className={cx(
              'rounded-full border px-3.5 py-1.5 text-xs font-medium transition',
              !sp.category ? 'border-brand bg-brand-fill text-white' : 'border-line text-ink-soft hover:border-brand hover:bg-brand-tint hover:text-brand',
            )}
          >
            {t('allProducts')}
          </Link>
          {categories.map((cat) => {
            const active = sp.category === cat.slug
            return (
              <Link
                key={cat.slug}
                href={buildHref(baseParams, { category: active ? undefined : cat.slug, subcategory: undefined, page: undefined })}
                className={cx(
                  'rounded-full border px-3.5 py-1.5 text-xs font-medium transition',
                  active ? 'border-brand bg-brand-fill text-white' : 'border-line text-ink-soft hover:border-brand hover:bg-brand-tint hover:text-brand',
                )}
              >
                {pick(cat.name, locale)}
              </Link>
            )
          })}
        </div>

        {/* Subcategory filters (only non-empty; only when a category is selected) */}
        {visibleSubcategories.length > 0 ? (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{t('allSubcategories')}:</span>
            {visibleSubcategories.map(({ sub, count }) => {
              const active = activeSubcategory === sub.slug
              return (
                <Link
                  key={sub.slug}
                  href={buildHref(baseParams, { subcategory: active ? undefined : sub.slug, page: undefined })}
                  className={cx(
                    'rounded-full border px-3 py-1 text-[11px] font-medium transition',
                    active ? 'border-brand/80 bg-brand-tint text-brand' : 'border-line/80 text-ink-soft hover:border-brand/50 hover:text-brand',
                  )}
                >
                  {pick(sub.name, locale)} <span className="opacity-60">({count})</span>
                </Link>
              )
            })}
          </div>
        ) : null}

        {/* Brand / rating / price filters */}
        <div className="mb-8 flex flex-wrap items-end gap-3 rounded-card border border-line/70 bg-surface p-4">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{t('allBrands')}</span>
            <div className="flex flex-wrap gap-1.5">
              {brandItems.map((b) => {
                const active = sp.brand === b.slug
                return (
                  <Link
                    key={b.slug}
                    href={buildHref(baseParams, { brand: active ? undefined : b.slug, page: undefined })}
                    className={cx(
                      'rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                      active ? 'border-brand bg-brand-tint text-brand' : 'border-line text-ink-soft hover:border-brand/50',
                    )}
                  >
                    {pick(b.name, locale)}
                  </Link>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{t('rating')}</span>
            <div className="flex flex-wrap gap-1.5">
              {[4, 3, 2, 1].map((r) => {
                const active = String(minRating) === String(r)
                return (
                  <Link
                    key={r}
                    href={buildHref(baseParams, { rating: active ? undefined : String(r), page: undefined })}
                    className={cx(
                      'rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                      active ? 'border-brand bg-brand-tint text-brand' : 'border-line text-ink-soft hover:border-brand/50',
                    )}
                  >
                    {t('ratingAndUp', { count: r })}
                  </Link>
                )
              })}
            </div>
          </div>

          <form action={`/${locale}/products`} method="get" className="flex flex-wrap items-end gap-2">
            {Object.entries(baseParams).map(([k, v]) =>
              !['priceMin', 'priceMax', 'page'].includes(k) && v ? <input key={k} type="hidden" name={k} value={v} /> : null,
            )}
            <input type="hidden" name="page" value="1" />
            <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              EGP min
              <input
                name="priceMin"
                type="number"
                min={0}
                defaultValue={sp.priceMin}
                className="w-24 rounded-lg border border-line bg-surface px-2 py-1.5 text-sm font-normal normal-case text-ink"
                placeholder="0"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              EGP max
              <input
                name="priceMax"
                type="number"
                min={0}
                defaultValue={sp.priceMax}
                className="w-24 rounded-lg border border-line bg-surface px-2 py-1.5 text-sm font-normal normal-case text-ink"
                placeholder="—"
              />
            </label>
            <button type="submit" className="rounded-lg border border-brand/30 bg-brand/5 px-3 py-1.5 text-xs font-medium text-brand hover:bg-brand-fill hover:text-white">
              OK
            </button>
          </form>

          {hasFilters ? (
            <Link
              href="/products"
              className="ms-auto rounded-full border border-line px-3 py-1.5 text-xs font-medium text-ink-soft hover:border-brand hover:text-brand"
            >
              {t('clearFilters')}
            </Link>
          ) : null}
        </div>

        {/* Grid */}
        {items.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((product, index) => (
              <Reveal key={product.slug} delay={index * 0.03} className="h-full">
                <ProductCard product={product} priority={index === 0} />
              </Reveal>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 py-16 text-center">
            <p className="text-sm text-ink-soft">{t('noProducts')}</p>
            <Link
              href="/products"
              className="rounded-full border border-brand/30 bg-brand/5 px-5 py-2.5 text-sm font-medium text-brand transition hover:bg-brand-fill hover:text-white"
            >
              {t('clearFilters')}
            </Link>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 ? (
          <nav className="mt-12 flex flex-wrap items-center justify-center gap-1" aria-label="Pagination">
            <Link
              href={buildHref(baseParams, { page: String(Math.max(1, safePage - 1)) })}
              className={cx(
                'flex h-9 items-center justify-center rounded-full border border-line px-3 text-sm font-medium text-ink-soft transition hover:bg-brand-tint hover:text-brand',
                safePage <= 1 ? 'pointer-events-none border-line text-ink-muted' : '',
              )}
            >
              {t('prev')}
            </Link>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((n) => n === 1 || n === totalPages || Math.abs(n - safePage) <= 1)
              .reduce<number[]>((acc, n) => {
                const prev = acc[acc.length - 1]
                if (prev && prev !== -1 && n - prev > 1) acc.push(-1)
                acc.push(n)
                return acc
              }, [])
              .map((n, idx) =>
                n === -1 ? (
                  <span key={`gap-${idx}`} className="flex h-9 w-9 items-center justify-center text-ink-soft">
                    …
                  </span>
                ) : (
                  <Link
                    key={n}
                    href={buildHref(baseParams, { page: String(n) })}
                    className={cx(
                      'flex h-9 w-9 items-center justify-center rounded-full border text-sm font-medium transition',
                      safePage === n
                        ? 'border-brand bg-brand-fill text-white'
                        : 'border-transparent text-ink-soft hover:border-brand hover:bg-brand-tint hover:text-brand',
                    )}
                  >
                    {n}
                  </Link>
                ),
              )}
            <Link
              href={buildHref(baseParams, { page: String(Math.min(totalPages, safePage + 1)) })}
              className={cx(
                'flex h-9 items-center justify-center rounded-full border border-line px-3 text-sm font-medium text-ink-soft transition hover:bg-brand-tint hover:text-brand',
                safePage >= totalPages ? 'pointer-events-none border-line text-ink-muted' : '',
              )}
            >
              {t('next')}
            </Link>
          </nav>
        ) : null}
      </Container>
    </>
  )
}

export function generateStaticParams() {
  return []
}
