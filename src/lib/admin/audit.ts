import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { StaffSession } from './auth'

export type AuditEntry = {
  action: string
  targetTable: string
  targetId?: string | null
  summary?: string | null
  before?: unknown
  after?: unknown
}

/**
 * Appends an entry to `public.admin_audit_log` using the staff member's own
 * session, so the RLS insert policy (`is_staff()` + `actor_id = auth.uid()`)
 * is the real gate.
 *
 * The table arrives with migration `20260501000006_admin_dashboard.sql`. Until
 * that migration is applied the insert fails, and this function degrades to a
 * structured server log line instead of breaking the staff operation. It never
 * logs credentials, tokens or full customer records.
 */
export async function logAdminAction(session: StaffSession, entry: AuditEntry): Promise<boolean> {
  try {
    const supabase = await createClient()
    const { error } = await supabase.from('admin_audit_log').insert({
      actor_id: session.userId,
      actor_email: session.email,
      actor_role: session.role,
      action: entry.action,
      target_table: entry.targetTable,
      target_id: entry.targetId ?? null,
      summary: entry.summary ?? null,
      before: (entry.before ?? null) as never,
      after: (entry.after ?? null) as never,
    })
    if (error) {
      console.warn('[admin-audit] insert failed:', error.message, {
        action: entry.action,
        table: entry.targetTable,
        id: entry.targetId,
      })
      return false
    }
    return true
  } catch (error) {
    console.warn('[admin-audit] unavailable:', (error as Error).message)
    return false
  }
}

/** True when the audit table exists and is readable by this staff member. */
export async function auditLogAvailable(): Promise<boolean> {
  try {
    const supabase = await createClient()
    const { error } = await supabase.from('admin_audit_log').select('id').limit(1)
    return !error
  } catch {
    return false
  }
}
