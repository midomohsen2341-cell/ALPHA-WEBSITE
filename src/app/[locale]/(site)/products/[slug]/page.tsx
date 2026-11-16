import type { Metadata } from 'next'
import { Check, MessageCircle, Star } from 'lucide-react'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ProductCard } from '@/components/catalog/ProductCard'
import { ProductGallery } from '@/components/catalog/ProductGallery'
import { ProductPurchase } from '@/components/catalog/ProductPurchase'
import { ReviewsSection } from '@/components/catalog/ReviewsSection'
import { WishlistButton } from '@/components/wishlist/WishlistButton'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'
import { Link } from '@/i18n/navigation'
import { formatPrice, pick, type LocalizedText, type Product } from '@/lib/catalog'
import { discountedPrice, isSellablePrice } from '@/lib/commerce/types'
import { getLowStockThreshold } from '@/lib/commerce/settings'
import { stockState } from '@/lib/commerce/stock'
import { getBrands, getCategory, getProducts, getProductsByCategory } from '@/lib/data'
import { assetExists, normalizeImageSrc, PRODUCT_PLACEHOLDER } from '@/lib/images'
import { sortForShowcase } from '@/lib/product-order'
import { getApprovedReviews } from '@/lib/reviews/queries'
import { site, whatsappLink } from '@/lib/site'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

type Props = {
  params: Promise<{ locale: string; slug: string }>
}

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://alpha-eg.com').replace(/\/+$/, '')
}

/**
 * Absolute URLs of photos that actually exist on disk (per the image scan).
 * Placeholder artwork and not-yet-supplied files are never advertised in
 * metadata or structured data.
 */
function realImages(images: string[] | undefined): string[] {
  const normalized = (images ?? [])
    .map(normalizeImageSrc)
    .filter((src) => src !== PRODUCT_PLACEHOLDER && assetExists(src))
  return normalized.map((src) => (src.startsWith('http') ? src : `${siteUrl()}${src}`))
}

