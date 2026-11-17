import type { Metadata } from 'next'
import { BadgePercent, TicketPercent } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ProductCard } from '@/components/catalog/ProductCard'
import { CouponCard } from '@/components/offers/CouponCard'
import { Container } from '@/components/ui/Container'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { Link } from '@/i18n/navigation'
import { getFeaturedProducts, getProducts } from '@/lib/data'
import { discountedProducts } from '@/lib/offers/logic'
import { getPublicCoupons } from '@/lib/offers/queries'
import { alternatesFor, pageSocial } from '@/lib/seo'

type Props = { params: Promise<{ locale: string }> }

/** Coupons and prices change in the admin, not in the build: refresh hourly. */
export const revalidate = 60

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'offers' })
  const title = t('eyebrow')
  const description = t('pageDescription')
  return {
    title,
    description,
    alternates: alternatesFor(locale, '/offers'),
    ...pageSocial({ locale, path: '/offers', title, description }),
  }
}

export default async function OffersPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const [t, tn, ta, products, featured, coupons] = await Promise.all([
    getTranslations('offers'),
    getTranslations('nav'),
    getTranslations('actions'),
    getProducts(),
    getFeaturedProducts(),
    getPublicCoupons(),
  ])

  const discounted = discountedProducts(products)

  return (
    <>
      <PageHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        description={t('description')}
        breadcrumb={[{ label: tn('home'), href: '/' }, { label: t('eyebrow') }]}
      />

      <Container className="py-12 sm:py-16">
        <div className="flex items-start gap-3 rounded-card border border-brand/15 bg-brand-tint/60 p-4 text-sm text-ink-soft">
          <BadgePercent className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
          <p>{t('note')}</p>
        </div>

        {/* Marked-down products */}
        <section aria-labelledby="offers-discounted" className="mt-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="offers-discounted" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
                {t('discountedTitle')}
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">{t('discountedDescription')}</p>
            </div>
            <span className="rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand">
              {t('discountedCount', { count: discounted.length })}
            </span>
          </div>

          {discounted.length === 0 ? (
            <div className="mt-6 rounded-card border border-line bg-surface p-8 text-center shadow-card">
              <BadgePercent className="mx-auto size-8 text-brand/50" aria-hidden="true" />
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">{t('emptyDiscounted')}</p>
              <Link
                href="/products"
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-brand-fill px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-fill-hover"
              >
                {ta('browse')}
              </Link>
            </div>
          ) : (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {discounted.map((product, index) => (
                <Reveal key={product.slug} delay={index * 0.04} className="h-full">
                  <ProductCard product={product} />
                </Reveal>
              ))}
            </div>
          )}
        </section>

        {/* Public coupon codes */}
        <section aria-labelledby="offers-coupons" className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="offers-coupons" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
                {t('couponsTitle')}
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">{t('couponsDescription')}</p>
            </div>
            {coupons.length > 0 ? (
              <span className="rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand">
                {t('couponsCount', { count: coupons.length })}
              </span>
            ) : null}
          </div>

          {coupons.length === 0 ? (
            <div className="mt-6 rounded-card border border-line bg-surface p-8 text-center shadow-card">
              <TicketPercent className="mx-auto size-8 text-brand/50" aria-hidden="true" />
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">{t('emptyCoupons')}</p>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-ink-soft/80">{t('emptyCouponsHint')}</p>
            </div>
          ) : (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {coupons.map((coupon, index) => (
                <Reveal key={coupon.code} delay={index * 0.04} className="h-full">
                  <CouponCard coupon={coupon} />
                </Reveal>
              ))}
            </div>
          )}
        </section>

        {/* Project bundles (quote-based) */}
        <section aria-labelledby="offers-bundles" className="mt-14">
          <h2 id="offers-bundles" className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {t('bundlesTitle')}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">{t('bundlesDescription')}</p>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((product, index) => (
              <Reveal key={product.slug} delay={index * 0.04} className="h-full">
                <ProductCard product={product} />
              </Reveal>
            ))}
          </div>
        </section>
      </Container>

      <CtaBanner eyebrow={t('eyebrow')} title={t('ctaTitle')} body={t('ctaBody')} />
    </>
  )
}
