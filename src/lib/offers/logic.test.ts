import { describe, expect, it } from 'vitest'
import type { Product } from '@/lib/catalog'
import { discountPercent, discountedProducts, publicCoupons, toPublicCoupon } from './logic'

const product = (slug: string, price: number, discount?: number): Product => ({
  slug,
  category: 'ups',
  name: { en: slug, ar: slug },
  summary: { en: '', ar: '' },
  specs: [],
  price,
  discount,
})

const now = new Date('2026-11-14T12:00:00.000Z')

describe('discountPercent', () => {
  it('reads a positive discount', () => {
    expect(discountPercent({ discount: 15 })).toBe(15)
  })

  it('treats missing, zero, negative and non-finite values as no discount', () => {
    expect(discountPercent({})).toBe(0)
    expect(discountPercent({ discount: 0 })).toBe(0)
    expect(discountPercent({ discount: -5 })).toBe(0)
    expect(discountPercent({ discount: Number.NaN })).toBe(0)
  })

  it('caps at 100', () => {
    expect(discountPercent({ discount: 140 })).toBe(100)
  })
})

describe('discountedProducts', () => {
  it('keeps only marked-down, sellable products', () => {
    const list = [product('a', 100, 10), product('b', 100), product('c', 0, 20)]
    expect(discountedProducts(list).map((p) => p.slug)).toEqual(['a'])
  })

  it('sorts by the largest discount first', () => {
    const list = [product('small', 500, 5), product('big', 500, 30), product('mid', 500, 12)]
    expect(discountedProducts(list).map((p) => p.slug)).toEqual(['big', 'mid', 'small'])
  })

  it('returns an empty list when nothing is on offer', () => {
    expect(discountedProducts([product('a', 100), product('b', 200)])).toEqual([])
  })
})

describe('toPublicCoupon', () => {
  const row = {
    code: ' save10 ',
    discount_type: 'percentage',
    value: '10.00',
    min_order: '500',
    expires_at: '2026-12-31T00:00:00.000Z',
    usage_limit: 100,
    used_count: 40,
    is_active: true,
  }

  it('normalises a usable coupon', () => {
    expect(toPublicCoupon(row, now)).toEqual({
      code: 'SAVE10',
      discountType: 'percentage',
      value: 10,
      minOrder: 500,
      expiresAt: '2026-12-31',
      remaining: 60,
    })
  })

  it('hides inactive, expired, exhausted and malformed coupons', () => {
    expect(toPublicCoupon({ ...row, is_active: false }, now)).toBeNull()
    expect(toPublicCoupon({ ...row, expires_at: '2026-11-01T00:00:00.000Z' }, now)).toBeNull()
    expect(toPublicCoupon({ ...row, used_count: 100 }, now)).toBeNull()
    expect(toPublicCoupon({ ...row, value: 0 }, now)).toBeNull()
    expect(toPublicCoupon({ ...row, discount_type: 'bogus' }, now)).toBeNull()
    expect(toPublicCoupon({ ...row, code: '   ' }, now)).toBeNull()
  })

  it('rejects percentages above 100 but allows any fixed value', () => {
    expect(toPublicCoupon({ ...row, value: 120 }, now)).toBeNull()
    expect(toPublicCoupon({ ...row, discount_type: 'fixed', value: 120 }, now)?.value).toBe(120)
  })

  it('reports unlimited coupons with no remaining count and no expiry', () => {
    const coupon = toPublicCoupon(
      { code: 'OPEN', discount_type: 'fixed', value: 250, expires_at: null, usage_limit: null },
      now,
    )
    expect(coupon).toEqual({
      code: 'OPEN',
      discountType: 'fixed',
      value: 250,
      minOrder: 0,
      expiresAt: null,
      remaining: null,
    })
  })
})

describe('publicCoupons', () => {
  it('drops unusable rows, removes duplicates and sorts by code', () => {
    const rows = [
      { code: 'B', discount_type: 'fixed', value: 50, is_active: true },
      { code: 'A', discount_type: 'fixed', value: 50, is_active: true },
      { code: 'b', discount_type: 'fixed', value: 50, is_active: true },
      { code: 'C', discount_type: 'fixed', value: 50, is_active: false },
    ]
    expect(publicCoupons(rows, now).map((c) => c.code)).toEqual(['A', 'B'])
  })

  it('returns an empty list for no rows', () => {
    expect(publicCoupons([], now)).toEqual([])
  })
})
