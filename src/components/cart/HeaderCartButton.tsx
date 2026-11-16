'use client'

import { ShoppingBag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { forwardRef } from 'react'
import { useCart } from '@/components/cart/CartProvider'
import { cx } from '@/lib/cx'

const iconButton =
  'relative grid size-9 place-items-center rounded-full border border-line text-ink-soft transition hover:border-brand/30 hover:text-brand'

/**
 * Cart trigger. Lives in its own component so a cart change re-renders only this
 * badge (and the drawer), never the whole header.
 */
export const HeaderCartButton = forwardRef<
  HTMLButtonElement,
  { onClick: () => void; variant?: 'icon' | 'labeled'; className?: string }
>(function HeaderCartButton({ onClick, variant = 'icon', className }, ref) {
  const th = useTranslations('header')
  const { count, hydrated } = useCart()
  // Rendering the badge only after hydration keeps server and client markup identical.
  const badge = hydrated && count > 0

  if (variant === 'labeled') {
    return (
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        className={cx(
          'inline-flex items-center justify-center gap-1.5 rounded-full border border-line px-2 py-2.5 text-[11px] font-semibold text-ink-soft',
          className,
        )}
      >
        <ShoppingBag className="size-3.5" aria-hidden="true" />
        {th('cart')}
        {badge ? (
          <span className="grid size-4 min-w-4 place-items-center rounded-full bg-brand-fill px-1 text-[9px] font-bold text-white">
            {count}
          </span>
        ) : null}
      </button>
    )
  }

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={badge ? th('cartCount', { count }) : th('cart')}
      className={cx(iconButton, className)}
    >
      <ShoppingBag className="size-[18px]" aria-hidden="true" />
      {badge ? (
        <span className="absolute -top-1 -end-1 grid size-4 min-w-4 place-items-center rounded-full bg-brand-fill px-1 text-[9px] font-bold text-white">
          {count}
        </span>
      ) : null}
    </button>
  )
})
