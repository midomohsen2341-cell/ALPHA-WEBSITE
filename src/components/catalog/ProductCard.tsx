import { MessageCircle } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { AddToCartButton } from '@/components/cart/AddToCartButton'
import { ProductMedia } from '@/components/catalog/ProductMedia'
import { ViewfinderCorners } from '@/components/motion/ViewfinderCorners'
import { WishlistButton } from '@/components/wishlist/WishlistButton'
import { Link } from '@/i18n/navigation'
import { formatPrice, pick, type Product } from '@/lib/catalog'
import { discountedPrice, isSellablePrice } from '@/lib/commerce/types'
import { getCategory } from '@/lib/data'
import { assetFileExists, resolveLocalAsset } from '@/lib/images'
import { whatsappLink } from '@/lib/site'

export async function ProductCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  const locale = await getLocale()
  const t = await getTranslations('products')
  const ta = await getTranslations('actions')
  const category = await getCategory(product.category)

  if (!category) return null

  const inquiry =
    locale === 'ar'
      ? `مرحبًا، عايز أعرف السعر والتوافر لـ: ${product.name.ar}`
      : `Hello, I would like the price and availability for: ${product.name.en}`

  // First photo that the image scan confirmed on disk; else the drawn panel.
  const firstPhoto = product.images?.find((src) => assetFileExists(src))
  const sellable = isSellablePrice(product.price)
  const discountPct = product.discount && product.discount > 0 ? product.discount : 0
  const effectivePrice = sellable ? discountedPrice(product.price, discountPct) : 0
  return (
    <article className="group flex h-full flex-col rounded-card border border-line bg-surface p-3 shadow-card transition duration-300 hover:-translate-y-1 hover:border-brand/25 hover:shadow-soft">
      <div className="viewfinder relative">
        <ViewfinderCorners className="absolute inset-0 z-10" />
        <Link href={`/products/${product.slug}`} className="block" aria-label={pick(product.name, locale)}>
          <ProductMedia
            category={category}
            image={firstPhoto ? resolveLocalAsset(firstPhoto) : null}
            priority={priority}
          />
        </Link>
        <WishlistButton
          className="absolute end-3 top-3 z-10"
          item={{
            slug: product.slug,
            name: product.name,
            price: product.price,
            discount: discountPct || undefined,
            image: product.images?.[0],
            sku: product.sku,
            stock: product.stock,
          }}
        />
      </div>

      <div className="flex flex-1 flex-col p-3">
        <Link
          href={`/products/${product.slug}`}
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

        <div className="mt-auto pt-5">
          {sellable ? (
            <>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-ink-muted">
                    {t('priceNote')}
                  </p>
                  <div className="flex items-baseline gap-2">
                    <p className="text-sm font-bold text-brand">{formatPrice(effectivePrice, locale)}</p>
                    {discountPct > 0 ? (
                      <span className="rounded-full bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
                        -{discountPct}%
                      </span>
                    ) : null}
                  </div>
                  {discountPct > 0 ? (
                    <p className="text-[11px] text-ink-muted line-through">
                      {formatPrice(product.price, locale)}
                    </p>
                  ) : null}
                </div>
                <a
                  href={whatsappLink(inquiry)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={ta('quote')}
                  title={ta('quote')}
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-tint text-brand transition hover:bg-brand-fill hover:text-white"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                </a>
              </div>
              <div className="mt-3">
                <AddToCartButton
                  size="sm"
                  className="w-full"
                  item={{
                    slug: product.slug,
                    name: product.name,
                    price: product.price,
                    discount: discountPct || undefined,
                    image: product.images?.[0],
                    sku: product.sku,
                    stock: product.stock,
                  }}
                />
              </div>
            </>
          ) : (
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wide text-ink-muted">
                  {t('priceNote')}
                </p>
                <p className="text-sm font-semibold text-ink">{ta('askForQuote')}</p>
              </div>
              <a
                href={whatsappLink(inquiry)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={ta('quote')}
                title={ta('quote')}
                className="inline-flex items-center gap-2 rounded-full bg-brand-fill px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-fill-hover"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {ta('quote')}
              </a>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}
