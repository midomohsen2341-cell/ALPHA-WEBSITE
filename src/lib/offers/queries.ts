import { createAdminClient } from '@/lib/supabase/admin'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { publicCoupons, type CouponRow, type PublicCoupon } from './logic'

/**
 * Coupons that are safe to show on the public offers page.
 *
 * `coupons` is readable by staff only, so the page reads it through the
 * service-role client on the server and returns just the display fields —
 * nothing about usage history or identities leaves this module.
 * Never returns more than the active, unexpired, non-exhausted codes.
 */
export async function getPublicCoupons(): Promise<PublicCoupon[]> {
  if (!isSupabaseConfigured()) return []
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return []
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('coupons')
      .select('code,discount_type,value,min_order,expires_at,usage_limit,used_count,is_active')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(24)
    if (error || !Array.isArray(data)) return []
    return publicCoupons(data as CouponRow[])
  } catch {
    return []
  }
}
