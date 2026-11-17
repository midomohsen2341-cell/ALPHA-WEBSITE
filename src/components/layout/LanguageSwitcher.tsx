'use client'

import { Languages } from 'lucide-react'
import { useLocale } from 'next-intl'
import { useTransition } from 'react'
import { usePathname, useRouter } from '@/i18n/navigation'

/**
 * Swaps the locale prefix while staying on the current page. The label shows
 * the language you would switch to.
 */
export function LanguageSwitcher({ onSwitch }: { onSwitch?: () => void }) {
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const nextLocale = locale === 'ar' ? 'en' : 'ar'
  const label = nextLocale === 'ar' ? 'العربية' : 'English'

  return (
    <button
      type="button"
      lang={nextLocale}
      disabled={isPending}
      aria-label={label}
      onClick={() => {
        onSwitch?.()
        // `usePathname()` from the i18n router drops the query string, so
        // switching language on a filtered listing (/products?category=networks)
        // used to land on the unfiltered page. The query is read from the
        // location at click time instead of `useSearchParams()`: the switcher
        // sits in the header on every page, and that hook would opt the whole
        // tree out of static rendering without a Suspense boundary.
        const query = typeof window === 'undefined' ? '' : window.location.search
        startTransition(() => router.replace(`${pathname}${query}`, { locale: nextLocale }))
      }}
      className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-2 text-xs font-semibold text-ink-soft transition hover:border-brand/30 hover:text-brand disabled:opacity-60 sm:px-3"
    >
      <Languages className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}
