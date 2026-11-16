import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'

export type CardPadding = 'none' | 'sm' | 'md' | 'lg'

/**
 * The shared surface: a 1px border carries the shape, one soft shadow appears
 * only on hover. `interactive` is for cards that are themselves links.
 */
export function cardStyles({
  padding = 'md',
  interactive = false,
  className,
}: {
  padding?: CardPadding
  interactive?: boolean
  className?: string
} = {}): string {
  return cx(
    'rounded-card border border-line bg-surface',
    padding === 'sm' && 'p-3',
    padding === 'md' && 'p-4 sm:p-5',
    padding === 'lg' && 'p-6 sm:p-8',
    interactive &&
      'transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none',
    className,
  )
}

export function Card({
  children,
  padding = 'md',
  interactive = false,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode
  padding?: CardPadding
  interactive?: boolean
  className?: string
  as?: 'div' | 'article' | 'section' | 'li'
}) {
  return <Tag className={cardStyles({ padding, interactive, className })}>{children}</Tag>
}
