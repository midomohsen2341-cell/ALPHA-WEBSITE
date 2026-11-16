import { cache } from 'react'
import { createClient } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'

/** Fallback used when Supabase is not configured or the row is missing. */
export const DEFAULT_FREE_SHIPPING_THRESHOLD = 5000

/** Used when the settings row has no low-stock value. */
export const DEFAULT_LOW_STOCK_THRESHOLD = 5

type CommerceSettings = {
  freeShippingThreshold: number
  lowStockThreshold: number
}

function positiveNumber(raw: unknown, fallback: number): number {
  const value = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/**
 * The `settings.commerce` row, deduped per request.
 *
 * Read with a cookie-less client: the row is public under RLS, and reaching for
 * `cookies()` in the shared layout would opt every statically generated page into
 * dynamic rendering (production then fails with DYNAMIC_SERVER_USAGE).
 * Falls back to the defaults on any read failure so a page never blocks on it.
 */
export const getCommerceSettings = cache(async (): Promise<CommerceSettings> => {
  const fallback = {
    freeShippingThreshold: DEFAULT_FREE_SHIPPING_THRESHOLD,
    lowStockThreshold: DEFAULT_LOW_STOCK_THRESHOLD,
  }
  if (!isSupabaseConfigured()) return fallback
  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data } = await supabase.from('settings').select('value').eq('key', 'commerce').maybeSingle()
    const row = (data?.value ?? null) as Record<string, unknown> | null
    return {
      freeShippingThreshold: positiveNumber(row?.freeShippingThreshold, DEFAULT_FREE_SHIPPING_THRESHOLD),
      lowStockThreshold: positiveNumber(row?.lowStockThreshold, DEFAULT_LOW_STOCK_THRESHOLD),
    }
  } catch {
    return fallback
  }
})

/** Free-shipping threshold used by the cart and checkout summaries. */
export const getFreeShippingThreshold = cache(async (): Promise<number> => {
  return (await getCommerceSettings()).freeShippingThreshold
})

/** Stock level at or below which the product page shows a low-stock badge. */
export const getLowStockThreshold = cache(async (): Promise<number> => {
  return (await getCommerceSettings()).lowStockThreshold
})
