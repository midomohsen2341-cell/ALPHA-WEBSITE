/**
 * What a status change does to stock, decided without touching the database.
 *
 * Cancelling is the awkward one. A COD order is committed (stock already sold)
 * the moment it is placed, so `release_order_stock` answers `already_committed`
 * and the units used to stay sold forever. The decision is therefore:
 *
 *   ledger off ............................... nothing (legacy path, untouched)
 *   not committed yet ........................ release the hold
 *   committed, not shipped ................... return the units (`sale_return`),
 *                                             but only with a reason
 *   committed, shipped or delivered .......... keep them sold and say so loudly
 *
 * The outcome is a plan, not an effect: the server action executes it, so the
 * order of operations and the retry behaviour live in one readable place and
 * the rule itself is unit-testable.
 */

/** Statuses in which the parcel has left: units are sold for good. */
export const SHIPPED_ORDER_STATUSES = ['shipped', 'delivered'] as const

export type CancelStockPlan =
  | { action: 'none' }
  | { action: 'release' }
  | { action: 'return' }
  | { action: 'keep_shipped' }
  | { action: 'reason_required' }

export function isShippedOrder(status: string): boolean {
  return (SHIPPED_ORDER_STATUSES as readonly string[]).includes(status)
}

export function planCancelStock(input: {
  /** `INVENTORY_LEDGER`; when off, the action must behave exactly as before. */
  ledger: boolean
  stockCommitted: boolean
  /** Status *before* the change — `shipped`/`delivered` mean the units are gone. */
  currentStatus: string
  reason: string
}): CancelStockPlan {
  if (!input.ledger) return { action: 'none' }
  if (!input.stockCommitted) return { action: 'release' }
  if (isShippedOrder(input.currentStatus)) return { action: 'keep_shipped' }
  if (!(input.reason ?? '').trim()) return { action: 'reason_required' }
  return { action: 'return' }
}

/**
 * RPC answers that mean "there was nothing left to move", not "the ledger is
 * broken". They must not block a status change.
 */
export const BENIGN_STOCK_ERRORS = ['already_committed', 'already_released', 'not_committed'] as const

export function isBenignStockError(error: string | null | undefined): boolean {
  if (!error) return false
  return (BENIGN_STOCK_ERRORS as readonly string[]).includes(error.trim())
}

export type CancelStockOutcome = 'returned' | 'released' | 'kept_shipped' | 'nothing_to_do'

/** Translation key under `admin.form.messages` for a finished cancel. */
export function cancelStockMessage(outcome: CancelStockOutcome): string {
  switch (outcome) {
    case 'returned':
      return 'statusSavedStockReturned'
    case 'released':
      return 'statusSavedStockReleased'
    case 'kept_shipped':
      return 'statusSavedStockKept'
    default:
      return 'statusSavedStockNothing'
  }
}

/** Translation key under `admin.form.warnings`, or null when there is none. */
export function cancelStockWarning(outcome: CancelStockOutcome): string | null {
  return outcome === 'kept_shipped' ? 'stockKeptAfterShipping' : null
}
