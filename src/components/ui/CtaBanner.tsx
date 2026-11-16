import { MessageCircle, Phone } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { Link } from '@/i18n/navigation'
import { formatPhone, telHref } from '@/lib/contact/phone'
import { getContactSettings } from '@/lib/contact/settings'
import { whatsappHref } from '@/lib/whatsapp'

type Props = {
  eyebrow?: string
  title: string
  body?: string
  href?: string
  hrefLabel?: string
}

/**
 * Closing call to action reused across the public pages.
 *
 * Both contact routes come from `public.settings` (`contact.phone`,
 * `contact.whatsapp`) through `getContactSettings`, which falls back to the
 * documented defaults, so the numbers are never written into the component.
 * `tel:` is built by `telHref`, which converts the stored local form to
 * international digits; a value that cannot be trusted hides the phone tile
 * rather than shipping a dead link.
 */
export async function CtaBanner({ eyebrow, title, body, href = '/contact', hrefLabel }: Props) {
  const [t, contact] = await Promise.all([getTranslations('actions'), getContactSettings()])
  const phoneLink = telHref(contact.phone)
  const chatLink = whatsappHref(contact.whatsapp)
  const phoneLabel = formatPhone(contact.phone)

  return (
    <section className="pb-4">
      <Container>
        <div className="relative overflow-hidden rounded-card bg-brand-fill px-6 py-10 text-white shadow-soft sm:px-10 sm:py-12">
          <div aria-hidden="true" className="absolute -top-24 -end-24 size-72 rounded-full border border-white/15" />
          <div aria-hidden="true" className="absolute -bottom-28 -start-16 size-64 rounded-full bg-white/5" />

          <div className="relative grid gap-8 md:grid-cols-[1.15fr_0.85fr] md:items-center">
            <div>
              {eyebrow ? (
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-on-inverse-soft">{eyebrow}</p>
              ) : null}
              <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
              {body ? <p className="mt-3 max-w-lg text-sm leading-relaxed text-on-inverse-soft">{body}</p> : null}

              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href={href}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-brand-solid transition hover:bg-brand-tint"
                >
                  {hrefLabel ?? t('talk')}
                </Link>
                {chatLink ? (
                  <a
                    href={chatLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-full border border-white/30 px-6 py-3.5 text-sm font-semibold text-white transition hover:border-white/60"
                  >
                    <MessageCircle className="size-4" aria-hidden="true" />
                    {t('whatsapp')}
                  </a>
                ) : null}
              </div>
            </div>

            {phoneLink ? (
              <a
                href={phoneLink}
                dir="ltr"
                className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-4 transition hover:bg-white/15"
              >
                <span className="grid size-10 place-items-center rounded-full bg-white/15">
                  <Phone className="size-4" aria-hidden="true" />
                </span>
                <span>
                  {/* bg-white/10 over the brand fill (#5D4EDA in dark) leaves 4.4:1
                      for muted text, so this label stays opaque white (5.5:1). */}
                  <span className="block text-[11px] text-on-inverse">{t('call')}</span>
                  <span className="block text-sm font-semibold">{phoneLabel}</span>
                </span>
              </a>
            ) : null}
          </div>
        </div>
      </Container>
    </section>
  )
}
