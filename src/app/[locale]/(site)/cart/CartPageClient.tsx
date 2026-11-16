'use client'

import { Trash2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCart } from '@/components/cart/CartProvider'
import { formatPrice, pick } from '@/lib/catalog'
import { effectiveUnitPrice } from '@/lib/commerce/types'
import { Link } from '@/i18n/navigation'

export function CartPageClient() {
  const t = useTranslations('cart')
  const locale = useLocale()
  const { items, subtotal, updateQty, removeItem, hydrated } = useCart()

  if (!hydrated) return <div className="h-40 animate-pulse rounded-card bg-muted/40" />
  if (items.length === 0) {
    return (
      <div className="rounded-card border border-dashed border-line bg-muted/40 p-10 text-center">
        <p className="text-sm font-medium text-ink">{t('empty')}</p>
        <p className="mt-2 text-sm text-ink-soft">{t('emptyNote')}</p>
        <Link href="/products" className="mt-5 inline-flex rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white">
          {t('continue')}
        </Link>
      </div>
    )
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
      <div className="space-y-3">
        {items.map((item) => {
          const over = typeof item.stock === 'number' && item.stock >= 0 && item.quantity > item.stock
          return (
            <div key={item.slug} className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <Link href={`/products/${item.slug}`} className="text-sm font-semibold text-ink hover:text-brand">
                  {pick(item.name, locale)}
                </Link>
                <p className="mt-1 text-xs text-ink-soft">{formatPrice(effectiveUnitPrice(item), locale)}</p>
                {over ? <p className="mt-1 text-xs text-red-600">{t('stockLimit', { count: item.stock ?? 0 })}</p> : null}
              </div>
              <div className="flex items-center gap-3">
                <label className="sr-only" htmlFor={`qty-${item.slug}`}>{t('qty')}</label>
                <input
                  id={`qty-${item.slug}`}
                  type="number"
                  min={1}
                  max={item.stock ?? 99}
                  value={item.quantity}
                  onChange={(e) => updateQty(item.slug, Number(e.target.value))}
                  className="w-20 rounded-full border border-line px-3 py-2 text-center text-sm"
                />
                <p className="w-28 text-end text-sm font-semibold text-brand">
                  {formatPrice(effectiveUnitPrice(item) * item.quantity, locale)}
                </p>
                <button type="button" onClick={() => removeItem(item.slug)} className="grid size-9 place-items-center rounded-full border border-line text-ink-soft hover:text-red-600" aria-label={t('remove')}>
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <aside className="rounded-card border border-line bg-muted/40 p-5 lg:sticky lg:top-24">
        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-soft">{t('subtotal')}</span>
          <span className="font-semibold text-ink">{formatPrice(subtotal, locale)}</span>
        </div>
        <p className="mt-2 text-xs text-ink-soft">{locale === 'ar' ? 'يتم حساب الشحن والخصم عند إتمام الشراء.' : 'Shipping and discounts are calculated at checkout.'}</p>
        <Link href="/checkout" className="mt-5 flex w-full items-center justify-center rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white hover:bg-brand-fill-hover">
          {t('checkout')}
        </Link>
        <Link href="/products" className="mt-3 flex w-full items-center justify-center rounded-full border border-line px-5 py-3 text-sm font-semibold text-ink hover:border-brand/30">
          {t('continue')}
        </Link>
      </aside>
    </div>
  )
}
