import { Mail, MessageCircle, Phone } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { Logo } from '@/components/brand/Logo'
import { NewsletterForm } from '@/components/layout/NewsletterForm'
import { Container } from '@/components/ui/Container'
import { PaymentMarks } from '@/components/ui/PaymentMarks'
import { Link } from '@/i18n/navigation'
import { pick } from '@/lib/catalog'
import { getCategories } from '@/lib/data'
import { LEGAL_PAGES, LEGAL_ROUTES, type LegalMessageKey } from '@/lib/legal/meta'
import { site, whatsappLink } from '@/lib/site'

const quickLinks = [
  { key: 'about', href: '/about' },
  { key: 'categories', href: '/categories' },
  { key: 'offers', href: '/offers' },
  { key: 'blog', href: '/blog' },
  { key: 'downloads', href: '/downloads' },
  { key: 'support', href: '/support' },
] as const

export async function Footer() {
  const locale = await getLocale()
  const t = await getTranslations('footer')
  const tn = await getTranslations('nav')
  const tl = await getTranslations('legal')
  const ta = await getTranslations('actions')
  const categories = await getCategories()
  const year = new Date().getFullYear()

  const legalLabels: Record<LegalMessageKey, string> = {
    privacy: tl('nav.privacy'),
    terms: tl('nav.terms'),
    shipping: tl('nav.shipping'),
    refund: tl('nav.refund'),
    warranty: tl('nav.warranty'),
  }

  return (
    <footer className="tech-backdrop relative mt-24 overflow-hidden text-on-inverse-soft">
      {/* Decorative camera silhouette: pure SVG, so it costs no request and stays
          sharp at any width. Replace the whole footer background with
          `public/footer/footer-bg.jpg` art whenever the owner has it. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <svg
          viewBox="0 0 1200 260"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-x-0 bottom-0 h-full w-full opacity-[0.07]"
        >
          <g fill="none" stroke="#c2b9ff" strokeWidth="2">
            <circle cx="980" cy="120" r="70" />
            <circle cx="980" cy="120" r="26" />
            <path d="M1000 66c40 6 70 34 78 72M960 66c-40 6-70 34-78 72" />
            <path d="M120 210V70h260v140M120 120h260M250 70v140" />
            <path d="M0 240h1200" strokeDasharray="12 10" />
          </g>
        </svg>
      </div>

      <Container className="relative grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo
            tone="white"
            variant="horizontal"
            className="h-20 lg:h-[88px]"
            sizes="(min-width: 1024px) 265px, 241px"
          />
          <p className="mt-4 max-w-xs text-sm leading-relaxed">{t('tagline')}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <a
              href={site.phoneHref}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-brand-solid transition hover:bg-white/90"
            >
              <Phone className="size-3.5" aria-hidden="true" />
              {ta('call')}
            </a>
            <a
              href={whatsappLink()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-4 py-2 text-xs font-semibold text-on-inverse transition hover:border-accent-cyan/60 hover:bg-white/10"
            >
              <MessageCircle className="size-3.5" aria-hidden="true" />
              {ta('whatsapp')}
            </a>
          </div>
          {site.socials.length > 0 ? (
            <ul className="mt-5 flex flex-wrap gap-2">
              {site.socials.map((social) => (
                <li key={social.href}>
                  <a
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-medium transition hover:text-on-inverse"
                  >
                    {social.label}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-on-inverse">
            {t('quickLinks')}
          </h2>
          <ul className="mt-4 space-y-2.5">
            {quickLinks.map((link) => (
              <li key={link.key}>
                <Link href={link.href} className="text-sm transition hover:text-on-inverse">
                  {tn(link.key)}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-on-inverse">
            {t('contact')}
          </h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li>
              <a href={site.phoneHref} className="inline-flex items-center gap-2 transition hover:text-on-inverse">
                <Phone className="size-4" aria-hidden="true" />
                <span dir="ltr">{site.phone}</span>
              </a>
            </li>
            <li>
              <a
                href={whatsappLink()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 transition hover:text-on-inverse"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                <span dir="ltr">{site.whatsapp}</span>
              </a>
            </li>
            <li>
              <a href={site.emailHref} className="inline-flex items-center gap-2 transition hover:text-on-inverse">
                <Mail className="size-4" aria-hidden="true" />
                <span dir="ltr">{site.email}</span>
              </a>
            </li>
            <li className="text-xs leading-relaxed text-on-inverse-muted">
              {pick(site.hours, locale)} · {pick(site.address, locale)}
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-on-inverse">
            {t('newsletterTitle')}
          </h2>
          <p className="mt-3 text-sm leading-relaxed">{t('newsletterBody')}</p>
          <NewsletterForm />
        </div>
      </Container>

      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-6 py-7 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-on-inverse-muted">
              {t('legal')}
            </h2>
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs">
              {LEGAL_ROUTES.map((route) => (
                <li key={route}>
                  <Link href={`/${route}`} className="transition hover:text-on-inverse">
                    {legalLabels[LEGAL_PAGES[route].messageKey]}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-on-inverse-muted">
              {t('payments')}
            </h2>
            <PaymentMarks className="mt-2" />
          </div>

          <div className="text-xs lg:text-end">
            <p className="font-medium text-on-inverse">
              © {year} {pick(site.name, locale)}
            </p>
            <p className="mt-1 text-on-inverse-muted">{t('rights')}</p>
            <p className="mt-1 text-[11px] text-on-inverse-muted">{t('note')}</p>
          </div>
        </Container>
      </div>

      <div className="border-t border-white/10">
        <Container className="flex flex-wrap gap-x-5 gap-y-2 py-5 text-[11px] text-on-inverse-muted">
          {categories.slice(0, 5).map((category) => (
            <Link key={category.slug} href={`/categories/${category.slug}`} className="hover:text-on-inverse">
              {pick(category.name, locale)}
            </Link>
          ))}
        </Container>
      </div>
    </footer>
  )
}
