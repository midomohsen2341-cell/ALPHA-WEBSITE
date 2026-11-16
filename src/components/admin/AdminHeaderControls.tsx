'use client'

import { useLocale } from 'next-intl'
import { useTransition } from 'react'
import { usePathname, useRouter } from '@/i18n/navigation'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { cx } from '@/lib/cx'
import type { Locale } from '@/i18n/routing'

const OPTIONS: { locale: Locale; label: string; aria: string }[] = [
  { locale: 'en', label: 'EN', aria: 'English' },
  { locale: 'ar', label: 'العربية', aria: 'العربية' },
]

/**
 * Dashboard header controls: a two-option language switch that keeps the
 * current admin path, and the light/dark toggle shared with the storefront.
 */
export function AdminHeaderControls() {
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <div className="flex items-center gap-1.5">
      <div
        role="group"
        aria-label="Language"
        className="flex items-center rounded-full border border-line p-0.5"
      >
        {OPTIONS.map((option) => {
          const active = locale === option.locale
          return (
            <button
              key={option.locale}
              type="button"
              lang={option.locale}
              aria-label={option.aria}
              aria-pressed={active}
              disabled={isPending || active}
              onClick={() => {
                if (active) return
                startTransition(() => router.replace(pathname, { locale: option.locale }))
              }}
              className={cx(
                'rounded-full px-2 py-1 text-[11px] font-semibold leading-none transition sm:px-2.5',
                active ? 'bg-brand-tint text-brand' : 'text-ink-soft hover:text-brand',
                isPending && 'opacity-60',
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>
      <ThemeToggle className="size-8" />
    </div>
  )
}
