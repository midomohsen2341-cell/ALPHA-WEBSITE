import { cache } from 'react'
import { createClient } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'
import { resolveConfiguredStats, type AboutStat } from './stats'

/** Settings key the owner fills to turn the About stats section on. */
export const ABOUT_STATS_KEY = 'about_stats'

/**
 * Owner-configured About statistics, empty unless real numbers are saved.
 * Cookie-less anon read: `settings` is public under RLS and the page must stay
 * statically renderable.
 */
export const getAboutStats = cache(async (): Promise<AboutStat[]> => {
  if (!isSupabaseConfigured()) return []
  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase
      .from('settings')
      .select('value')
      .eq('key', ABOUT_STATS_KEY)
      .maybeSingle()
    if (error || !data) return []
    return resolveConfiguredStats(data.value)
  } catch {
    return []
  }
})
