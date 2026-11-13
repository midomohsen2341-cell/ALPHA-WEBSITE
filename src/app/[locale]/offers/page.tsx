import type { Metadata } from 'next'
import { BadgePercent } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ProductCard } from '@/components/catalog/ProductCard'
import { Container } from '@/components/ui/Container'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { getFeaturedProducts } from '@/lib/data'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'offers' })
  return { title: t('eyebrow'), description: t('pageDescription') }
}

export default async function OffersPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const [t, tn, products] = await Promise.all([
    getTranslations('offers'),
    getTranslations('nav'),
    getFeaturedProducts(),
  ])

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

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((product, index) => (
            <Reveal key={product.slug} delay={index * 0.04} className="h-full">
              <ProductCard product={product} />
            </Reveal>
          ))}
        </div>
      </Container>

      <CtaBanner eyebrow={t('eyebrow')} title={t('ctaTitle')} body={t('ctaBody')} />
    </>
  )
}
