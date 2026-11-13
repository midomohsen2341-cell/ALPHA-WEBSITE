import { MessageCircle, Phone } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { Link } from '@/i18n/navigation'
import { site, whatsappLink } from '@/lib/site'

type Props = {
  eyebrow?: string
  title: string
  body?: string
  href?: string
  hrefLabel?: string
}

/** Closing call to action reused across the public pages. */
export async function CtaBanner({ eyebrow, title, body, href = '/contact', hrefLabel }: Props) {
  const t = await getTranslations('actions')

  return (
    <section className="pb-4">
      <Container>
        <div className="relative overflow-hidden rounded-card bg-brand px-6 py-10 text-white shadow-soft sm:px-10 sm:py-12">
          <div aria-hidden="true" className="absolute -top-24 -end-24 size-72 rounded-full border border-white/15" />
          <div aria-hidden="true" className="absolute -bottom-28 -start-16 size-64 rounded-full bg-white/5" />

          <div className="relative grid gap-8 md:grid-cols-[1.15fr_0.85fr] md:items-center">
            <div>
              {eyebrow ? (
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/70">{eyebrow}</p>
              ) : null}
              <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
              {body ? <p className="mt-3 max-w-lg text-sm leading-relaxed text-white/75">{body}</p> : null}

              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href={href}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-brand transition hover:bg-brand-tint"
                >
                  {hrefLabel ?? t('talk')}
                </Link>
                <a
                  href={whatsappLink()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-white/30 px-6 py-3.5 text-sm font-semibold text-white transition hover:border-white/60"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  {t('whatsapp')}
                </a>
              </div>
            </div>

            <a
              href={site.phoneHref}
              className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-4 transition hover:bg-white/15"
            >
              <span className="grid size-10 place-items-center rounded-full bg-white/15">
                <Phone className="size-4" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-[11px] text-white/60">{t('call')}</span>
                <span dir="ltr" className="block text-sm font-semibold">
                  {site.phone}
                </span>
              </span>
            </a>
          </div>
        </div>
      </Container>
    </section>
  )
}
