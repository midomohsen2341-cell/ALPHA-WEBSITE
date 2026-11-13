import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { pick } from '@/lib/catalog'
import { getPolicies, getPolicy } from '@/lib/data'

type Props = { params: Promise<{ locale: string; slug: string }> }

export async function generateStaticParams() {
  const policies = await getPolicies()
  return policies.map((policy) => ({ slug: policy.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  const policy = await getPolicy(slug)
  if (!policy) return {}

  return {
    title: pick(policy.title, locale),
    description: pick(policy.description, locale),
  }
}

export default async function PolicyPage({ params }: Props) {
  const { locale, slug } = await params
  setRequestLocale(locale)

  const policy = await getPolicy(slug)
  if (!policy) notFound()

  const [t, tn] = await Promise.all([getTranslations('policy'), getTranslations('nav')])

  return (
    <>
      <PageHeader
        eyebrow={t('updated')}
        title={pick(policy.title, locale)}
        description={pick(policy.description, locale)}
        breadcrumb={[{ label: tn('home'), href: '/' }, { label: pick(policy.title, locale) }]}
      />

      <Container className="py-12 sm:py-16">
        <div className="mx-auto max-w-3xl">
          <p className="rounded-card border border-brand/15 bg-brand-tint/60 p-4 text-xs leading-relaxed text-brand">
            {t('notice')}
          </p>

          <div className="mt-10 space-y-9">
            {policy.sections.map((section) => (
              <section key={section.heading.en}>
                <h2 className="text-base font-semibold text-ink">{pick(section.heading, locale)}</h2>
                <p className="mt-2 text-sm leading-7 text-ink-soft">{pick(section.body, locale)}</p>
              </section>
            ))}
          </div>

          <p className="mt-10 text-sm text-ink-soft">{t('contact')}</p>
        </div>
      </Container>
    </>
  )
}
