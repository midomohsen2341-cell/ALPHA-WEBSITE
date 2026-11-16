import { getTranslations } from 'next-intl/server'
import { bodyClassName, renderMarkdown } from '@/components/blog/PostBody'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { Link } from '@/i18n/navigation'
import { formatBlogDate } from '@/lib/blog/utils'
import { site } from '@/lib/site'
import { formatFigure, legalFigureItems, resolveLegalFigures } from '@/lib/legal/figures'
import { getLegalContent } from '@/lib/legal/page'
import {
  LEGAL_FIGURES,
  LEGAL_PAGES,
  LEGAL_ROUTES,
  type LegalMessageKey,
  type LegalRoute,
} from '@/lib/legal/meta'
import { getLegalSettingsRaw } from '@/lib/legal/queries'
import { buildToc } from '@/lib/legal/toc'

/**
 * Shared renderer for the five legal pages.
 *
 * This text must be reviewed by a lawyer before go-live.
 */
export async function LegalPageView({ route, locale }: { route: LegalRoute; locale: string }) {
  const [t, tn, content, settings] = await Promise.all([
    getTranslations({ locale, namespace: 'legal' }),
    getTranslations({ locale, namespace: 'nav' }),
    getLegalContent(route, locale),
    getLegalSettingsRaw(),
  ])

  const { messageKey } = LEGAL_PAGES[route]
  const navLabels: Record<LegalMessageKey, string> = {
    privacy: t('nav.privacy'),
    terms: t('nav.terms'),
    shipping: t('nav.shipping'),
    refund: t('nav.refund'),
    warranty: t('nav.warranty'),
  }

  const html = renderMarkdown(content.markdown)
  const toc = buildToc(html)
  const figures = legalFigureItems(resolveLegalFigures(settings)).filter((item) =>
    LEGAL_FIGURES[route].includes(item.key),
  )
  const updated = content.updatedAt ? formatBlogDate(content.updatedAt, locale) : ''
  const related = LEGAL_ROUTES.filter((item) => item !== route)

  return (
    <>
      <PageHeader
        eyebrow={t('eyebrow')}
        title={content.title}
        description={content.description}
        breadcrumb={[{ label: tn('home'), href: '/' }, { label: navLabels[messageKey] }]}
      />

      <Container className="py-10 sm:py-14">
        <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[240px_minmax(0,1fr)]">
          {toc.items.length >= 3 ? (
            <nav
              aria-labelledby="legal-toc-title"
              className="legal-print-hide lg:sticky lg:top-24 lg:self-start"
            >
              <h2
                id="legal-toc-title"
                className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft"
              >
                {t('toc')}
              </h2>
              <ol className="mt-3 space-y-2 border-s border-line ps-4">
                {toc.items.map((item) => (
                  <li key={item.id} className={item.level === 3 ? 'ps-3' : undefined}>
                    <a
                      href={`#${item.id}`}
                      className="block rounded text-xs leading-5 text-ink-soft transition hover:text-brand"
                    >
                      {item.text}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}

          <article className="legal-page min-w-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-soft">
              {updated ? (
                <time dateTime={content.updatedAt ?? undefined}>
                  {t('lastUpdated', { date: updated })}
                </time>
              ) : null}
              <span className="rounded-full bg-brand-tint px-2.5 py-0.5 text-[11px] font-semibold text-brand">
                {navLabels[messageKey]}
              </span>
            </div>

            {figures.length > 0 ? (
              <section
                aria-labelledby="legal-figures-title"
                className="mt-6 rounded-card border border-line bg-muted/60 p-5 print:border-ink/20 print:bg-transparent"
              >
                <h2 id="legal-figures-title" className="text-xs font-semibold text-ink">
                  {t('figuresTitle')}
                </h2>
                <ul className="mt-3 space-y-1.5 text-sm text-ink-soft">
                  {figures.map((item) => (
                    <li key={item.key} className="flex items-start gap-2">
                      <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-brand" />
                      <span>
                        {item.key === 'freeShipping'
                          ? t('figures.freeShipping', { amount: formatFigure(item.value) })
                          : item.key === 'returnWindow'
                            ? t('figures.returnWindow', { days: formatFigure(item.value) })
                            : t('figures.warranty', { months: formatFigure(item.value) })}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className={bodyClassName} dangerouslySetInnerHTML={{ __html: toc.html }} />

            <section className="mt-12 rounded-card border border-line bg-surface p-5 print:border-ink/20">
              <h2 className="text-sm font-semibold text-ink">{t('contactTitle')}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                {t('contactBody', { email: site.email, phone: site.phone })}
              </p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <a href={site.emailHref} dir="ltr" className="font-semibold text-brand hover:text-brand-dark">
                  {site.email}
                </a>
                <a href={site.phoneHref} dir="ltr" className="font-semibold text-brand hover:text-brand-dark">
                  {site.phone}
                </a>
              </div>
            </section>

            <nav aria-labelledby="legal-related-title" className="mt-10 border-t border-line pt-6">
              <h2 id="legal-related-title" className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-soft">
                {t('related')}
              </h2>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
                {related.map((item) => (
                  <li key={item}>
                    <Link href={`/${item}`} className="text-ink-soft underline underline-offset-4 transition hover:text-brand">
                      {navLabels[LEGAL_PAGES[item].messageKey]}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </article>
        </div>
      </Container>
    </>
  )
}
