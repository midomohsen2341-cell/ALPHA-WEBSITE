import type { LocalizedText } from '@/lib/catalog'

export type CartItem = {
  slug: string
  name: LocalizedText
  price: number // base/indicative price (EGP)
  discount?: number // percent
  quantity: number
  image?: string
  sku?: string
  stock?: number
}

export type AppliedCoupon = {
  code: string
  discountType: 'percentage' | 'fixed'
  value: number
  discountAmount: number
}

export type ShippingQuote = {
  governorate: string
  city: string
  rate: number
  estimatedDaysMin: number
  estimatedDaysMax: number
  freeApplied: boolean
}

export type OrderDraft = {
  items: CartItem[]
  subtotal: number
  discountAmount: number
  shippingCost: number
  total: number
  couponCode?: string
}

export function effectiveUnitPrice(item: Pick<CartItem, 'price' | 'discount'>): number {
  const d = item.discount && item.discount > 0 ? item.discount : 0
  return Math.max(0, item.price * (1 - d / 100))
}


export function isSellablePrice(price: unknown): price is number {
  return typeof price === 'number' && Number.isFinite(price) && price > 0
}

/** Effective price from a base price and optional discount percent (0-100). */
export function discountedPrice(price: number, discountPercent?: number | null): number {
  const pct = typeof discountPercent === 'number' && discountPercent > 0 ? discountPercent : 0
  return Math.max(0, price * (1 - pct / 100))
}
