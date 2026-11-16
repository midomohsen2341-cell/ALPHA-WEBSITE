/**
 * Role vocabulary and capability matrix for the dashboard.
 *
 * Kept free of server-only imports so the matrix can be unit tested; the
 * database policies in `supabase/migrations/20260501000001_rls_policies.sql`
 * enforce the same split (content = admin/editor, orders = staff).
 */
export const STAFF_ROLES = ['admin', 'editor', 'support'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]

export const ASSIGNABLE_ROLES = ['admin', 'editor', 'support', 'customer'] as const
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number]

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && (STAFF_ROLES as readonly string[]).includes(value)
}

export const can = {
  /** Catalogue, inventory, coupons, shipping rates and FAQs (RLS: can_manage_content). */
  manageCatalogue: (role: StaffRole) => role === 'admin' || role === 'editor',
  /** Store settings, staff roles, audit log. */
  manageSettings: (role: StaffRole) => role === 'admin',
  manageStaff: (role: StaffRole) => role === 'admin',
  viewAudit: (role: StaffRole) => role === 'admin',
  /** Order fulfilment and contact messages. */
  updateOrders: (role: StaffRole) => role === 'admin' || role === 'editor' || role === 'support',
  viewOrders: (role: StaffRole) => role === 'admin' || role === 'editor' || role === 'support',
  handleMessages: (role: StaffRole) => role === 'admin' || role === 'editor' || role === 'support',
} satisfies Record<string, (role: StaffRole) => boolean>
