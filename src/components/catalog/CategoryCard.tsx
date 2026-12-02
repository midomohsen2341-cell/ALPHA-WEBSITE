import Image from 'next/image'
import { ArrowUpRight } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { CategoryIcon } from '@/components/brand/CategoryIcon'
import { ViewfinderCorners } from '@/components/motion/ViewfinderCorners'
import { Link } from '@/i18n/navigation'
import { pick, type Category } from '@/lib/catalog'
import { countProductsInCategory } from '@/lib/data'

export async function CategoryCard({
  category,
  locale,
  imagePath,
}: {
  category: Category
  locale: string
  /**
   * Owner artwork from `public/categories/<slug>.jpg`, resolved on the server.
   * Decorative (`alt=""`): the card already names the category, and the drawn
   * icon panel is the placeholder when no file exists.
   */
  imagePath?: string | null
}) {
  const t = await getTranslations('categories')
  const count = await countProductsInCategory(category.slug)
  // The accent is only ever used as a wash behind the decorative icon. Text
  // stays on a neutral token: the raw accent hues reach 1.5-2.8:1 on white.
  const [from] = category.accent

  return (
    <Link
      href={`/products?category=${category.slug}`}
      className="viewfinder group flex h-full flex-col rounded-card border border-line bg-surface p-5 shadow-card transition duration-300 hover:-translate-y-1 hover:border-brand/25 hover:shadow-soft"
    >
      <ViewfinderCorners className="absolute inset-0 z-10" />
      {imagePath ? (
        <div className="relative mb-4 aspect-[16/10] overflow-hidden rounded-tile bg-muted">
          <Image
            src={imagePath}
            alt=""
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover"
          />
        </div>
      ) : (
        <div className="relative mb-4 aspect-[16/10] overflow-hidden rounded-tile bg-[linear-gradient(140deg,#100b3a_0%,#2a10e0_58%,#0079a8_100%)]">
          <span aria-hidden="true" className="brand-grid absolute inset-0 opacity-40 [--grid-rgb:194_224_255]" />
          <span
            aria-hidden="true"
            className="absolute -end-6 -top-8 size-32 rounded-full border border-white/10"
          />
          <span
            aria-hidden="true"
            className="absolute -end-2 -top-3 size-20 rounded-full border border-white/10"
          />
          <span className="absolute inset-0 grid place-items-center">
            <CategoryIcon slug={category.slug} className="size-14 text-white/85" />
          </span>
          <span aria-hidden="true" className="absolute inset-x-6 bottom-4 h-px bg-gradient-to-r from-transparent via-accent-cyan to-transparent opacity-80" />
        </div>
      )}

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

      <p className="mt-auto pt-4 text-xs font-semibold text-ink-muted">{t('count', { count })}</p>
    </Link>
  )
}
