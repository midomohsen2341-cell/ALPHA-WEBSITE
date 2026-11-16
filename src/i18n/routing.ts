import { defineRouting } from 'next-intl/routing'

export const locales = ['en', 'ar'] as const
export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = 'en'

// Every URL carries its locale (`/en/...` or `/ar/...`) so links stay
// shareable and search engines can index both languages separately.
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: 'always',
})
