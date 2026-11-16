export function applyFreeShippingThreshold(subtotal: number, rate: number, freeThreshold: number): number {
  return subtotal >= freeThreshold ? 0 : rate
}

export function computeCouponDiscount(
  discountType: 'percentage' | 'fixed',
  value: number,
  subtotal: number,
): number {
  const raw = discountType === 'percentage' ? (subtotal * value) / 100 : value
  return Math.min(Math.max(0, raw), Math.max(0, subtotal))
}
