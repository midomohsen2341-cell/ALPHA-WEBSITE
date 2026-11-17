import type { Metadata } from 'next'
import {
  BadgeCheck,
  Boxes,
  Compass,
  Headphones,
  ShieldCheck,
  Tag,
  Target,
  Truck,
  type LucideIcon,
} from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { pageSocial } from '@/lib/seo'
import { StatCounter } from '@/components/about/StatCounter'
import { BrandLogo } from '@/components/brand/BrandLogo'
import { Container } from '@/components/ui/Container'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { getAboutStats } from '@/lib/about/queries'
import { getBrands } from '@/lib/data'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

type Props = { params: Promise<{ locale: string }> }

const valueIcons: LucideIcon[] = [Boxes, BadgeCheck, Headphones, Truck, Tag, ShieldCheck]

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'about' })
  return {
    title: t('eyebrow'),
    description: t('pageDescription'),
    alternates: {
      canonical: `/${locale}/about`,
      languages: { en: '/en/about', ar: '/ar/about', 'x-default': '/en/about' },
    },
    // The card carries the same title as the document (the hero headline lives
    // in the page body and is not a page title).
    ...pageSocial({ locale, path: '/about', title: t('eyebrow'), description: t('pageDescription') }),
  }
}

export default async function AboutPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const t = await getTranslations('about')
  const tn = await getTranslations('nav')
  // Seed numbers in src/data/stats.json are illustrative, not measured: the
  // section renders only when the owner saves real figures under settings.about_stats.
  const [stats, brands] = await Promise.all([getAboutStats(), getBrands()])
  const story = t.raw('story') as string[]
  const values = t.raw('values') as { title: string; description: string }[]

  return (
    <>
      <PageHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        description={t('description')}
        breadcrumb={[{ label: tn('home'), href: '/' }, { label: t('eyebrow') }]}
      />

      <Container className="py-14 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{t('storyTitle')}</h2>
            <div className="mt-6 rounded-card bg-brand-fill p-6 text-white shadow-soft">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-on-inverse-soft">
                {t('missionTitle')}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-white/85">{t('mission')}</p>
            </div>
          </div>

          <div className="space-y-5 text-sm leading-8 text-ink-soft">
            {story.map((paragraph) => (
              <p key={paragraph.slice(0, 32)}>{paragraph}</p>
            ))}
          </div>
        </div>
      </Container>

      <Container className="pb-14 sm:pb-20">
        <div className="grid gap-4 sm:grid-cols-2">
          <Reveal className="h-full">
            <div className="flex h-full gap-4 rounded-card border border-line bg-surface p-6 shadow-card">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-tint text-brand">
                <Target className="size-5" strokeWidth={1.6} aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-ink">{t('missionTitle')}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{t('mission')}</p>
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.05} className="h-full">
            <div className="flex h-full gap-4 rounded-card border border-line bg-surface p-6 shadow-card">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-tint text-brand">
                <Compass className="size-5" strokeWidth={1.6} aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-ink">{t('visionTitle')}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{t('vision')}</p>
              </div>
            </div>
          </Reveal>
        </div>
      </Container>

      <section className="bg-muted/60 py-14 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow={t('valuesEyebrow')}
            title={t('valuesTitle')}
            align="center"
          />

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {values.map((value, index) => {
              const Icon = valueIcons[index] ?? ShieldCheck
              return (
                <Reveal key={value.title} delay={index * 0.04} className="h-full">
                  <div className="flex h-full flex-col rounded-card border border-line bg-surface p-6 shadow-card">
                    <span className="grid size-11 place-items-center rounded-2xl bg-brand-tint text-brand">
                      <Icon className="size-5" strokeWidth={1.6} aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-sm font-semibold text-ink">{value.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{value.description}</p>
                  </div>
                </Reveal>
              )
            })}
          </div>
        </Container>
      </section>

      {stats.length > 0 ? (
        <section className="bg-brand-fill py-14">
          <Container>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-on-inverse-soft">
                  {t('statsEyebrow')}
                </p>
                <h2 className="mt-2 text-2xl font-bold text-white">{t('statsTitle')}</h2>
              </div>
            </div>

            <div className="mt-10 grid grid-cols-2 gap-8 lg:grid-cols-4">
              {stats.map((stat) => (
                <StatCounter key={stat.key} stat={stat} />
              ))}
            </div>
          </Container>
        </section>
      ) : null}

      <Container className="py-14 sm:py-20">
        <h2 className="text-2xl font-bold tracking-tight text-ink">{t('brandsTitle')}</h2>
        <p className="mt-2 text-sm text-ink-soft">{t('brandsNote')}</p>
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {brands.map((brand) => (
            <li key={brand.name} className="h-14 overflow-hidden rounded-tile border border-line">
              <BrandLogo name={brand.name} logoPath={brand.logoPath} />
            </li>
          ))}
        </ul>
      </Container>

      <CtaBanner
        eyebrow={t('eyebrow')}
        title={t('ctaTitle')}
        body={t('ctaBody')}
        href="/contact"
      />
    </>
  )
}
