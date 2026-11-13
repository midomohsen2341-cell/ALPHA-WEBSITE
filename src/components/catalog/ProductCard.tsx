import { MessageCircle } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { ProductMedia } from '@/components/catalog/ProductMedia'
import { Link } from '@/i18n/navigation'
import { formatPrice, pick, type Product } from '@/lib/catalog'
import { getCategory } from '@/lib/data'
import { whatsappLink } from '@/lib/site'

export async function ProductCard({ product }: { product: Product }) {
  const locale = await getLocale()
  const t = await getTranslations('products')
  const ta = await getTranslations('actions')
  const category = await getCategory(product.category)

  if (!category) return null

  const inquiry =
    locale === 'ar'
      ? `مرحبًا، عايز أعرف السعر والتوافر لـ: ${product.name.ar}`
      : `Hello, I would like the price and availability for: ${product.name.en}`

  return (
    <article className="group flex h-full flex-col rounded-card border border-line bg-white p-3 shadow-card transition duration-300 hover:-translate-y-1 hover:border-brand/25 hover:shadow-soft">
      <ProductMedia category={category} />

      <div className="flex flex-1 flex-col p-3">
        <Link
          href={`/categories/${category.slug}`}
          className="text-sm font-semibold text-ink transition hover:text-brand"
        >
          {pick(product.name, locale)}
        </Link>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{pick(product.summary, locale)}</p>

        <ul className="mt-3 space-y-1">
          {product.specs.map((spec) => (
            <li key={spec.en} className="flex items-center gap-2 text-[11px] text-ink-soft">
              <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-brand/40" />
              {pick(spec, locale)}
            </li>
          ))}
        </ul>

        <div className="mt-auto flex items-end justify-between gap-3 pt-5">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-ink-soft/70">
              {t('priceNote')}
            </p>
            <p className="text-sm font-bold text-brand">{formatPrice(product.price, locale)}</p>
          </div>
          <a
            href={whatsappLink(inquiry)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={ta('quote')}
            title={ta('quote')}
            className="grid size-10 place-items-center rounded-full bg-brand-tint text-brand transition hover:bg-brand hover:text-white"
          >
            <MessageCircle className="size-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  )
}
