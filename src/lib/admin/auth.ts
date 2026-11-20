import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { isStaffRole, STAFF_ROLES, type StaffRole } from './roles'

export { STAFF_ROLES, can, isStaffRole, type StaffRole } from './roles'

export type StaffSession = {
  userId: string
  email: string | null
  name: string | null
  role: StaffRole
}

/**
 * Why a signed-in visitor was refused. `role` means the profile is not staff;
 * `mfa` means it is staff but the session never proved a second factor.
 */
export type ForbiddenReason = 'role' | 'mfa'

export type AdminAccess =
  | { status: 'ok'; session: StaffSession }
  | { status: 'anonymous' }
  | { status: 'forbidden'; email: string | null; reason: ForbiddenReason }
  | { status: 'unconfigured' }

/**
 * A staff session must also hold a second factor.
 *
 * Supabase reports the level of the *current session token*: `aal1` is a
 * password-only session, `aal2` means a verified TOTP factor was presented.
 * Reading it from the token (not from a profile column) means a stolen password
 * cannot open the dashboard, and that deleting the factor immediately
 * downgrades the session instead of leaving a flag behind.
 *
 * Fail closed: if the level cannot be read, the session is not elevated.
 */
async function hasSecondFactor(supabase: Awaited<ReturnType<typeof createClient>>): Promise<boolean> {
  try {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (error) return false
    return data?.currentLevel === 'aal2'
  } catch {
    return false
  }
}

/**
 * Reads the signed-in user and their role from `profiles`.
 *
 * The role is read with the user's own session: the RLS policy
 * `profiles_select_own_or_staff` allows reading your own row, so this never
 * needs the service-role key. Absence of a row (or a `customer` role) means
 * "not staff".
 */
export async function getAdminAccess(): Promise<AdminAccess> {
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

    // Staff without a verified second factor are treated exactly like
    // non-staff: no dashboard, no export, no server action.
    if (!(await hasSecondFactor(supabase))) {
      return { status: 'forbidden', email: auth.user.email ?? null, reason: 'mfa' }
    }

    return {
      status: 'ok',
      session: {
        userId: auth.user.id,
        email: auth.user.email ?? null,
        name: (profile?.full_name as string | null) ?? null,
        role,
      },
    }
  } catch {
    return { status: 'anonymous' }
  }
}

export type Authorized = { ok: true; session: StaffSession } | { ok: false; error: 'anonymous' | 'forbidden' | 'unconfigured' }

/**
 * Server-side authorization for a mutation. Never trust the layout guard: every
 * action calls this again with the roles it actually permits.
 */
export async function authorize(allowed: readonly StaffRole[] = STAFF_ROLES): Promise<Authorized> {
  const access = await getAdminAccess()
  if (access.status !== 'ok') return { ok: false, error: access.status }
  if (!allowed.includes(access.session.role)) return { ok: false, error: 'forbidden' }
  return { ok: true, session: access.session }
}
