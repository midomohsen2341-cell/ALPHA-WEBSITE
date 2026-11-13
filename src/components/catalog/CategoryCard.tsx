import { ArrowUpRight } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { CategoryIcon } from '@/components/brand/CategoryIcon'
import { Link } from '@/i18n/navigation'
import { pick, type Category } from '@/lib/catalog'
import { countProductsInCategory } from '@/lib/data'

export async function CategoryCard({ category, locale }: { category: Category; locale: string }) {
  const t = await getTranslations('categories')
  const count = await countProductsInCategory(category.slug)
  const [from, to] = category.accent

  return (
    <Link
      href={`/categories/${category.slug}`}
      className="group flex h-full flex-col rounded-card border border-line bg-white p-5 shadow-card transition duration-300 hover:-translate-y-1 hover:border-brand/25 hover:shadow-soft"
    >
      <div className="flex items-start justify-between">
        <span
          className="grid size-12 place-items-center rounded-2xl"
          style={{ backgroundColor: `${from}14`, color: from }}
        >
          <CategoryIcon slug={category.slug} className="size-6" />
        </span>
        <ArrowUpRight
          aria-hidden="true"
          className="size-4 text-ink-soft/40 transition group-hover:text-brand rtl:-scale-x-100"
        />
      </div>

      <h3 className="mt-4 text-base font-semibold text-ink">{pick(category.name, locale)}</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-soft">{pick(category.tagline, locale)}</p>

      <ul className="mt-4 flex flex-wrap gap-1.5">
        {category.highlights.map((highlight) => (
          <li
            key={highlight.en}
            className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-ink-soft"
          >
            {pick(highlight, locale)}
          </li>
        ))}
      </ul>

      <p className="mt-auto pt-4 text-xs font-semibold" style={{ color: to }}>
        {t('count', { count })}
      </p>
    </Link>
  )
}
