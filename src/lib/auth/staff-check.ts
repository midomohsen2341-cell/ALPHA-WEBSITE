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
 * `mfa` means it is staff but the session never proved a second factor.
 */
export type ForbiddenReason = 'role' | 'mfa'

export type StaffAccess =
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
 * cannot reach staff-only data, and that deleting the factor immediately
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

    // Staff without a verified second factor are treated exactly like
    // non-staff: no dashboard, no export, no server action, no staff invoice.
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
