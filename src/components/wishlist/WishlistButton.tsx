'use client'

import { Heart } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useWishlist } from '@/components/wishlist/WishlistProvider'
import { cx } from '@/lib/cx'
import type { WishlistItem } from '@/lib/wishlist/logic'

/**
 * Heart toggle. It renders unsaved until localStorage has been read, so the
 * server and the first client render agree; `aria-pressed` carries the state for
 * assistive tech and the label changes with it.
 */
export function WishlistButton({
  item,
  className,
  withLabel = false,
  size = 'md',
}: {
  item: WishlistItem
  className?: string
  withLabel?: boolean
  size?: 'sm' | 'md'
}) {
  const t = useTranslations('wishlist')
  const { has, toggle, hydrated } = useWishlist()
  const saved = hydrated && has(item.slug)
  const label = saved ? t('removeFromWishlist') : t('addToWishlist')

  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={label}
      title={label}
      onClick={() => toggle(item)}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full border transition',
        saved
          ? 'border-transparent bg-brand-fill text-white'
          : 'border-line bg-surface/90 text-ink-soft backdrop-blur hover:border-brand/30 hover:text-brand',
        withLabel
          ? size === 'sm'
            ? 'px-4 py-2 text-xs font-semibold'
            : 'px-5 py-3 text-sm font-semibold'
          : 'size-9',
        className,
      )}
    >
      <Heart className={cx(size === 'sm' ? 'size-3.5' : 'size-4', saved && 'fill-current')} aria-hidden="true" />
      {withLabel ? <span>{saved ? t('saved') : t('save')}</span> : null}
    </button>
  )
}
