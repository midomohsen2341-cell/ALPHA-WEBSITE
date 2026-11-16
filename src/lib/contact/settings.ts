import { cache } from 'react'
import { createClient } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'
import { site } from '@/lib/site'

/**
 * Contact details used by interactive chrome.
 *
 * The owner edits these in `public.settings` under the key `contact`
 * (`{ email, phone, whatsapp }`). Reads are cookie-less because `settings` is
 * public under RLS and the layout must stay statically renderable. A missing
 * row or value falls back to the documented project defaults in `site.ts`, so
 * the number is never hard-coded at the call site.
 */
export type ContactSettings = {
  /** Raw stored form, e.g. `01203361381`; normalise before building a link. */
  whatsapp: string
  phone: string
  email: string
}

export const getContactSettings = cache(async (): Promise<ContactSettings> => {
  const fallback: ContactSettings = {
    whatsapp: site.whatsapp,
    phone: site.phone,
    email: site.email,
  }
  if (!isSupabaseConfigured()) return fallback
  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase.from('settings').select('value').eq('key', 'contact').maybeSingle()
    if (error || !data) return fallback
    const row = (data.value ?? {}) as Record<string, unknown>
    const pick = (key: keyof ContactSettings) => {
      const value = row[key]
      return typeof value === 'string' && value.trim() ? value.trim() : fallback[key]
    }
    return { whatsapp: pick('whatsapp'), phone: pick('phone'), email: pick('email') }
  } catch {
    return fallback
  }
})
