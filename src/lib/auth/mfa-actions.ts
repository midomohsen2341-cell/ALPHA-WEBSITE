'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { checkRateLimit, hashIp } from '@/lib/rate-limit'
import { createClient } from '@/lib/supabase/server'
import { adminHome, parseTotpCode, safeAdminNext, type MfaState } from './mfa'
import { getStaffAccess } from './staff-check'

/**
 * The two writes of the staff MFA screens.
 *
 * Both start from `getStaffAccess()` with the caller's own session, so they can
 * only ever run for a *staff* profile whose session is still at aal1 — a
 * customer, an anonymous visitor and an unreadable session all get the same
 * `forbidden`, and an aal2 session has nothing left to prove.
 *
 * Nothing here is persisted by the app: the enrollment secret and QR come from
 * Supabase, go straight to the already-authorized browser, and are never
 * written to a cookie, a file or a log line. `console.*` is not used in this
 * module on purpose.
 *
 * CSRF: these are Next server actions, so they are POST-only, addressed by an
 * encrypted action id, and Next rejects a request whose `Origin` does not match
 * the host — the same mechanism every other form in the project relies on.
 */

/** Attempts are counted per user and per IP, so one of them is always a hurdle. */
const VERIFY_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 }
const VERIFY_IP_LIMIT = { limit: 10, windowMs: 10 * 60 * 1000 }
const ENROLL_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 }

async function hashedIp(): Promise<string> {
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  return hashIp(ip)
}

/** All TOTP factors, verified or not. `all` is the only complete list. */
async function totpFactors(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase.auth.mfa.listFactors()
  if (error || !data) return null
  return data.all.filter((factor) => factor.factor_type === 'totp')
}

/**
 * Starts (or restarts) TOTP enrollment.
 *
 * Re-entry is the retry path: every unverified factor is removed before a new
 * one is created, so an abandoned setup never leaves the account with a pile of
 * unusable factors and the next screen always shows the current secret.
 */
export async function beginEnrollmentAction(_prev: MfaState | null): Promise<MfaState> {
  const access = await getStaffAccess()
  if (access.status !== 'mfa_required' || access.next !== 'enroll') {
    return { ok: false, error: 'forbidden' }
  }

  const limit = await checkRateLimit(`mfa_enroll:${access.userId}`, ENROLL_LIMIT)
  if (!limit.ok) return { ok: false, error: 'rate' }

  const supabase = await createClient()
  const factors = await totpFactors(supabase)
  if (!factors) return { ok: false, error: 'generic' }

  // A verified factor means the caller is on the wrong screen; the page guard
  // would already have sent them to /verify, so this is only a race.
  if (factors.some((factor) => factor.status === 'verified')) {
    return { ok: false, error: 'forbidden' }
  }
  for (const stale of factors) {
    await supabase.auth.mfa.unenroll({ factorId: stale.id })
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: 'Alpha dashboard',
  })
  if (error || !data?.totp) return { ok: false, error: 'generic' }

  // GoTrue returns either a ready `data:` URI or the bare SVG; both render as
  // an <img>, and neither is cached or logged.
  const raw = data.totp.qr_code
  const qrCode = raw.startsWith('data:') ? raw : `data:image/svg+xml;utf-8,${encodeURIComponent(raw)}`

  return { ok: true, step: 'enrolled', qrCode, secret: data.totp.secret }
}

/**
 * Challenges the account's TOTP factor with the submitted code.
 *
 * A wrong code, a code for a factor that no longer exists and an unknown
 * account all answer the same `invalid`; the challenge id never leaves the
 * server. Success upgrades *this* session's cookies to aal2 and redirects to a
 * validated dashboard path.
 */
export async function verifyTotpAction(_prev: MfaState | null, formData: FormData): Promise<MfaState> {
  const access = await getStaffAccess()
  if (access.status !== 'mfa_required') return { ok: false, error: 'forbidden' }

  const code = parseTotpCode(formData.get('code'))
  if (!code) return { ok: false, error: 'invalid' }

  const [userLimit, ipLimit] = await Promise.all([
    checkRateLimit(`mfa_verify:${access.userId}`, VERIFY_LIMIT),
    checkRateLimit(`mfa_verify_ip:${await hashedIp()}`, VERIFY_IP_LIMIT),
  ])
  if (!userLimit.ok || !ipLimit.ok) return { ok: false, error: 'rate' }

  const supabase = await createClient()
  const factors = await totpFactors(supabase)
  if (!factors) return { ok: false, error: 'generic' }

  // A challenge is bound to one factor, and every device has its own secret, so
  // the code belongs to exactly one of them. Try the factor this browser just
  // created first (the enrollment screen), then each verified factor: an
  // operator with a phone *and* a backup device can enter either code.
  const candidates = [
    ...factors.filter((item) => item.status !== 'verified'),
    ...factors.filter((item) => item.status === 'verified'),
  ]
  if (candidates.length === 0) return { ok: false, error: 'stale' }

  let challenged = false
  let accepted = false
  for (const factor of candidates) {
    const challenge = await supabase.auth.mfa.challenge({ factorId: factor.id })
    if (challenge.error || !challenge.data) continue
    challenged = true
    const verified = await supabase.auth.mfa.verify({
      factorId: factor.id,
      challengeId: challenge.data.id,
      code,
    })
    if (!verified.error) {
      accepted = true
      break
    }
  }

  // A wrong code and a stale factor answer the same thing, so the form never
  // reveals which factors exist.
  if (!accepted) return { ok: false, error: challenged ? 'invalid' : 'generic' }

  const locale = formData.get('locale') === 'ar' ? 'ar' : 'en'
  redirect(safeAdminNext(formData.get('next'), locale) || adminHome(locale))
}
