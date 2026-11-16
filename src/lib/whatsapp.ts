/**
 * WhatsApp link and message building (pure, unit-tested).
 *
 * Everything a visitor could type into a page title ends up inside a URL query
 * parameter, so this module owns the two rules that matter: the number is
 * normalised to international digits (wa.me rejects a local 0-prefixed number)
 * and the message is always percent-encoded exactly once, by `encodeURIComponent`,
 * which handles Arabic correctly.
 */

/** Documented fallback when `settings.contact.whatsapp` is missing. */
export const DEFAULT_WHATSAPP_NUMBER = '01203361381'

/** Country code used when a number is stored in local Egyptian form. */
const DEFAULT_COUNTRY_CODE = '20'

/** Titles longer than this are cut, so the message stays readable on mobile. */
export const WHATSAPP_TITLE_MAX = 70

const ELLIPSIS = '…'

type MessageLocale = 'en' | 'ar'

const MESSAGE_TEMPLATE: Record<MessageLocale, (title: string, url: string) => string> = {
  en: (title, url) =>
    title ? `Hello Alpha Solutions, I have a question about "${title}" — ${url}` : `Hello Alpha Solutions, I have a question about this page — ${url}`,
  ar: (title, url) =>
    title ? `مرحبًا ألفا سوليوشنز، عندي سؤال عن «${title}» — ${url}` : `مرحبًا ألفا سوليوشنز، عندي سؤال عن الصفحة دي — ${url}`,
}

/**
 * Digits suitable for `https://wa.me/…`, or null when the stored value cannot
 * be trusted. Accepts `01203361381`, `201203361381`, `+20 120 336 1381`,
 * `0020 120…` and `1203361381`.
 */
export function normalizeWhatsAppNumber(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const digits = raw.replace(/[^\d]/g, '')
  if (!digits) return null

  // 00 international prefix, then a stored "+" (stripped above) both collapse.
  const trimmed = digits.startsWith('00') ? digits.slice(2) : digits
  if (trimmed.length < 9 || trimmed.length > 15) return null

  if (trimmed.startsWith(DEFAULT_COUNTRY_CODE) && trimmed.length === 12) return trimmed
  if (trimmed.startsWith('0')) return `${DEFAULT_COUNTRY_CODE}${trimmed.slice(1)}`
  if (trimmed.length === 10 && trimmed.startsWith('1')) return `${DEFAULT_COUNTRY_CODE}${trimmed}`
  return trimmed
}

/**
 * Site names that page titles append (`"Post | Alpha Solutions"`), lower-cased.
 * Only these are removed, so a title that ends in an unrelated phrase stays
 * untouched.
 */
const SITE_SUFFIXES = ['alpha solutions', 'ألفا سوليوشنز']

/**
 * Removes a trailing `" | Alpha Solutions"` (or the Arabic form) from a document
 * title, so truncation cuts the article name instead of the site name. A title
 * that is only the site name becomes an empty string, which the message builder
 * turns into its generic "this page" wording.
 */
export function stripTitleSuffix(title: string): string {
  let result = (title || '').replace(/\s+/g, ' ').trim()
  for (let pass = 0; pass < 3; pass += 1) {
    const match = result.match(/^(.*?)\s*(?:\||–|—|-)\s*([^|–—-]+)$/)
    if (!match) break
    const tail = match[2].trim().toLowerCase()
    if (!SITE_SUFFIXES.includes(tail)) break
    result = match[1].trim()
  }
  // A title that is nothing but the site name carries no page information.
  return SITE_SUFFIXES.includes(result.toLowerCase()) ? '' : result
}

/** Cuts a long page title to a readable length, keeping a single ellipsis. */
export function truncateTitle(title: string, max: number = WHATSAPP_TITLE_MAX): string {
  const clean = (title || '').replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  return `${clean.slice(0, Math.max(1, max - ELLIPSIS.length)).trimEnd()}${ELLIPSIS}`
}

/** Localized message naming the page the visitor is on. */
export function buildWhatsAppMessage(input: {
  locale: string
  title: string
  url: string
  maxTitle?: number
}): string {
  const locale: MessageLocale = input.locale === 'ar' ? 'ar' : 'en'
  const title = truncateTitle(stripTitleSuffix(input.title), input.maxTitle)
  return MESSAGE_TEMPLATE[locale](title, input.url)
}

/** `https://wa.me/<digits>?text=<encoded>`, or null for an unusable number. */
export function whatsappHref(rawNumber: string | null | undefined, message?: string): string | null {
  const digits = normalizeWhatsAppNumber(rawNumber)
  if (!digits) return null
  const base = `https://wa.me/${digits}`
  return message ? `${base}?text=${encodeURIComponent(message)}` : base
}
