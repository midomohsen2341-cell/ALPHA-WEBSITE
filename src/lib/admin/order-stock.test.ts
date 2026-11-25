import { describe, expect, it } from 'vitest'
import {
  BENIGN_STOCK_ERRORS,
  cancelStockMessage,
  cancelStockWarning,
  isBenignStockError,
  isShippedOrder,
  planCancelStock,
} from './order-stock'

const base = { ledger: true, stockCommitted: true, currentStatus: 'confirmed', reason: 'customer changed their mind' }

describe('planCancelStock', () => {
  it('returns the units when a committed order has not shipped', () => {
    expect(planCancelStock(base)).toEqual({ action: 'return' })
  })

  it('returns the units from pending and processing too', () => {
    for (const currentStatus of ['pending', 'confirmed', 'processing']) {
      expect(planCancelStock({ ...base, currentStatus })).toEqual({ action: 'return' })
    }
  })

  it('reads the real status list: shipped and delivered keep the units', () => {
    for (const currentStatus of ['shipped', 'delivered']) {
      expect(planCancelStock({ ...base, currentStatus })).toEqual({ action: 'keep_shipped' })
    }
  })

  it('releases the hold of an unpaid (card) order', () => {
    expect(planCancelStock({ ...base, stockCommitted: false })).toEqual({ action: 'release' })
    // A shipped order that was never committed is still just a release.
    expect(planCancelStock({ ...base, stockCommitted: false, currentStatus: 'shipped' })).toEqual({ action: 'release' })
  })

  it('rejects a return without a reason, and only then', () => {
    for (const reason of ['', '   ', '\n\t']) {
      expect(planCancelStock({ ...base, reason })).toEqual({ action: 'reason_required' })
    }
    // A release and a shipped order never need one.
    expect(planCancelStock({ ...base, reason: '', stockCommitted: false })).toEqual({ action: 'release' })
    expect(planCancelStock({ ...base, reason: '', currentStatus: 'delivered' })).toEqual({ action: 'keep_shipped' })
  })

  it('does nothing when the ledger flag is off, whatever the order state', () => {
    for (const stockCommitted of [true, false]) {
      for (const currentStatus of ['pending', 'shipped', 'delivered']) {
        expect(planCancelStock({ ...base, ledger: false, stockCommitted, currentStatus })).toEqual({ action: 'none' })
      }
    }
  })

  it('treats a missing reason as empty rather than throwing', () => {
    expect(planCancelStock({ ...base, reason: undefined as unknown as string })).toEqual({ action: 'reason_required' })
    expect(planCancelStock({ ...base, reason: null as unknown as string })).toEqual({ action: 'reason_required' })
  })
})

describe('isShippedOrder', () => {
  it('is exactly shipped and delivered', () => {
    expect(isShippedOrder('shipped')).toBe(true)
    expect(isShippedOrder('delivered')).toBe(true)
    expect(isShippedOrder('confirmed')).toBe(false)
    expect(isShippedOrder('cancelled')).toBe(false)
    expect(isShippedOrder('refunded')).toBe(false)
  })
})

describe('isBenignStockError', () => {
  it('accepts only the three "nothing left to move" codes', () => {
    for (const code of BENIGN_STOCK_ERRORS) expect(isBenignStockError(code)).toBe(true)
    expect(isBenignStockError(' already_committed ')).toBe(true)
  })

  it('treats a real failure as a failure', () => {
    for (const code of ['insufficient_reserved', 'insufficient_on_hand', 'reserved_exceeds_on_hand', '', null, undefined]) {
      expect(isBenignStockError(code)).toBe(false)
    }
  })
})

describe('cancel result keys', () => {
  it('maps every outcome to a message key', () => {
    expect(cancelStockMessage('returned')).toBe('statusSavedStockReturned')
    expect(cancelStockMessage('released')).toBe('statusSavedStockReleased')
    expect(cancelStockMessage('kept_shipped')).toBe('statusSavedStockKept')
    expect(cancelStockMessage('nothing_to_do')).toBe('statusSavedStockNothing')
  })

  it('warns only when the units stay sold', () => {
    expect(cancelStockWarning('kept_shipped')).toBe('stockKeptAfterShipping')
    for (const outcome of ['returned', 'released', 'nothing_to_do'] as const) {
      expect(cancelStockWarning(outcome)).toBeNull()
    }
  })
})
