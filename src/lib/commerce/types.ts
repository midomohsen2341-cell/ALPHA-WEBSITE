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
