/** Supabase env vars. Missing values mean "not configured" - data layer falls back to mock. */
/** Shared (client-safe) config only: the service-role key must never live here. */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || ''
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || ''

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey)
}

export function requireSupabaseEnv(): { url: string; anonKey: string } {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local',
    )
  }
  return { url: supabaseUrl, anonKey: supabaseAnonKey }
}
