import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ImageOff, PackageSearch } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button, buttonStyles } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Container } from '@/components/ui/Container'
import { FormError, Input, Select, Textarea } from '@/components/ui/Field'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { EmptyState, ProductCardSkeleton, Skeleton } from '@/components/ui/Skeleton'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

/**
 * Internal design-review surface at /<locale>/_design.
 *
 * Not a storefront page: it renders both themes side by side and is a 404 in a
 * production build (set DESIGN_PREVIEW=1 to keep it during a production review).
 * It is not in the sitemap and no page links to it.
 */
/** Typed translator for the designPreview namespace. */
type DesignT = Awaited<ReturnType<typeof getTranslations<'designPreview'>>>

const swatches: { name: string; value: string; note: string }[] = [
  { name: 'surface', value: 'var(--surface)', note: 'page' },
  { name: 'surface-2', value: 'var(--surface-2)', note: 'sunken' },
  { name: 'surface-raised', value: 'var(--surface-raised)', note: 'raised' },
  { name: 'line', value: 'var(--line)', note: 'border' },
  { name: 'line-strong', value: 'var(--line-strong)', note: 'input border' },
  { name: 'ink', value: 'var(--ink)', note: 'text' },
  { name: 'ink-soft', value: 'var(--ink-soft)', note: 'body soft' },
  { name: 'ink-muted', value: 'var(--ink-muted)', note: 'muted' },
  { name: 'ink-subtle', value: 'var(--ink-subtle)', note: 'captions' },
  { name: 'brand', value: 'var(--brand)', note: 'accent text' },
  { name: 'brand-fill', value: 'var(--brand-fill)', note: 'accent fill' },
  { name: 'brand-tint', value: 'var(--brand-tint)', note: 'accent wash' },
  { name: 'success', value: 'var(--success)', note: 'status' },
  { name: 'warning', value: 'var(--warning)', note: 'status' },
  { name: 'danger', value: 'var(--danger)', note: 'status' },
]

