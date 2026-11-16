import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'

export type BadgeVariant = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'discount' | 'new'

/**
 * Small status pill. Colour is only ever a status signal (stock, discount,
 * "new"), never decoration: the text alone stays meaningful in greyscale.
 */
export function badgeStyles(variant: BadgeVariant = 'neutral', className?: string): string {
  return cx(
    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium leading-5',
    variant === 'neutral' && 'border-line bg-surface-2 text-ink-soft',
    variant === 'brand' && 'border-transparent bg-brand-tint text-brand',
    variant === 'success' && 'border-transparent bg-success-soft text-success',
    variant === 'warning' && 'border-transparent bg-warning-soft text-warning',
    variant === 'danger' && 'border-transparent bg-danger-soft text-danger',
    variant === 'discount' && 'border-transparent bg-danger-soft text-danger tabular',
    variant === 'new' && 'border-transparent bg-brand-fill text-white',
    className,
  )
}

export function Badge({
  variant = 'neutral',
  className,
  children,
}: {
  variant?: BadgeVariant
  className?: string
  children: ReactNode
}) {
  return <span className={badgeStyles(variant, className)}>{children}</span>
}
