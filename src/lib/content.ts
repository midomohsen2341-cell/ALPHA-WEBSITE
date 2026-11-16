import type { CategorySlug, LocalizedText } from './catalog'

/** A hero slide. Copy is original; artwork is drawn from the category icon. */
export type Slide = {
  key: string
  category: CategorySlug
  eyebrow: LocalizedText
  title: LocalizedText
  accent: LocalizedText
  description: LocalizedText
  primary: { label: LocalizedText; href: string }
  secondary: { label: LocalizedText; href: string }
}

/** Brand wordmark in the marquee. Names are placeholders until confirmed. */
export type Brand = {
  name: string
  slug?: string
  /** Public path to the logo under `public/brands/`, or null when none exists. */
  logoPath?: string | null
}

export type Post = {
  slug: string
  /** ISO date, formatted per locale at render time. */
  date: string
  readingMinutes: number
  category: LocalizedText
  title: LocalizedText
  excerpt: LocalizedText
  body: { en: string[]; ar: string[] }
}

/** Home/About counter. Values are placeholders pending confirmation. */
export type Stat = { key: string; value: number; suffix: string; label: LocalizedText }

export type Faq = { question: LocalizedText; answer: LocalizedText }

export type PolicySection = { heading: LocalizedText; body: LocalizedText }

export type Policy = {
  slug: string
  title: LocalizedText
  description: LocalizedText
  sections: PolicySection[]
}

/** Formats an ISO date for the current locale, using Latin digits in Arabic. */
export function formatDate(iso: string, locale: string): string {
  const tag = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  return new Intl.DateTimeFormat(tag, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${iso}T00:00:00Z`))
}
