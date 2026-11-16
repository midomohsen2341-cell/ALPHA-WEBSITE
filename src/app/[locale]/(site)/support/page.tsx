import type { Metadata } from 'next'
import { ChevronDown, Mail, MessageCircle, Phone } from 'lucide-react'
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server'
import { SupportForm } from '@/components/support/SupportForm'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { pick } from '@/lib/catalog'
import { getCategories } from '@/lib/data'
import { site, whatsappLink } from '@/lib/site'
import { getSupportFaqs } from '@/lib/support/queries'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'support' })
  return {
    title: t('eyebrow'),
    description: t('pageDescription'),
    alternates: {
      canonical: `/${locale}/support`,
      languages: { en: '/en/support', ar: '/ar/support', 'x-default': '/en/support' },
    },
    openGraph: {
      type: 'website',
      title: t('title'),
      description: t('pageDescription'),
      url: `/${locale}/support`,
      locale: locale === 'ar' ? 'ar_EG' : 'en_US',
      images: ['/opengraph-image.png'],
    },
  }
}

export default async function SupportPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const [t, tn, ta, localeValue, categories, faqs] = await Promise.all([
    getTranslations('support'),
    getTranslations('nav'),
    getTranslations('actions'),
    getLocale(),
    getCategories(),
    getSupportFaqs(),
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
        <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <SupportForm categories={categories} />

          <div className="space-y-8">
            <div>
              <h2 className="text-base font-semibold text-ink">{t('channelsTitle')}</h2>
              <div className="mt-4 space-y-2">
                <a
                  href={whatsappLink()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-card transition hover:border-brand/25"
                >
                  <span className="grid size-10 place-items-center rounded-full bg-brand-tint text-brand">
                    <MessageCircle className="size-4" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-[11px] text-ink-soft">{ta('whatsapp')}</span>
                    <span dir="ltr" className="block text-sm font-semibold text-ink">
                      {site.whatsapp}
                    </span>
                  </span>
                </a>

                <a
                  href={site.phoneHref}
                  className="flex items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-card transition hover:border-brand/25"
                >
                  <span className="grid size-10 place-items-center rounded-full bg-brand-tint text-brand">
                    <Phone className="size-4" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-[11px] text-ink-soft">{ta('call')}</span>
                    <span dir="ltr" className="block text-sm font-semibold text-ink">
                      {site.phone}
                    </span>
                  </span>
                </a>

                <a
                  href={site.emailHref}
                  className="flex items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-card transition hover:border-brand/25"
                >
                  <span className="grid size-10 place-items-center rounded-full bg-brand-tint text-brand">
                    <Mail className="size-4" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-[11px] text-ink-soft">{pick(site.hours, localeValue)}</span>
                    <span dir="ltr" className="block text-sm font-semibold text-ink">
                      {site.email}
                    </span>
                  </span>
                </a>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">
                {t('faqEyebrow')}
              </p>
              <h2 className="mt-2 text-lg font-semibold text-ink">{t('faqTitle')}</h2>

              <ul className="mt-4 space-y-2">
                {faqs.map((faq) => (
                  <li key={faq.question.en}>
                    <details className="group rounded-card border border-line bg-surface px-4 py-3">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-ink">
                        {pick(faq.question, locale)}
                        <ChevronDown
                          className="size-4 shrink-0 text-ink-soft transition group-open:rotate-180"
                          aria-hidden="true"
                        />
                      </summary>
                      <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                        {pick(faq.answer, locale)}
                      </p>
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </Container>
    </>
  )
}
