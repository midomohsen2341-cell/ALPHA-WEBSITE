import { cache } from 'react'
import { createClient } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'
import type { LegalRow } from './content'

/**
 * Public reads for the legal pages.
 *
 * `pages` is public under RLS for `status = 'published'`, so every read uses a
 * cookie-less anon client: no session, no `cookies()`, and the pages stay
 * static/ISR. Note the real column set — `pages` has id, slug, title, body,
 * status, seo, created_at, updated_at, and **no** `description` column; the
 * summary lives inside `body.description`.
 */
function anonClient() {
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

const PAGE_COLUMNS = 'slug,title,body,updated_at,status'

export const getLegalPageRow = cache(async (dbSlug: string): Promise<LegalRow | null> => {
  if (!isSupabaseConfigured() || !dbSlug) return null
  try {
    const { data, error } = await anonClient()
      .from('pages')
      .select(PAGE_COLUMNS)
      .eq('slug', dbSlug)
      .eq('status', 'published')
      .maybeSingle()
    if (error || !data) return null
    const row = data as { slug: string; title: unknown; body: unknown; updated_at: string | null }
    return { slug: row.slug, title: row.title, body: row.body, updated_at: row.updated_at }
  } catch {
    return null
  }
})

/** Raw `settings` rows used for figures; missing rows stay undefined. */
export const getLegalSettingsRaw = cache(
  async (): Promise<{ commerce: unknown; legal: unknown }> => {
    if (!isSupabaseConfigured()) return { commerce: undefined, legal: undefined }
    try {
      const { data, error } = await anonClient()
        .from('settings')
        .select('key,value')
        .in('key', ['commerce', 'legal'])
      if (error || !Array.isArray(data)) return { commerce: undefined, legal: undefined }
      const rows = data as { key: string; value: unknown }[]
      return {
        commerce: rows.find((row) => row.key === 'commerce')?.value,
        legal: rows.find((row) => row.key === 'legal')?.value,
      }
    } catch {
      return { commerce: undefined, legal: undefined }
    }
  },
)
