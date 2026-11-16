'use client'

import { usePathname } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { cx } from '@/lib/cx'

export type AdminNavItem = { href: string; label: string }

/**
 * Sidebar/top navigation for the dashboard. Active state is derived from the
 * pathname; the current role's permitted items are decided on the server.
 */
export function AdminNav({ items, locale }: { items: AdminNavItem[]; locale: string }) {
  const pathname = usePathname()
  const prefix = `/${locale}`

  return (
    <nav aria-label="Admin" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {items.map((item) => {
        const full = `${prefix}${item.href}`
        const active = pathname === full || (item.href !== '/admin' && pathname.startsWith(`${full}/`))
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'shrink-0 rounded-xl px-3 py-2 text-sm font-medium transition',
              active
                ? 'bg-brand-tint text-brand'
                : 'text-ink-soft hover:bg-muted hover:text-ink',
            )}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
