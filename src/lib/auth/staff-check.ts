import 'server-only'

import { isStaffRole, type StaffRole } from '@/lib/admin/roles'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'

/**
 * The one place that answers "is this request a staff request?".
 *
 * It lives outside `lib/admin` because storefront code needs the same answer:
 * the public invoice page lets staff print any order, and it must not import
 * the dashboard's authorization module to ask. The dashboard keeps its own
 * `getAdminAccess()`/`authorize()` wrappers over this function, so the role
 * vocabulary and capability matrix are unchanged.
 */

export type StaffSession = {
  userId: string
  email: string | null
  name: string | null
  role: StaffRole
}

/**
 * Why a signed-in visitor was refused. `role` means the profile is not staff;
 * `mfa` means it *is* staff but the session's assurance level could not be read,
 * so the gate cannot even tell whether a factor exists. Neither is a step the
 * visitor can complete on the page they asked for.
 */
export type ForbiddenReason = 'role' | 'mfa'

/** The screen a staff session at aal1 has to finish before the dashboard. */
export type StaffMfaStep = 'enroll' | 'verify'

export type StaffAccess =
  | { status: 'ok'; session: StaffSession }
  | { status: 'anonymous' }
  /** Staff, password-only session, and nothing is broken — finish MFA here. */
  | { status: 'mfa_required'; userId: string; email: string | null; next: StaffMfaStep }
  | { status: 'forbidden'; email: string | null; reason: ForbiddenReason }
  | { status: 'unconfigured' }

/**
 * What Supabase reports about the *current session token*.
 *
 * `currentLevel` is the level that was actually proved (`aal1` = password only,
 * `aal2` = a verified TOTP factor was presented in this session).
 * `nextLevel` is the highest level the account is eligible for, which is
 * Supabase's way of saying whether a verified factor exists at all.
 *
 * Both are read from the token, not from a profile column, so a stolen password
 * cannot reach staff-only data and deleting the factor immediately downgrades
 * every existing session instead of leaving a flag behind.
 */
type Assurance =
  | { known: true; current: string | null; next: string | null }
  | { known: false }

async function readAssurance(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Assurance> {
  try {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (error || !data) return { known: false }
    return { known: true, current: data.currentLevel ?? null, next: data.nextLevel ?? null }
  } catch {
    return { known: false }
  }
}

/**
 * Reads the signed-in user and their role from `profiles`.
 *
 * The role is read with the user's own session: the RLS policy
 * `profiles_select_own_or_staff` allows reading your own row, so this never
 * needs the service-role key. Absence of a row (or a `customer` role) means
 * "not staff".
 *
 * The decision table, in order, is:
 *
 * | profile role | assurance read | current | next  | result        |
 * | ------------ | -------------- | ------- | ----- | ------------- |
 * | customer/none| not asked      | —       | —     | forbidden/role|
 * | staff        | error / null   | —       | —     | forbidden/mfa |
 * | staff        | ok             | aal2    | any   | ok            |
 * | staff        | ok             | aal1    | aal2  | mfa: verify   |
 * | staff        | ok             | aal1    | aal1  | mfa: enroll   |
 * | staff        | ok             | other   | any   | forbidden/mfa |
 */
export async function getStaffAccess(): Promise<StaffAccess> {
  if (!isSupabaseConfigured()) return { status: 'unconfigured' }
  try {
    const supabase = await createClient()
    const { data: auth } = await supabase.auth.getUser()
    if (!auth.user) return { status: 'anonymous' }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role,full_name')
      .eq('id', auth.user.id)
      .maybeSingle()

    const role = profile?.role
    if (!isStaffRole(role)) return { status: 'forbidden', email: auth.user.email ?? null, reason: 'role' }

    const assurance = await readAssurance(supabase)
    const email = auth.user.email ?? null

    // Staff without a verified second factor never get a session object: no
    // dashboard, no export, no server action, no staff invoice. The two
    // "finish MFA" answers exist only so the app can point at the screen that
    // completes the sign-in; they carry no role, no name and no data access.
    if (!assurance.known || !assurance.current) {
      return { status: 'forbidden', email, reason: 'mfa' }
    }

    if (assurance.current === 'aal2') {
      return {
        status: 'ok',
        session: {
          userId: auth.user.id,
          email,
          name: (profile?.full_name as string | null) ?? null,
          role,
        },
      }
    }

    if (assurance.current !== 'aal1') {
      // Anything other than the two levels Supabase documents is refused
      // rather than guessed at.
      return { status: 'forbidden', email, reason: 'mfa' }
    }

    if (assurance.next === 'aal2') {
      return { status: 'mfa_required', userId: auth.user.id, email, next: 'verify' }
    }

    if (assurance.next === 'aal1') {
      // No verified factor exists yet, so a challenge has nothing to check.
      return { status: 'mfa_required', userId: auth.user.id, email, next: 'enroll' }
    }

    return { status: 'forbidden', email, reason: 'mfa' }
  } catch {
    return { status: 'anonymous' }
  }
}
