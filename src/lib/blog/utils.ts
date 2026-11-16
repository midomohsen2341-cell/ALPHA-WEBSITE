/**
 * Pure helpers for the blog.
 *
 * Posts are stored as bilingual JSON (`{ en, ar }`) for the title, excerpt and
 * body; `body` is an array of paragraphs. Everything here converts that storage
 * shape into text and derives reading time, so the rules are unit-testable
 * without a database.
 */

/** Average adult reading speed used for the estimate. */
export const WORDS_PER_MINUTE = 200

/** Words in a markdown/text body, ignoring syntax characters and code fences. */
export function countWords(text: string): number {
  if (!text) return 0
  const plain = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~|[\]()!-]/g, ' ')
  return plain.trim().split(/\s+/).filter(Boolean).length
}

/** Reading time in whole minutes; never less than one. */
export function readingTime(bodyText: string): number {
  const words = countWords(bodyText)
  if (words === 0) return 1
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE))
}

/** Reads a localized JSON column, falling back to the other language. */
export function localizedField(value: unknown, locale: string): string {
  if (typeof value === 'string') return value
  if (!value || typeof value !== 'object') return ''
  const record = value as Record<string, unknown>
  const preferred = record[locale]
  if (typeof preferred === 'string' && preferred.trim()) return preferred
  const other = locale === 'ar' ? record.en : record.ar
  return typeof other === 'string' ? other : ''
}

/** Paragraph list from a bilingual `body` column. */
export function localizedParagraphs(value: unknown, locale: string): string[] {
  if (typeof value === 'string') return value.trim() ? [value] : []
  if (Array.isArray(value)) {
    return value
      .map((entry) => localizedField(entry, locale))
      .map((entry) => entry.trim())
      .filter(Boolean)
  }
  if (!value || typeof value !== 'object') return []
  const record = value as Record<string, unknown>
  const preferred = record[locale] ?? record[locale === 'ar' ? 'en' : 'ar']
  if (Array.isArray(preferred)) {
    return preferred.filter((entry): entry is string => typeof entry === 'string').map((entry) => entry.trim()).filter(Boolean)
  }
  return localizedField(value, locale).trim() ? [localizedField(value, locale).trim()] : []
}

/** Markdown source for a body column: paragraphs separated by a blank line. */
export function bodyToMarkdown(value: unknown, locale: string): string {
  return localizedParagraphs(value, locale).join('\n\n')
}

/** Formats an ISO timestamp for the locale, keeping Latin digits in Arabic. */
export function formatBlogDate(iso: string, locale: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const tag = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  return new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}