function Panel({ theme, t }: { theme: 'light' | 'dark'; t: DesignT }) {
  return (
    <div
      {...(theme === 'dark' ? { 'data-theme': 'dark' } : {})}
      className={theme === 'light' ? 'theme-light' : undefined}
      style={{ backgroundColor: 'var(--surface)', color: 'var(--ink)' }}
    >
      <div className="border-b border-line px-4 py-4 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">
          {theme === 'light' ? t('light') : t('dark')}
        </p>
      </div>

      <div className="space-y-10 px-4 py-8 sm:px-6">
        {/* Typography ------------------------------------------------------ */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-subtle">{t('typography')}</h2>
          <div className="mt-4 space-y-3">
            <p className="text-4xl font-bold tracking-tight sm:text-5xl">{t('display')}</p>
            <p className="text-4xl font-bold tracking-tight text-ink">{t('h1')}</p>
            <p className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{t('h2')}</p>
            <p className="text-lg font-semibold text-ink sm:text-xl">{t('h3')}</p>
            <p className="measure text-base leading-relaxed text-ink-soft">{t('body')}</p>
            <p className="measure text-sm leading-relaxed text-ink-soft">{t('small')}</p>
            <p className="text-xs leading-relaxed text-ink-subtle">{t('caption')}</p>
          </div>
        </section>

        {/* Buttons --------------------------------------------------------- */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-subtle">{t('buttons')}</h2>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button>{t('primary')}</Button>
            <Button variant="secondary">{t('secondary')}</Button>
            <Button variant="ghost">{t('ghost')}</Button>
            <Button variant="danger">{t('danger')}</Button>
            <a href="#design-buttons" className={buttonStyles({ variant: 'secondary' })}>
              {t('secondary')}
            </a>
          </div>

          <p className="mt-6 text-xs font-medium uppercase tracking-wide text-ink-subtle">{t('sizes')}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button size="sm">{t('smallSize')}</Button>
            <Button size="md">{t('mediumSize')}</Button>
            <Button size="lg">{t('largeSize')}</Button>
          </div>

          <p className="mt-6 text-xs font-medium uppercase tracking-wide text-ink-subtle">{t('states')}</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="space-y-1.5">
              <Button block>{t('default')}</Button>
              <p className="text-center text-xs text-ink-subtle">{t('default')}</p>
            </div>
            <div className="space-y-1.5">
              <Button block className="bg-brand-fill-hover">
                {t('hover')}
              </Button>
              <p className="text-center text-xs text-ink-subtle">{t('hover')}</p>
            </div>
            <div className="space-y-1.5">
              <Button block className="outline-2 outline-offset-2 outline-[var(--focus-ring)]">
                {t('focus')}
              </Button>
              <p className="text-center text-xs text-ink-subtle">{t('focus')}</p>
            </div>
            <div className="space-y-1.5">
              <Button block disabled>
                {t('disabled')}
              </Button>
              <p className="text-center text-xs text-ink-subtle">{t('disabled')}</p>
            </div>
            <div className="space-y-1.5">
              <Button block loading>
                {t('loading')}
              </Button>
              <p className="text-center text-xs text-ink-subtle">{t('loading')}</p>
            </div>
          </div>
        </section>

        {/* Badges ---------------------------------------------------------- */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-subtle">{t('badges')}</h2>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge>{t('neutral')}</Badge>
            <Badge variant="brand">{t('brand')}</Badge>
            <Badge variant="success">{t('stockIn')}</Badge>
            <Badge variant="warning">{t('stockLow')}</Badge>
            <Badge variant="danger">{t('stockOut')}</Badge>
            <Badge variant="discount">{t('discount')}</Badge>
            <Badge variant="new">{t('isNew')}</Badge>
          </div>
        </section>

        {/* Cards ----------------------------------------------------------- */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-subtle">{t('cards')}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Card>
              <p className="text-sm font-semibold text-ink">{t('cardTitle')}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{t('cardBody')}</p>
            </Card>
            <Card interactive>
              <p className="text-sm font-semibold text-ink">{t('cardTitle')}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{t('cardBody')}</p>
              <div className="mt-3 flex items-center justify-between">
                <span className="text-sm font-bold text-brand tabular" data-price>
                  12,450 EGP
                </span>
                <Badge variant="success">{t('stockIn')}</Badge>
              </div>
            </Card>
          </div>
        </section>

        {/* Fields ---------------------------------------------------------- */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-subtle">{t('forms')}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Input id={`${theme}-email`} label={t('labelEmail')} type="email" placeholder="name@company.com" />
            <Input
              id={`${theme}-email-hint`}
              label={t('labelEmail')}
              type="email"
              hint={t('hintEmail')}
              placeholder="name@company.com"
            />
            <Input
              id={`${theme}-email-error`}
              label={t('labelEmail')}
              type="email"
              error={t('errorEmail')}
              defaultValue="not-an-email"
            />
            <Input id={`${theme}-email-disabled`} label={t('labelEmail')} disabled defaultValue="locked@company.com" />
            <Select id={`${theme}-category`} label={t('labelCategory')} defaultValue="cctv">
              <option value="cctv">CCTV</option>
              <option value="networking">Networking</option>
            </Select>
            <Textarea
              id={`${theme}-notes`}
              label={t('labelNotes')}
              placeholder={t('placeholderNotes')}
              rows={3}
            />
          </div>
        </section>

        {/* Feedback -------------------------------------------------------- */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-subtle">{t('feedback')}</h2>
          <div className="mt-4 space-y-4">
            <FormError>{t('errorEmail')}</FormError>
            <div>
              <p className="mb-2 text-xs text-ink-subtle">{t('skeleton')}</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <ProductCardSkeleton />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-5/6" />
                </div>
              </div>
            </div>
            <EmptyState
              icon={<PackageSearch className="size-5" />}
              title={t('emptyTitle')}
              description={t('emptyBody')}
              action={
                <Button variant="secondary" size="sm">
                  {t('emptyAction')}
                </Button>
              }
            />
            <EmptyState icon={<ImageOff className="size-5" />} title={t('emptyTitle')} />
          </div>
        </section>

        {/* Tokens ---------------------------------------------------------- */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-subtle">{t('tokens')}</h2>
          <p className="measure mt-2 text-sm leading-relaxed text-ink-soft">{t('tokensBody')}</p>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {swatches.map((swatch) => (
              <li key={swatch.name} className="rounded-tile border border-line p-2">
                <div
                  className="mb-2 h-12 rounded-control border border-line"
                  style={{ backgroundColor: swatch.value }}
                  aria-hidden="true"
                />
                <p className="text-xs font-medium text-ink">{swatch.name}</p>
                <p className="text-xs text-ink-subtle">{swatch.note}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}

export const metadata: Metadata = {
  title: 'Design foundations',
  robots: { index: false, follow: false },
}

type Props = { params: Promise<{ locale: string }> }

export default async function DesignPreviewPage({ params }: Props) {
  if (process.env.NODE_ENV === 'production' && process.env.DESIGN_PREVIEW !== '1') notFound()

  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('designPreview')

  return (
    <div id="design-buttons" className="bg-surface-2">
      <Container className="py-10">
        <SectionHeading eyebrow="Design system" title={t('title')} description={t('intro')} />
      </Container>
      <Container className="pb-12">
        <div className="grid gap-6 overflow-hidden rounded-panel border border-line lg:grid-cols-2">
          <Panel theme="light" t={t} />
          <Panel theme="dark" t={t} />
        </div>
      </Container>
    </div>
  )
}
