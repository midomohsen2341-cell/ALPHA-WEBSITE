import { ArrowRight } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { CategoryIcon } from '@/components/brand/CategoryIcon'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { Link } from '@/i18n/navigation'
import { pick } from '@/lib/catalog'
import { getCategories } from '@/lib/data'

export async function AboutTeaser() {
  const locale = await getLocale()
  const t = await getTranslations('about')
  const ta = await getTranslations('actions')
  const categories = await getCategories()

  return (
    <section className="py-16 sm:py-20">
      <Container>
        <div className="grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr]">
          <Reveal>
            <div className="relative overflow-hidden rounded-card border border-line bg-brand-tint/70 p-5 sm:p-6">
              <div aria-hidden="true" className="brand-grid absolute inset-0" />
              <div className="relative grid grid-cols-3 gap-3">
                {categories.slice(0, 6).map((category) => (
                  <div key={category.slug} className="rounded-2xl bg-surface p-3 text-center shadow-card">
                    <span
                      className="mx-auto grid size-9 place-items-center rounded-xl"
                      style={{ backgroundColor: `${category.accent[0]}14`, color: category.accent[0] }}
                    >
                      <CategoryIcon slug={category.slug} className="size-5" />
                    </span>
                    <p className="mt-2 text-[10px] font-medium leading-tight text-ink-soft">
                      {pick(category.name, locale)}
                    </p>
                  </div>
                ))}
              </div>
              <p className="relative mt-4 rounded-2xl bg-surface/85 px-4 py-3 text-[11px] font-medium text-ink-soft">
                Alpha Solutions · Cairo, Egypt
              </p>
            </div>
          </Reveal>

          <div>
            <SectionHeading eyebrow={t('eyebrow')} title={t('title')} description={t('teaser')} />
            <Link
              href="/about"
              className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brand transition hover:text-brand-dark"
            >
              {ta('learnMore')}
              <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </Container>
    </section>
  )
}
