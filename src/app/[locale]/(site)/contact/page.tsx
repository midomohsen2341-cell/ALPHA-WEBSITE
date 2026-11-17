import type { Metadata } from 'next'
import { Clock, Mail, MapPin, MessageCircle, Phone, type LucideIcon } from 'lucide-react'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { Reveal } from '@/components/ui/Reveal'
import { pick } from '@/lib/catalog'
import { cx } from '@/lib/cx'
import { site, whatsappLink } from '@/lib/site'
import { alternatesFor, pageSocial } from '@/lib/seo'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

type Props = { params: Promise<{ locale: string }> }
type Step = { title: string; description: string }

type Channel = {
  label: string
  value: string
  icon: LucideIcon
  href?: string
  external?: boolean
  ltr?: boolean
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'contact' })
  const title = t('pageTitle')
  const description = t('pageDescription')
  return {
    title,
    description,
    alternates: alternatesFor(locale, '/contact'),
    ...pageSocial({ locale, path: '/contact', title, description }),
  }
}

export default async function ContactPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const t = await getTranslations('contact')
  const ta = await getTranslations('actions')
  const steps = t.raw('steps') as Step[]

  const channels: Channel[] = [
    { label: t('phone'), value: site.phone, icon: Phone, href: site.phoneHref, ltr: true },
    {
      label: t('whatsapp'),
      value: site.whatsapp,
      icon: MessageCircle,
      href: whatsappLink(),
      external: true,
      ltr: true,
    },
    { label: t('email'), value: site.email, icon: Mail, href: site.emailHref, ltr: true },
    { label: t('address'), value: pick(site.address, locale), icon: MapPin },
    { label: t('hours'), value: pick(site.hours, locale), icon: Clock },
  ]

  return (
    <>
      <PageHeader eyebrow={t('eyebrow')} title={t('title')} description={t('description')} />

      <Container className="py-12 sm:py-16">
        <div className="grid gap-8 lg:grid-cols-[1fr_0.9fr]">
          <div className="space-y-3">
            {channels.map(({ label, value, icon: Icon, href, external, ltr }, index) => {
              const body = (
                <>
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-tint text-brand">
                    <Icon className="size-5" strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-ink-soft">{label}</p>
                    <p
                      dir={ltr ? 'ltr' : undefined}
                      className="mt-0.5 text-sm font-semibold text-ink"
                    >
                      {value}
                    </p>
                  </div>
                </>
              )

              const className =
                'flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-card transition'

              return (
                <Reveal key={label} delay={index * 0.04}>
                  {href ? (
                    <a
                      href={href}
                      target={external ? '_blank' : undefined}
                      rel={external ? 'noopener noreferrer' : undefined}
                      className={cx(className, 'hover:-translate-y-0.5 hover:border-brand/25')}
                    >
                      {body}
                    </a>
                  ) : (
                    <div className={className}>{body}</div>
                  )}
                </Reveal>
              )
            })}

            <Reveal delay={0.25}>
              <div className="rounded-card bg-brand-fill p-6 text-white shadow-soft">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-on-inverse-soft">
                  {t('whatsappNote')}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-white/80">{t('description')}</p>
                <a
                  href={whatsappLink()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-surface px-5 py-3 text-xs font-semibold text-brand transition hover:bg-brand-tint"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  {ta('whatsapp')}
                </a>
              </div>
            </Reveal>
          </div>

          <div>
            <h2 className="text-lg font-semibold text-ink">{t('stepsTitle')}</h2>
            <ol className="mt-5 space-y-3">
              {steps.map((step, index) => (
                // The <li> is the list child, and the reveal wrapper lives INSIDE
                // it: an animated <div> directly inside an <ol> is an invalid list
                // child (axe: list/listitem, serious) and hides the step count
                // from a screen reader.
                <li key={step.title}>
                  <Reveal
                    delay={index * 0.05}
                    className="flex gap-4 rounded-card border border-line bg-muted/60 p-5"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-fill text-xs font-bold text-white">
                      {index + 1}
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-ink">{step.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-ink-soft">{step.description}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ol>

            <Reveal delay={0.2}>
              <a
                href={site.phoneHref}
                className="mt-4 flex items-center justify-center gap-2 rounded-full border border-brand/20 bg-surface px-5 py-3.5 text-sm font-semibold text-brand transition hover:bg-brand-tint"
              >
                <Phone className="size-4" aria-hidden="true" />
                <span dir="ltr">{site.phone}</span>
              </a>
            </Reveal>
          </div>
        </div>
      </Container>
    </>
  )
}
