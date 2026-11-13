import { createServerClient } from '@supabase/ssr'
import { type NextRequest, NextResponse } from 'next/server'
import { supabaseAnonKey, supabaseUrl } from './config'

/**
 * Refreshes the Supabase auth session and syncs cookies on the response.
 * Call this from Next.js middleware (combined with next-intl routing).
 */
export async function updateSession(request: NextRequest, response: NextResponse) {
  if (!supabaseUrl || !supabaseAnonKey) return response

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })

  // IMPORTANT: do not remove - refreshes session if expired
  await supabase.auth.getUser()
  return response
}
