import 'server-only'

import { getStaffAccess, type StaffAccess, type StaffSession } from '@/lib/auth/staff-check'
import { STAFF_ROLES, type StaffRole } from './roles'

export { STAFF_ROLES, can, isStaffRole, type StaffRole } from './roles'
export type { ForbiddenReason, StaffMfaStep, StaffSession } from '@/lib/auth/staff-check'

/**
 * The dashboard's name for the shared staff check. The reading itself lives in
 * `lib/auth/staff-check.ts`, because storefront code (the invoice page) needs
 * the same answer without depending on the dashboard module.
 */
export type AdminAccess = StaffAccess

export async function getAdminAccess(): Promise<AdminAccess> {
  return getStaffAccess()
}

export type Authorized = { ok: true; session: StaffSession } | { ok: false; error: 'anonymous' | 'forbidden' | 'unconfigured' }

/**
 * Server-side authorization for a mutation. Never trust the layout guard: every
 * action calls this again with the roles it actually permits.
 *
 * `mfa_required` is a refusal here. The two MFA screens are the only places
 * that accept a password-only session, and they do their own work through
 * Supabase rather than through a dashboard action, so no mutation can ever be
 * reached while a staff session is still at aal1.
 */
export async function authorize(allowed: readonly StaffRole[] = STAFF_ROLES): Promise<Authorized> {
  const access = await getAdminAccess()
  if (access.status === 'mfa_required') return { ok: false, error: 'forbidden' }
  if (access.status !== 'ok') return { ok: false, error: access.status }
  if (!allowed.includes(access.session.role)) return { ok: false, error: 'forbidden' }
  return { ok: true, session: access.session }
}
