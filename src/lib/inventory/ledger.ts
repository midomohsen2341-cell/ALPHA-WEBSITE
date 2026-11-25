/**
 * Pure inventory rules.
 *
 * This module mirrors `public.apply_stock_movement` line for line, so the same
 * decisions can be tested without a database and reused by the admin UI for
 * previews. The SQL function stays the only thing that writes: anything here is
 * a prediction, never a commit.
 *
 * Units are decimal (metres of cable, kilos), rounded to 3 places like the
 * `numeric(14,3)` columns. The public `products.stock` cache is an integer and
 * is derived with `cacheFromLevels` (floor), so a half unit never shows as a
 * whole one to a shopper.
 */

export const MOVEMENT_TYPES = [
  'opening_balance',
  'purchase_receipt',
  'sale',
  'sale_return',
  'adjustment',
  'damage',
  'reserve',
  'release',
] as const

export type MovementType = (typeof MOVEMENT_TYPES)[number]

export type StockLevel = {
  onHand: number
  reserved: number
}

export type MovementError =
  | 'invalid_quantity'
  | 'quantity_required'
  | 'quantity_must_be_positive'
  | 'unsupported_movement_type'
  | 'insufficient_stock'
  | 'insufficient_reserved'
  | 'insufficient_on_hand'
  | 'reserved_exceeds_on_hand'

export type MovementResult =
  | { ok: true; level: StockLevel; onHandDelta: number; reservedDelta: number }
  | { ok: false; error: MovementError }

/** Decimal precision used by every stock column. */
export function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000
}

/** Units a shopper can buy right now. Never negative. */
export function computeAvailable(level: StockLevel): number {
  return Math.max(0, roundQuantity(level.onHand - level.reserved))
}

/** `reserve`/`release` move the reservation only; nothing else touches it. */
export function affectsReserved(type: MovementType): boolean {
  return type === 'reserve' || type === 'release'
}

/**
 * Direction of a movement: `1` adds to on_hand, `-1` removes, `0` leaves it
 * alone. `adjustment` is the only type whose sign comes from the quantity.
 */
export function signForType(type: MovementType): 1 | 0 | -1 {
  switch (type) {
    case 'sale':
    case 'damage':
      return -1
    case 'opening_balance':
    case 'purchase_receipt':
    case 'sale_return':
    case 'adjustment':
      return 1
    case 'reserve':
    case 'release':
      return 0
    default:
      return 0
  }
}

export function validateQuantity(
  type: MovementType,
  quantity: number,
): { ok: true; quantity: number } | { ok: false; error: MovementError } {
  if (!Number.isFinite(quantity)) return { ok: false, error: 'invalid_quantity' }
  if (quantity === 0) return { ok: false, error: 'quantity_required' }
  if (type !== 'adjustment' && quantity < 0) return { ok: false, error: 'quantity_must_be_positive' }
  return { ok: true, quantity: roundQuantity(quantity) }
}

/**
 * The in-memory twin of `apply_stock_movement`: same guard rails, same order,
 * same error codes. Refuses anything the database would refuse.
 */
export function applyMovement(level: StockLevel, type: MovementType, quantity: number): MovementResult {
  if (!MOVEMENT_TYPES.includes(type)) return { ok: false, error: 'unsupported_movement_type' }

  const checked = validateQuantity(type, quantity)
  if (!checked.ok) return checked
  const qty = checked.quantity

  const onHand = roundQuantity(level.onHand)
  const reserved = roundQuantity(level.reserved)

  let onHandDelta = 0
  let reservedDelta = 0

  switch (type) {
    case 'reserve':
      reservedDelta = qty
      break
    case 'release':
      reservedDelta = -qty
      break
    case 'sale':
    case 'damage':
      onHandDelta = -qty
      break
    case 'opening_balance':
    case 'purchase_receipt':
    case 'sale_return':
      onHandDelta = qty
      break
    case 'adjustment':
      onHandDelta = qty
      break
  }

  if (reservedDelta > 0 && computeAvailable({ onHand, reserved }) < qty) {
    return { ok: false, error: 'insufficient_stock' }
  }
  if (reservedDelta < 0 && reserved < qty) {
    return { ok: false, error: 'insufficient_reserved' }
  }
  if (onHandDelta < 0 && onHand + onHandDelta < 0) {
    return { ok: false, error: 'insufficient_on_hand' }
  }
  if (onHandDelta < 0 && reserved > onHand + onHandDelta) {
    return { ok: false, error: 'reserved_exceeds_on_hand' }
  }

  return {
    ok: true,
    level: {
      onHand: roundQuantity(onHand + onHandDelta),
      reserved: roundQuantity(reserved + reservedDelta),
    },
    onHandDelta,
    reservedDelta,
  }
}

