import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'

/**
 * Page container: 1280 max, 16/24/32 gutters.
 * `narrow` is for single-column prose, `wide` for full-bleed galleries.
 */
export function Container({
  children,
  className,
  size = 'default',
}: {
  children: ReactNode
  className?: string
  size?: 'default' | 'narrow' | 'wide'
}) {
  return (
    <div
      className={cx(
        'mx-auto w-full px-4 sm:px-6 lg:px-8',
        size === 'default' && 'max-w-7xl',
        size === 'narrow' && 'max-w-3xl',
        size === 'wide' && 'max-w-[88rem]',
        className,
      )}
    >
      {children}
    </div>
  )
}
