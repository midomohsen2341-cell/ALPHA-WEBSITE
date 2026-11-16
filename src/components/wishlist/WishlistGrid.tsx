'use client'

import Image from 'next/image'
import { Heart, ShoppingBag, Trash2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCart } from '@/components/cart/CartProvider'
import { useWishlist } from '@/components/wishlist/WishlistProvider'
import { Link } from '@/i18n/navigation'
import { formatPrice, pick } from '@/lib/catalog'
import { discountedPrice, isSellablePrice } from '@/lib/commerce/types'
import { normalizeImageSrc, PRODUCT_PLACEHOLDER } from '@/lib/images'

/**
 * Saved products. Everything is read from the provider, so the page needs no
 * fetch and no product ids: a saved card keeps the snapshot taken when it was
 * saved (name, price, stock) and degrades to the neutral placeholder if the
 * product never had a photo.
 */
export function WishlistGrid({ visibleSlugs }: { visibleSlugs?: string[] }) {
  const t = useTranslations('wishlist')
  const tn = useTranslations('nav')
  const locale = useLocale()
  const { items: savedItems, hydrated, remove } = useWishlist()
  const { addItem } = useCart()

  // The list is a browser snapshot; products hidden since it was saved (draft,
  // no photo) are dropped here, and stay in storage in case they come back.
  const visible = visibleSlugs ? new Set(visibleSlugs) : null
  const items = visible ? savedItems.filter((item) => visible.has(item.slug)) : savedItems

  if (!hydrated) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        {[0, 1, 2].map((index) => (
          <div key={index} className="animate-pulse rounded-card border border-line bg-surface p-3">
            <div className="aspect-[4/3] rounded-tile bg-muted" />
            <div className="mt-3 h-4 w-2/3 rounded bg-muted" />
            <div className="mt-2 h-3 w-1/3 rounded bg-muted" />
          </div>
        ))}
        <span className="sr-only">{t('loading')}</span>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-card border border-line bg-surface p-8 text-center shadow-card">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-tint text-brand">
          <Heart className="size-6" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-lg font-semibold text-ink">{t('emptyTitle')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">{t('emptyBody')}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/products"
            className="inline-flex items-center rounded-full bg-brand-fill px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-fill-hover"
          >
            {tn('products')}
          </Link>
          <Link
            href="/support"
            className="inline-flex items-center rounded-full border border-line px-6 py-3 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
          >
            {t('helpCta')}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div>
      <p className="mb-4 text-sm text-ink-soft">{t('count', { count: items.length })}</p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const sellable = isSellablePrice(item.price)
          const discount = item.discount && item.discount > 0 ? item.discount : 0
          const price = sellable ? discountedPrice(item.price, discount) : 0
          const outOfStock = typeof item.stock === 'number' && item.stock <= 0
          const src = item.image ? normalizeImageSrc(item.image) : PRODUCT_PLACEHOLDER
          const isPlaceholder = src === PRODUCT_PLACEHOLDER

          return (
            <li
              key={item.slug}
              className="flex flex-col rounded-card border border-line bg-surface p-3 shadow-card transition hover:border-brand/25"
            >
              <Link
                href={`/products/${item.slug}`}
                className="relative block aspect-[4/3] overflow-hidden rounded-tile bg-muted"
                aria-label={pick(item.name, locale)}
              >
                {isPlaceholder ? (
                  <Image src={PRODUCT_PLACEHOLDER} alt="" fill sizes="(max-width: 640px) 100vw, 33vw" className="object-contain p-8" />
                ) : (
                  <Image
                    src={src}
                    alt={pick(item.name, locale)}
                    fill
                    sizes="(max-width: 640px) 100vw, 33vw"
                    className="object-cover"
                  />
                )}
                {outOfStock ? (
                  <span className="absolute start-2 top-2 rounded-full bg-surface/95 px-2 py-1 text-[11px] font-semibold text-red-600">
                    {t('outOfStock')}
                  </span>
                ) : null}
              </Link>

              <div className="flex flex-1 flex-col p-2">
                <Link
                  href={`/products/${item.slug}`}
                  className="text-sm font-semibold text-ink transition hover:text-brand"
                >
                  {pick(item.name, locale)}
                </Link>

                {sellable ? (
                  <div className="mt-2 flex items-baseline gap-2">
                    <p className="text-sm font-bold text-brand">{formatPrice(price, locale)}</p>
                    {discount > 0 ? (
                      <p className="text-[11px] text-ink-muted line-through">{formatPrice(item.price, locale)}</p>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-2 text-sm font-semibold text-ink">{t('askPrice')}</p>
                )}

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                  <button
                    type="button"
                    disabled={outOfStock || !sellable}
                    onClick={() => {
                      addItem({ ...item, quantity: 1 })
                      remove(item.slug)
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-fill px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShoppingBag className="size-3.5" aria-hidden="true" />
                    {outOfStock ? t('outOfStock') : t('moveToCart')}
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(item.slug)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink-soft transition hover:border-red-300 hover:text-red-600"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    {t('remove')}
                  </button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