/** The order-level reservation as the ledger sees it, oldest movement first. */
export type ReservationState = 'none' | 'active' | 'released' | 'committed'

/**
 * Where an order's hold stands, from the movements recorded for that
 * (order, product) pair. Mirrors the guard added to `reserve_order_stock` in
 * migration 20261121000003: a reservation that was released cannot be reserved
 * again, and a committed order cannot be re-reserved at all.
 *
 * `movements` must be in the order they were written (the SQL orders by
 * `created_at`); the last reserve/release/sale wins.
 */
export function reservationState(movements: readonly { type: MovementType }[]): ReservationState {
  let state: ReservationState = 'none'
  for (const movement of movements) {
    if (movement.type === 'reserve') state = 'active'
    else if (movement.type === 'release') state = 'released'
    else if (movement.type === 'sale') state = 'committed'
  }
  return state
}

export type ReserveCheck =
  | { ok: true }
  | { ok: false; error: 'reservation_already_released' | 'already_committed' }

/** The refusals `reserve_order_stock` returns before it touches a level row. */
export function checkReserve(movements: readonly { type: MovementType }[]): ReserveCheck {
  const state = reservationState(movements)
  if (state === 'committed') return { ok: false, error: 'already_committed' }
  if (state === 'released') return { ok: false, error: 'reservation_already_released' }
  return { ok: true }
}

export type ConfirmPlan =
  | { ok: true; mode: 'idempotent' | 'held' | 'late_confirm' }
  | { ok: false; error: 'insufficient_stock' }

/**
 * What `confirm_order_stock` must do for one order line, mirroring migration
 * 20261121000005.
 *
 * A live hold is released and sold (`held`). An order that was already sold is
 * a no-op (`idempotent`). An order whose hold is gone — expired, cancelled, or
 * released by an earlier failed payment — is a legitimate late payment: it sells
 * only when free stock covers it (`late_confirm`), otherwise it is refused with
 * `insufficient_stock` and no movement is written.
 */
export function planConfirm(
  movements: readonly { type: MovementType }[],
  level: StockLevel,
  quantity: number,
): ConfirmPlan {
  const state = reservationState(movements)
  if (state === 'committed') return { ok: true, mode: 'idempotent' }
  if (state === 'active') return { ok: true, mode: 'held' }
  if (computeAvailable(level) < roundQuantity(quantity)) return { ok: false, error: 'insufficient_stock' }
  return { ok: true, mode: 'late_confirm' }
}

/** `products.stock`: the floor of available units across every warehouse. */
export function cacheFromLevels(levels: readonly StockLevel[]): number {
  const total = levels.reduce((sum, level) => sum + computeAvailable(level), 0)
  return Math.max(0, Math.floor(roundQuantity(total)))
}

/** True when the cached number is at or below the configured threshold. */
export function isLowStock(stock: number | null | undefined, threshold: number): boolean {
  if (typeof stock !== 'number' || !Number.isFinite(stock)) return false
  const limit = Number.isFinite(threshold) && threshold > 0 ? Math.floor(threshold) : 0
  return stock >= 0 && stock <= limit
}

/** An unpaid order holds its reservation for 30 minutes. */
export const RESERVATION_TTL_MS = 30 * 60 * 1000

export function reservationExpiresAt(createdAt: string | Date): Date {
  const created = createdAt instanceof Date ? createdAt : new Date(createdAt)
  return new Date(created.getTime() + RESERVATION_TTL_MS)
}

export function reservationExpired(createdAt: string | Date, now: Date = new Date()): boolean {
  const created = createdAt instanceof Date ? createdAt : new Date(createdAt)
  if (!Number.isFinite(created.getTime())) return false
  return now.getTime() >= created.getTime() + RESERVATION_TTL_MS
}
