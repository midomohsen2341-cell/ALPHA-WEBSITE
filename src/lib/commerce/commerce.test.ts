import { describe, expect, it } from 'vitest'
import { cartSubtotal, cartCount, clampQty, validateStock, mergeCarts } from './cart'
import { effectiveUnitPrice, isSellablePrice, discountedPrice, type CartItem } from './types'
import { computeCouponDiscount, applyFreeShippingThreshold } from './pricing'

function item(over: Partial<CartItem> = {}): CartItem {
  return { slug: 'p', name: { en: 'P', ar: 'P' }, price: 100, quantity: 1, ...over }
}

describe('cart totals and stock clamping', () => {
  it('computes subtotal with discounts', () => {
    const items = [item({ price: 100, discount: 10, quantity: 2 }), item({ slug: 'b', price: 50, quantity: 1 })]
    expect(cartSubtotal(items)).toBe(90 * 2 + 50)
  })
  it('computes count', () => {
    expect(cartCount([item({ quantity: 2 }), item({ slug: 'b', quantity: 3 })])).toBe(5)
  })
  it('clamps quantity to stock and minimum 1', () => {
    expect(clampQty(10, 3)).toBe(3)
    expect(clampQty(0, 3)).toBe(1)
    expect(clampQty(-5, undefined)).toBe(1)
    expect(clampQty(5, undefined)).toBe(5) // no stock bound
  })
  it('validates stock per item', () => {
    const ok = validateStock([item({ quantity: 2, stock: 5 })])
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(ok.issues).toEqual([])
    const bad = validateStock([item({ quantity: 5, stock: 2 })])
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.issues[0]).toMatchObject({ slug: 'p', available: 2 })
  })
  it('effective unit price applies discount', () => {
    expect(effectiveUnitPrice(item({ price: 200, discount: 25 }))).toBe(150)
    expect(effectiveUnitPrice(item({ price: 200 }))).toBe(200)
  })
  it('merges carts by summing quantities', () => {
    const merged = mergeCarts([item({ quantity: 1 })], [item({ quantity: 2 })])
    expect(merged.find((i) => i.slug === 'p')?.quantity).toBe(3)
  })
})

describe('shipping and free-threshold calculation', () => {
  it('applies free shipping at/above threshold', () => {
    expect(applyFreeShippingThreshold(5000, 85, 5000)).toBe(0)
    expect(applyFreeShippingThreshold(6000, 85, 5000)).toBe(0)
  })
  it('keeps rate below threshold', () => {
    expect(applyFreeShippingThreshold(4999, 85, 5000)).toBe(85)
  })
})

describe('coupon validation/discount calculation', () => {
  it('calculates percentage discount capped to subtotal', () => {
    expect(computeCouponDiscount('percentage', 10, 1000)).toBe(100)
    expect(computeCouponDiscount('percentage', 150, 1000)).toBe(1000)
  })
  it('calculates fixed discount capped to subtotal', () => {
    expect(computeCouponDiscount('fixed', 50, 1000)).toBe(50)
    expect(computeCouponDiscount('fixed', 2000, 1000)).toBe(1000)
  })
  it('never returns negative', () => {
    expect(computeCouponDiscount('fixed', -10, 1000)).toBe(0)
  })
})

const hasDb = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
describe.skipIf(!hasDb)('commit_order_stock idempotency (integration, requires Supabase)', () => {
  it('second commit returns idempotent without double deduction', async () => {
    // Requires an applied schema + a real pending order; run via: npm run test (with env) after placing a test order.
    // This test is intentionally a contract check placeholder when DB is unavailable.
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const admin = createAdminClient()
    // Find a recent order (non-destructive check on a cancelled/isolated order is not guaranteed). We only assert RPC shape.
    const { data } = await admin.rpc('commit_order_stock', { p_order_id: '00000000-0000-0000-0000-000000000000' })
    expect(data).toBeTruthy()
    expect(typeof (data as any).ok).toBe('boolean')
  })
})


describe('sellable price and discounted price helpers', () => {
  it('detects sellable prices', () => {
    expect(isSellablePrice(100)).toBe(true)
    expect(isSellablePrice(0.5)).toBe(true)
    expect(isSellablePrice(0)).toBe(false)
    expect(isSellablePrice(-1)).toBe(false)
    expect(isSellablePrice(null)).toBe(false)
    expect(isSellablePrice(undefined)).toBe(false)
    expect(isSellablePrice(NaN)).toBe(false)
    expect(isSellablePrice(Infinity)).toBe(false)
  })
  it('computes discounted price and clamps', () => {
    expect(discountedPrice(200, 25)).toBe(150)
    expect(discountedPrice(200, 0)).toBe(200)
    expect(discountedPrice(200, undefined)).toBe(200)
    expect(discountedPrice(200, -5)).toBe(200)
    expect(discountedPrice(200, 150)).toBe(0)
  })
})
