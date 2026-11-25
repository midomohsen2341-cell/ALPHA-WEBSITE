/**
 * Pure helpers for the staff MFA screens.
 *
 * Kept free of `server-only` and of Supabase imports so the redirect rules can
 * be unit tested: they are the part where a mistake becomes an open redirect.
 */

/** What a submit of one of the two MFA forms produced. */
export type MfaState =
  /** Enrollment started: the factor exists but is not verified yet. */
  | { ok: true; step: 'enrolled'; qrCode: string; secret: string }
  | { ok: false; error: MfaError }

/**
 * Error codes only. The form maps them to `admin.mfa.errors.*`, so the same
 * message is shown for a wrong code, an unknown factor and a broken session:
 * nothing here tells the caller whether a user, a factor or a secret exists.
 */
export type MfaError = 'forbidden' | 'rate' | 'invalid' | 'stale' | 'generic'

/** The locale-prefixed dashboard, used whenever a target is not accepted. */
export function adminHome(locale: string): string {
  return locale === 'ar' ? '/ar/admin' : '/en/admin'
}

/**
 * A post-verify target, validated rather than trusted.
 *
 * Only a same-origin path under the dashboard is returned; everything else
 * falls back to the dashboard home. The rules are deliberately narrow:
 *
 * - must be a string that starts with a single `/` (so `//host` and
 *   `https://host` are both out);
 * - no backslashes, no `#`, no whitespace or control characters — URL parsers
 *   disagree about those, and disagreements are how open redirects happen;
 * - the parsed origin has to stay the placeholder origin, which re-checks the
 *   same thing after normalisation;
 * - the path must be `/{en|ar}/admin…`;
 * - `/{en|ar}/admin/mfa…` is refused, because verifying must not bounce back
 *   into the verification screens.
 */
export function safeAdminNext(raw: unknown, locale: string): string {
  const fallback = adminHome(locale)
  if (typeof raw !== 'string') return fallback
  const value = raw.trim()
  if (!value || value.length > 300) return fallback
  if (!value.startsWith('/') || value.startsWith('//')) return fallback
  if (value.includes('\\') || value.includes('#')) return fallback
  if (/[\s\u0000-\u001f\u007f]/.test(value)) return fallback

  let url: URL
  try {
    url = new URL(value, 'http://admin.invalid')
  } catch {
    return fallback
  }
  if (url.origin !== 'http://admin.invalid') return fallback

  const match = /^\/(en|ar)\/admin(\/.*)?$/.exec(url.pathname)
  if (!match) return fallback
  if (match[2] && /^\/mfa(?:\/|$)/.test(match[2])) return fallback

  return `${url.pathname}${url.search}`
}

/**
 * Six digits, spaces and hyphens tolerated because authenticator apps display
 * codes in groups. Anything else is rejected before a network call.
 */
export function parseTotpCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const digits = raw.replace(/[\s-]/g, '')
  return /^\d{6}$/.test(digits) ? digits : null
}
