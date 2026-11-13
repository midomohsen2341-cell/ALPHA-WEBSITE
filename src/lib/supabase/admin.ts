import 'server-only'

import { createClient } from '@supabase/supabase-js'
import { supabaseUrl } from './config'

/** Service-role client for seed scripts and admin operations. Bypasses RLS. Never expose to browser. */
// The service-role key is read here only — never from the shared config module.
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || ''

export function createAdminClient() {
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    throw new Error(
      'Supabase admin client requires NEXT_PUBLIC_SUPABASE_URL and the service-role key in .env.local',
    )
  }
  return createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