export async function generateStaticParams() {
  const products = await getProducts()
  return products.map((p: Product) => ({ slug: p.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  const all = await getProducts()
  const product = all.find((x: Product) => x.slug === slug)
  if (!product) return {}
  const images = realImages(product.images)
  return {
    title: pick(product.name, locale),
    description: pick(product.summary, locale),
    alternates: {
      canonical: `/${locale}/products/${product.slug}`,
      languages: { en: `/en/products/${product.slug}`, ar: `/ar/products/${product.slug}`, 'x-default': `/en/products/${product.slug}` },
    },
    openGraph: {
      title: pick(product.name, locale),
      description: pick(product.summary, locale),
      type: 'website',
      locale: locale === 'ar' ? 'ar_EG' : 'en_US',
      // Only real photography is advertised; the neutral placeholder is not a product claim.
      images: images.length ? [images[0]] : ['/opengraph-image.png'],
    },
    // Demo/sample rows must never be indexed as real listings.
    robots: (product as { isSample?: boolean }).isSample ? { index: false, follow: true } : undefined,
  }
}

async function subcategoryName(
  categorySlug: string,
  subcategorySlug: string | undefined,
): Promise<LocalizedText | undefined> {
  if (!subcategorySlug) return undefined
  const cat = await getCategory(categorySlug)
  if (!cat?.subcategories) return undefined
  return cat.subcategories.find((s) => s.slug === subcategorySlug)?.name
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params
  setRequestLocale(locale)

  const t = await getTranslations('products.detail')
  const tn = await getTranslations('nav')

  const products = await getProducts()
  const product = products.find((p: Product) => p.slug === slug)
  if (!product) notFound()

  const category = await getCategory(product.category)
  if (!category) notFound()

  const subName = await subcategoryName(product.category, product.subcategory)
  const brandSlug = product.brand?.trim()
  const brandLabel = brandSlug
    ? ((await getBrands()).find((b) => b.slug === brandSlug)?.name ?? brandSlug)
    : undefined

  // Same deterministic order as the category listing, so the row does not
  // reshuffle between two visits.
  const related = sortForShowcase(
    (await getProductsByCategory(product.category)).filter((p: Product) => p.slug !== slug),
  ).slice(0, 4)

  const [reviews, lowStockThreshold] = await Promise.all([
    getApprovedReviews(product.slug),
    getLowStockThreshold(),
  ])

  const productUrl = `${siteUrl()}/${locale}/products/${product.slug}`
  const inquiry =
    locale === 'ar'
      ? `مرحبًا، عايز أسأل عن: ${pick(product.name, locale)}\n${productUrl}`
      : `Hello, I would like to ask about: ${pick(product.name, locale)}\n${productUrl}`

  const sellable = isSellablePrice(product.price)
  const discountPct = product.discount && product.discount > 0 ? product.discount : 0
  const effective = sellable ? discountedPrice(product.price, discountPct) : 0
  const stock = stockState(product.stock, lowStockThreshold)
  const images = realImages(product.images)

  const crumbs = [
    { label: tn('home'), href: '/' },
    { label: t('allProducts'), href: '/products' },
    { label: pick(category.name, locale), href: `/products?category=${category.slug}` },
    ...(subName ? [{ label: pick(subName, locale) }] : []),
    { label: pick(product.name, locale) },
  ]

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { name: tn('home'), url: `${siteUrl()}/${locale}` },
      { name: t('allProducts'), url: `${siteUrl()}/${locale}/products` },
      { name: pick(category.name, locale), url: `${siteUrl()}/${locale}/products?category=${category.slug}` },
      ...(subName ? [{ name: pick(subName, locale) }] : []),
      { name: pick(product.name, locale), url: productUrl },
    ].map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      ...('url' in item && item.url ? { item: item.url } : {}),
    })),
  }

  // Structured data is limited to fields that actually exist in the catalogue,
  // and the rating is only published when real approved reviews back it.
  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: pick(product.name, locale),
    description: pick(product.summary, locale),
    sku: product.sku || product.slug,
    category: pick(category.name, locale),
    ...(brandLabel ? { brand: { '@type': 'Brand', name: brandLabel } } : {}),
    ...(images.length ? { image: images } : {}),
    ...(reviews.count > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: String(reviews.average),
            reviewCount: String(reviews.count),
            bestRating: '5',
            worstRating: '1',
          },
        }
      : {}),
    ...(sellable
      ? {
          offers: {
            '@type': 'Offer',
            price: String(effective),
            priceCurrency: 'EGP',
            url: productUrl,
            seller: { '@type': 'Organization', name: site.name[locale === 'ar' ? 'ar' : 'en'], url: siteUrl() },
            ...(stock.status !== 'unknown'
              ? {
                  availability: stock.available
                    ? 'https://schema.org/InStock'
                    : 'https://schema.org/OutOfStock',
                }
              : {}),
          },
        }
      : {}),
  }

  const stockBadge =
    stock.status === 'out'
      ? { text: t('outOfStock'), className: 'bg-red-500/10 text-red-600 dark:text-red-400' }
      : stock.status === 'low'
        ? { text: t('lowStock', { count: product.stock ?? 0 }), className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' }
        : stock.status === 'in'
          ? { text: t('stockCount', { count: product.stock ?? 0 }), className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' }
          : null

  return (
    <>
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, '\\u003c') }}
      />

      <Breadcrumb items={crumbs} />

      <Container className="py-10 sm:py-14">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          <ProductGallery images={product.images ?? []} name={pick(product.name, locale)} />

          <div className="flex flex-col">
            <div className="w-fit rounded-full bg-brand/10 px-3 py-1 text-xs font-medium text-brand">
              {pick(category.name, locale)}
              {subName ? ` / ${pick(subName, locale)}` : ''}
            </div>

            <div className="mt-4 flex items-start justify-between gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                {pick(product.name, locale)}
              </h1>
              <WishlistButton
                withLabel
                size="sm"
                className="shrink-0"
                item={{
                  slug: product.slug,
                  name: product.name,
                  price: product.price,
                  discount: discountPct || undefined,
                  image: product.images?.[0],
                  sku: product.sku,
                  stock: product.stock,
                }}
              />
            </div>

            <p className="mt-3 text-sm leading-relaxed text-ink-soft">{pick(product.summary, locale)}</p>

            <dl className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              {brandSlug && brandLabel ? (
                <div className="flex items-center gap-2">
                  <dt className="font-medium uppercase tracking-wide text-ink-muted">{t('brand')}</dt>
                  <dd>
                    {/* Brand names stay in Latin script in both locales. */}
                    <Link
                      href={`/products?brand=${encodeURIComponent(brandSlug)}`}
                      className="rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand transition hover:bg-brand-fill hover:text-white"
                    >
                      {brandLabel}
                    </Link>
                  </dd>
                </div>
              ) : null}
              {product.sku ? (
                <div className="flex items-center gap-2">
                  <dt className="font-medium uppercase tracking-wide text-ink-muted">{t('sku')}</dt>
                  <dd dir="ltr" className="font-semibold text-ink">
                    {product.sku}
                  </dd>
                </div>
              ) : null}
              {stockBadge ? (
                <div className="flex items-center gap-2">
                  <dt className="sr-only">{t('availability')}</dt>
                  <dd className={`rounded-full px-3 py-1 font-semibold ${stockBadge.className}`}>{stockBadge.text}</dd>
                </div>
              ) : null}
            </dl>

            {product.specs.length > 0 ? (
              <div className="mt-6 rounded-card border border-line bg-muted/40 p-5">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">{t('specs')}</h2>
                <ul className="mt-3 space-y-2">
                  {product.specs.map((spec: LocalizedText) => (
                    <li key={spec.en} className="flex items-start gap-3 text-sm text-ink">
                      <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                      <span>{pick(spec, locale)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">{t('priceLabel')}</p>
                {sellable ? (
                  <>
                    <div className="mt-1 flex items-baseline gap-3">
                      <span className="text-2xl font-bold text-brand">{formatPrice(effective, locale)}</span>
                      {discountPct > 0 ? (
                        <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-semibold text-red-500">
                          -{discountPct}%
                        </span>
                      ) : null}
                    </div>
                    {discountPct > 0 ? (
                      <p className="mt-1 text-xs text-ink-soft line-through">{formatPrice(product.price, locale)}</p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-1 text-lg font-semibold text-ink">{t('inquire')}</p>
                )}
              </div>
              <a
                href={whatsappLink(inquiry)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-line px-5 py-3 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {t('askProduct')}
              </a>
            </div>

            {sellable ? (
              <div className="mt-6">
                <ProductPurchase
                  item={{
                    slug: product.slug,
                    name: product.name,
                    price: product.price,
                    discount: product.discount,
                    image: product.images?.[0],
                    sku: product.sku,
                    stock: product.stock,
                  }}
                  maxQuantity={stock.maxQuantity}
                  soldOut={!stock.available}
                />
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap gap-2">
              {product.isNew ? (
                <span className="flex items-center gap-1.5 rounded-full bg-brand/10 px-3 py-1 text-xs font-medium text-brand">
                  <Star className="size-3 fill-current" aria-hidden="true" />
                  {t('new')}
                </span>
              ) : null}
              {product.isFeatured ? (
                <span className="rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                  {t('featured')}
                </span>
              ) : null}
            </div>

            <p className="mt-6 text-xs text-ink-muted">{t('priceNoteDetail')}</p>
          </div>
        </div>

        <ReviewsSection slug={product.slug} summary={reviews} />

        {related.length > 0 ? (
          <div className="mt-16">
            <h2 className="text-lg font-semibold text-ink">{t('relatedProducts')}</h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {related.map((p: Product, i: number) => (
                <Reveal key={p.slug} delay={i * 0.03} className="h-full">
                  <ProductCard product={p} />
                </Reveal>
              ))}
            </div>
          </div>
        ) : null}
      </Container>
    </>
  )
}
