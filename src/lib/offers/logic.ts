import type { Product } from '@/lib/catalog'
import { isSellablePrice } from '@/lib/commerce/types'

/**
 * Offer rules for the public offers page.
 *
 * Everything here is derived from what the catalogue and the `coupons` table
 * actually contain: no offer, percentage or code is ever invented. A coupon is
 * only public while it is active, unexpired and still has redemptions left.
 */

export type CouponDiscountType = 'percentage' | 'fixed'

export type PublicCoupon = {
  code: string
  discountType: CouponDiscountType
  value: number
  /** 0 means no minimum. */
  minOrder: number
  /** ISO date (YYYY-MM-DD) or null when the coupon never expires. */
  expiresAt: string | null
  /** Redemptions left, or null when unlimited. */
  remaining: number | null
}

/** Shape of a row read from `public.coupons` (snake_case). */
export type CouponRow = {
  code?: string | null
  discount_type?: string | null
  value?: number | string | null
  min_order?: number | string | null
  expires_at?: string | null
  usage_limit?: number | null
  used_count?: number | null
  is_active?: boolean | null
}

/** Discount percentage as a 0-100 number; 0 when the product is not marked down. */
export function discountPercent(product: Pick<Product, 'discount'>): number {
  const value = product.discount
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return Math.min(100, value)
}

/** Products currently marked down, biggest discount first. Quote-only rows are ignored. */
export function discountedProducts(products: Product[]): Product[] {
  return products
    .filter((product) => discountPercent(product) > 0 && isSellablePrice(product.price))
    .sort((a, b) => discountPercent(b) - discountPercent(a))
}

/** Maps one coupon row to the public shape, or null when it must not be shown. */
export function toPublicCoupon(row: CouponRow, now: Date = new Date()): PublicCoupon | null {
  const code = (row.code ?? '').trim().toUpperCase()
  if (!code) return null
  if (row.is_active === false) return null

  const type = row.discount_type
  if (type !== 'percentage' && type !== 'fixed') return null

  const value = Number(row.value)
  if (!Number.isFinite(value) || value <= 0) return null
  if (type === 'percentage' && value > 100) return null

  let expiresAt: string | null = null
  if (row.expires_at) {
    const expires = new Date(row.expires_at).getTime()
    if (!Number.isFinite(expires) || expires <= now.getTime()) return null
    expiresAt = new Date(expires).toISOString().slice(0, 10)
  }

  const limit = row.usage_limit == null ? null : Number(row.usage_limit)
  const used = Number(row.used_count ?? 0)
  if (limit !== null && Number.isFinite(limit) && used >= limit) return null

  const minOrder = Number(row.min_order ?? 0)
  return {
    code,
    discountType: type,
    value,
    minOrder: Number.isFinite(minOrder) && minOrder > 0 ? minOrder : 0,
    expiresAt,
    remaining: limit !== null && Number.isFinite(limit) ? Math.max(0, limit - used) : null,
  }
}

/** Public coupons from raw rows: unusable ones dropped, duplicates and ordering normalised. */
export function publicCoupons(rows: CouponRow[], now: Date = new Date()): PublicCoupon[] {
  const seen = new Set<string>()
  const coupons: PublicCoupon[] = []
  for (const row of rows) {
    const coupon = toPublicCoupon(row, now)
    if (!coupon || seen.has(coupon.code)) continue
    seen.add(coupon.code)
    coupons.push(coupon)
  }
  return coupons.sort((a, b) => a.code.localeCompare(b.code))
}
