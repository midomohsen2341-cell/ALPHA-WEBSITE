import type { Metadata } from 'next'
import { Check, MessageCircle, Star } from 'lucide-react'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ProductImage } from '@/components/catalog/ProductImage'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'
import { AddToCartButton } from '@/components/cart/AddToCartButton'
import { formatPrice, pick } from '@/lib/catalog'
import { getCategory, getProducts, getProductsByCategory } from '@/lib/data'
import { ProductCard } from '@/components/catalog/ProductCard'
import { whatsappLink } from '@/lib/site'
import type { LocalizedText } from '@/lib/catalog'

type Props = {
  params: Promise<{ locale: string; slug: string }>
}

export async function generateStaticParams() {
  const products = await getProducts()
  return products.map((p: import('@/lib/catalog').Product) => ({ slug: p.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  const all = await getProducts()
  const product = all.find((x: import('@/lib/catalog').Product) => x.slug === slug)
  if (!product) return {}
  return {
    title: pick(product.name, locale),
    description: pick(product.summary, locale),
    openGraph: {
      title: pick(product.name, locale),
      description: pick(product.summary, locale),
      type: 'website',
      locale: locale === 'ar' ? 'ar_EG' : 'en_US',
      images: product.images && product.images.length ? [product.images[0]] : ['/logo.png'],
    },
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
  const product = products.find((p: import('@/lib/catalog').Product) => p.slug === slug)
  if (!product) notFound()

  const category = await getCategory(product.category)
  if (!category) notFound()

  const subName = await subcategoryName(product.category, product.subcategory)

  const related = (await getProductsByCategory(product.category))
    .filter((p: import('@/lib/catalog').Product) => p.slug !== slug)
    .slice(0, 4)

  const inquiry =
    locale === 'ar'
      ? `مرحبًا، عايز أسأل عن: ${pick(product.name, locale)}`
      : `Hello, I would like to ask about: ${pick(product.name, locale)}`

  return (
    <>
      <Breadcrumb
        items={[
          { label: tn('home'), href: '/' },
          { label: t('allProducts') ?? 'Products', href: '/products' },
          ...(category ? [{ label: pick(category.name, locale), href: `/products?category=${category.slug}` }] : []),
          ...(subName ? [{ label: pick(subName, locale) }] : []),
          { label: pick(product.name, locale) },
        ]}
      />

      <Container className="py-10 sm:py-14">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          {/* Images */}
          <div className="space-y-4">
            {product.images && product.images.length > 0 ? (
              <>
                <div className="relative aspect-square rounded-card border border-line overflow-hidden bg-muted">
                  <ProductImage product={product} index={1} className="h-full w-full object-cover" />
                  {product.images!.length > 1 && (
                    <span className="absolute bottom-3 right-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-ink shadow-sm">
                      {t('all')} {product.images.length}
                    </span>
                  )}
                </div>
                {product.images.length > 1 && (
                  <div className="grid grid-cols-4 gap-3">
                    {product.images!.slice(1).map((_, i) => (
                      <div key={i} className="aspect-square rounded-card border border-line overflow-hidden bg-muted">
                        <ProductImage product={product} index={i + 2} className="h-full w-full object-cover" />
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="aspect-square rounded-card border border-dashed border-line bg-muted/60 flex items-center justify-center">
                <p className="text-sm text-ink-soft">{t('noImages')}</p>
              </div>
            )}
          </div>

          {/* Details */}
          <div className="flex flex-col">
            <div className="rounded-full bg-brand/10 px-3 py-1 text-xs font-medium text-brand">
              {pick(category.name, locale)}
              {subName ? ` / ${pick(subName, locale)}` : ''}
            </div>

            <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {pick(product.name, locale)}
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              {pick(product.summary, locale)}
            </p>

            {product.brand && (
              <div className="mt-4 flex items-center gap-2">
                <span className="text-xs font-medium uppercase tracking-wide text-ink-soft/70">Brand:</span>
                <span className="rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand capitalize">
                  {product.brand}
                </span>
              </div>
            )}

            <div className="mt-6 rounded-card border border-line bg-muted/40 p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">
                {t('specs')}
              </h2>
              <ul className="mt-3 space-y-2">
                {product.specs.map((spec: import('@/lib/catalog').LocalizedText) => (
                  <li key={spec.en} className="flex items-start gap-3 text-sm text-ink">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                    <span>{pick(spec, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>              <div className="mt-6 flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-soft/70">
                    {t('priceLabel')}
                  </p>
                  <div className="mt-1 flex items-baseline gap-3">
                    <span className="text-2xl font-bold text-brand">
                      {formatPrice(product.price, locale)}
                    </span>
                    {product.discount ? (
                      <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-semibold text-red-500">
                        -{product.discount}%
                      </span>
                    ) : null}
                  </div>
                  {product.discount ? (
                    <p className="mt-1 text-xs text-ink-soft line-through">
                      {formatPrice(product.price, locale)}
                    </p>
                  ) : null}
                </div>
                <div className="shrink-0 flex flex-col gap-2 sm:flex-row">
                  <AddToCartButton
                    item={{ slug: product.slug, name: product.name, price: product.price, discount: product.discount, image: product.images?.[0], sku: product.sku, stock: product.stock }}
                  />
                  <a
                    href={whatsappLink(inquiry)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-line px-5 py-3 text-sm font-semibold text-ink transition hover:border-brand/30"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    {t('inquire')}
                  </a>
                </div>
              </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {product.isNew && (
                <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-medium text-brand flex items-center gap-1.5">
                  <Star className="size-3 fill-current" aria-hidden="true" />
                  {t('new')}
                </span>
              )}
              {product.isFeatured && (
                <span className="rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-600">
                  {t('featured')}
                </span>
              )}
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href={whatsappLink(inquiry)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-full border border-brand/30 bg-brand/5 px-4 py-2.5 text-sm font-medium text-brand transition hover:bg-brand hover:text-white"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {t('inquire')}
              </a>
            </div>

            <p className="mt-6 text-xs text-ink-soft/60">{t('priceNoteDetail')}</p>
          </div>
        </div>

        {related.length > 0 && (
          <div className="mt-16">
            <h2 className="text-lg font-semibold text-ink">{t('relatedProducts')}</h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((p: import('@/lib/catalog').Product, i: number) => (
                <Reveal key={p.slug} delay={i * 0.03} className="h-full">
                  <ProductCard product={p} />
                </Reveal>
              ))}
            </div>
          </div>
        )}
      </Container>
    </>
  )
}

