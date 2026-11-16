'use client'

import { Minus, Plus, ShoppingBag, Zap } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { useState } from 'react'
import { useCart } from '@/components/cart/CartProvider'
import { clampQuantity } from '@/lib/commerce/stock'
import type { CartItem } from '@/lib/commerce/types'

/**
 * Quantity + Add to cart + Buy now.
 *
 * The picker is clamped to the units on hand, so a customer can never queue more
 * than the catalogue reports. Buy now adds the same quantity and then moves to
 * the checkout page; the cart stays the single source of truth.
 */
export function ProductPurchase({
  item,
  maxQuantity,
  soldOut,
}: {
  item: Omit<CartItem, 'quantity'>
  maxQuantity: number
  soldOut: boolean
}) {
  const t = useTranslations('products.detail')
  const { addItem } = useCart()
  const router = useRouter()
  const [quantity, setQuantity] = useState(1)

  const step = (delta: number) => setQuantity((current) => clampQuantity(current + delta, maxQuantity))

  const add = () => addItem({ ...item, quantity })
  const buyNow = () => {
    addItem({ ...item, quantity })
    router.push('/checkout')
  }

  return (
    <div className="w-full">
      <div className="flex items-center gap-3">
        <span className="text-xs font-medium uppercase tracking-wide text-ink-muted">{t('quantity')}</span>
        <div className="inline-flex items-center rounded-full border border-line bg-surface">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={soldOut || quantity <= 1}
            aria-label={t('decreaseQty')}
            className="grid size-9 place-items-center rounded-full text-ink transition hover:text-brand disabled:opacity-40"
          >
            <Minus className="size-3.5" aria-hidden="true" />
          </button>
          <output aria-live="polite" className="min-w-8 text-center text-sm font-semibold text-ink">
            {quantity}
          </output>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={soldOut || quantity >= maxQuantity}
            aria-label={t('increaseQty')}
            className="grid size-9 place-items-center rounded-full text-ink transition hover:text-brand disabled:opacity-40"
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={add}
          disabled={soldOut}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShoppingBag className="size-4" aria-hidden="true" />
          {soldOut ? t('outOfStock') : t('addToCart')}
        </button>
        <button
          type="button"
          onClick={buyNow}
          disabled={soldOut}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-brand/30 px-5 py-3 text-sm font-semibold text-brand transition hover:bg-brand-tint disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Zap className="size-4" aria-hidden="true" />
          {t('buyNow')}
        </button>
      </div>
    </div>
  )
}
