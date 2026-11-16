/**
 * Phone links for the hotline (pure, unit-tested).
 *
 * `public.settings.contact.phone` is stored the way a person types it
 * (`01090665078`, `+20 109 066 5078`, `0020…`). Every value that reaches a
 * `tel:` href goes through `telHref`, which keeps the international form and
 * drops the local trunk `0`, so dialling works from outside Egypt. Numbers that
 * cannot be trusted return `null` and the caller hides the link instead of
 * shipping a broken one.
 */

/** Country code used when a number is stored in local Egyptian form. */
const DEFAULT_COUNTRY_CODE = '20'

/** Shortest / longest plausible international number, digits only. */
const MIN_DIGITS = 9
const MAX_DIGITS = 15

/**
 * `tel:+201090665078` for a usable number, or null for an empty/unusable one.
 * Accepts the same written forms as the WhatsApp normaliser.
 */
export function telHref(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const digits = raw.replace(/[^\d]/g, '')
  if (!digits) return null

  const trimmed = digits.startsWith('00') ? digits.slice(2) : digits
  if (trimmed.length < MIN_DIGITS || trimmed.length > MAX_DIGITS) return null

  // Local form: a single trunk 0 in front of the national number.
  if (trimmed.startsWith('0')) return `tel:+${DEFAULT_COUNTRY_CODE}${trimmed.slice(1)}`
  // Country code already present, with or without the stored "+".
  if (trimmed.startsWith(DEFAULT_COUNTRY_CODE)) return `tel:+${trimmed}`
  // A bare national number, e.g. `1090665078`.
  if (trimmed.length === 10 && trimmed.startsWith('1')) return `tel:+${DEFAULT_COUNTRY_CODE}${trimmed}`
  return `tel:+${trimmed}`
}

/** The stored number in a readable form for display, or an empty string. */
export function formatPhone(raw: string | null | undefined): string {
  const digits = typeof raw === 'string' ? raw.replace(/[^\d]/g, '') : ''
  if (!digits) return ''
  const national = digits.startsWith('00') ? digits.slice(2) : digits
  const local = national.startsWith(DEFAULT_COUNTRY_CODE) ? `0${national.slice(2)}` : national
  return local.replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3')
}
