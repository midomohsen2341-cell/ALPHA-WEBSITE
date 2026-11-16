import type { ReactNode } from 'react'
import { cx } from '@/lib/cx'

/** Loading placeholder. Decorative by definition: hidden from assistive tech. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx('animate-pulse rounded-tile bg-surface-2 motion-reduce:animate-none', className)}
    />
  )
}

/** Skeleton that mirrors the product-card layout. */
export function ProductCardSkeleton() {
  return (
    <div className="rounded-card border border-line bg-surface p-3" data-testid="product-card-skeleton">
      <Skeleton className="aspect-square w-full" />
      <div className="space-y-2 p-3">
        <Skeleton className="h-3 w-1/3" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    </div>
  )
}

/** Empty state: always says what the visitor can do next. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center gap-3 rounded-card border border-dashed border-line-strong bg-surface-2/60 px-6 py-12 text-center',
        className,
      )}
    >
      {icon ? (
        <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-surface text-ink-subtle">
          {icon}
        </span>
      ) : null}
      <p className="text-base font-semibold text-ink">{title}</p>
      {description ? <p className="measure text-sm leading-relaxed text-ink-soft">{description}</p> : null}
      {action}
    </div>
  )
}
