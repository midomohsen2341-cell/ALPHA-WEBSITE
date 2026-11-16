'use client'

import { ShoppingBag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useCart } from './CartProvider'
import type { CartItem } from '@/lib/commerce/types'
import { cx } from '@/lib/cx'

export function AddToCartButton({
  item,
  className,
  size = 'md',
}: {
  item: Omit<CartItem, 'quantity'>
  className?: string
  size?: 'sm' | 'md'
}) {
  const t = useTranslations('actions')
  const { addItem } = useCart()
  const outOfStock = typeof item.stock === 'number' && item.stock <= 0

  return (
    <button
      type="button"
      disabled={outOfStock}
      onClick={() => addItem({ ...item, quantity: 1 })}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full bg-brand-fill font-semibold text-white transition hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-4 py-2 text-xs' : 'px-5 py-3 text-sm',
        className,
      )}
    >
      <ShoppingBag className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden="true" />
      {outOfStock ? t('outOfStock') : t('addToCart')}
    </button>
  )
}
