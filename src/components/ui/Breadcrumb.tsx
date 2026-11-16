import { ChevronLeft } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { cx } from '@/lib/cx'

export type Crumb = { label: string; href?: string }

/** Locale-aware breadcrumb; the chevron mirrors in Arabic. */
export function Breadcrumb({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cx('flex flex-wrap items-center gap-2 text-xs text-ink-soft', className)}>
      {items.map((item, index) => (
        <span key={`${item.label}-${index}`} className="inline-flex items-center gap-2">
          {index > 0 ? (
            <ChevronLeft className="size-3 opacity-50 rtl:-scale-x-100" aria-hidden="true" />
          ) : null}
          {item.href ? (
            <Link href={item.href} className="transition hover:text-brand">
              {item.label}
            </Link>
          ) : (
            <span aria-current="page" className="font-medium text-ink">
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  )
}
