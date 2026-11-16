import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'

/**
 * Cookie-less anon client for PUBLIC reads (catalogue, reviews, settings).
 *
 * Why this exists: `@/lib/supabase/server` wraps the client in `cookies()`, which
 * opts every route that reads the catalogue into dynamic rendering — the whole
 * storefront built as `ƒ` even though its data is public. Row Level Security is
 * identical for an anon client (only `status = 'published'` products are
 * readable), so public reads lose nothing by skipping the session cookie, and
 * pages can be prerendered or served from ISR again.
 *
 * Anything that needs the visitor's session (cart, orders, account, wishlist,
 * admin) must keep using `@/lib/supabase/server`.
 */
let cached: SupabaseClient | null = null

export function publicSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null
  if (!cached) {
    cached = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { 'x-client-info': 'alpha-eg-storefront' } },
    })
  }
  return cached
}
