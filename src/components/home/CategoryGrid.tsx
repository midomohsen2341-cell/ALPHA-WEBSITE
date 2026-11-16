import { ArrowRight } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { CategoryCard } from '@/components/catalog/CategoryCard'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { Link } from '@/i18n/navigation'
import { getCategories } from '@/lib/data'
import { categoryImage } from '@/lib/home-media'

export async function CategoryGrid() {
  const locale = await getLocale()
  const t = await getTranslations('categories')
  const ta = await getTranslations('actions')
  const categories = await getCategories()

  return (
    <section className="py-16 sm:py-20">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <SectionHeading eyebrow={t('eyebrow')} title={t('title')} description={t('description')} />
          <Link
            href="/categories"
            className="inline-flex items-center gap-2 text-sm font-semibold text-brand transition hover:text-brand-dark"
          >
            {ta('viewAll')}
            <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category, index) => (
            <Reveal key={category.slug} delay={index * 0.03} className="h-full">
              <CategoryCard category={category} locale={locale} imagePath={categoryImage(category.slug)} />
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  )
}
