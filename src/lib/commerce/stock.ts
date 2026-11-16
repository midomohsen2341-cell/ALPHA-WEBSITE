/**
 * Stock rules for the product page and the quantity picker.
 * The low-stock threshold comes from `settings.commerce.lowStockThreshold`
 * (see `@/lib/commerce/settings`); this module stays pure so the rules are
 * testable without a database.
 */

/** Used when the settings row has no `lowStockThreshold` value. */
export const DEFAULT_LOW_STOCK_THRESHOLD = 5

export type StockStatus = 'in' | 'low' | 'out' | 'unknown'

export type StockState = {
  status: StockStatus
  /** False only when the catalogue reports zero units. */
  available: boolean
  /** Upper bound for the quantity picker (1 when sold out). */
  maxQuantity: number
}

/**
 * `stock` is `undefined` when the catalogue does not track it (quote-only rows),
 * which must not read as "out of stock" — the product is still requestable.
 */
export function stockState(stock: number | null | undefined, threshold = DEFAULT_LOW_STOCK_THRESHOLD): StockState {
  if (typeof stock !== 'number' || !Number.isFinite(stock)) {
    return { status: 'unknown', available: true, maxQuantity: 99 }
  }
  const units = Math.max(0, Math.floor(stock))
  if (units === 0) return { status: 'out', available: false, maxQuantity: 1 }
  const limit = Number.isFinite(threshold) && threshold > 0 ? Math.floor(threshold) : DEFAULT_LOW_STOCK_THRESHOLD
  return {
    status: units <= limit ? 'low' : 'in',
    available: true,
    maxQuantity: Math.min(units, 99),
  }
}

/** Clamps a requested quantity into the range the stock allows. */
export function clampQuantity(requested: number, max: number): number {
  if (!Number.isFinite(requested)) return 1
  const ceiling = Math.max(1, Math.floor(max))
  return Math.min(ceiling, Math.max(1, Math.floor(requested)))
}
