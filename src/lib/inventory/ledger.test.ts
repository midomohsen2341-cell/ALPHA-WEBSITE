import { describe, expect, it } from 'vitest'
import {
  MOVEMENT_TYPES,
  applyMovement,
  cacheFromLevels,
  computeAvailable,
  isLowStock,
  roundQuantity,
  signForType,
  validateQuantity,
  type MovementType,
} from './ledger'

const level = (onHand: number, reserved = 0) => ({ onHand, reserved })

describe('computeAvailable', () => {
  it('subtracts reservations from on-hand', () => {
    expect(computeAvailable(level(10, 3))).toBe(7)
    expect(computeAvailable(level(0, 0))).toBe(0)
  })

  it('never reports a negative number, even from a bad row', () => {
    expect(computeAvailable(level(2, 5))).toBe(0)
  })

  it('keeps three decimals', () => {
    expect(computeAvailable(level(1.5, 0.25))).toBe(1.25)
  })
})

describe('signForType', () => {
  it('adds for receipts, returns, opening and adjustments', () => {
    for (const type of ['purchase_receipt', 'sale_return', 'opening_balance', 'adjustment'] as MovementType[]) {
      expect(signForType(type)).toBe(1)
    }
  })

  it('removes for a sale or damage', () => {
    expect(signForType('sale')).toBe(-1)
    expect(signForType('damage')).toBe(-1)
  })

  it('does not touch on-hand for reserve/release', () => {
    expect(signForType('reserve')).toBe(0)
    expect(signForType('release')).toBe(0)
  })
})

describe('validateQuantity', () => {
  it('rejects zero and non-finite quantities', () => {
    expect(validateQuantity('sale', 0)).toEqual({ ok: false, error: 'quantity_required' })
    expect(validateQuantity('sale', Number.NaN)).toEqual({ ok: false, error: 'invalid_quantity' })
  })

  it('rejects a negative sale, receipt or reserve', () => {
    for (const type of ['sale', 'purchase_receipt', 'reserve', 'release'] as MovementType[]) {
      expect(validateQuantity(type, -1)).toEqual({ ok: false, error: 'quantity_must_be_positive' })
    }
  })

  it('allows a negative adjustment, because its sign is the correction', () => {
    expect(validateQuantity('adjustment', -3)).toEqual({ ok: true, quantity: -3 })
  })

  it('rounds to the column precision', () => {
    expect(validateQuantity('sale', 1.23456)).toEqual({ ok: true, quantity: 1.235 })
  })
})

describe('applyMovement', () => {
  it('moves reservations without touching on-hand', () => {
    const reserved = applyMovement(level(10), 'reserve', 4)
    expect(reserved).toMatchObject({ ok: true, level: { onHand: 10, reserved: 4 } })
    if (!reserved.ok) return
    const released = applyMovement(reserved.level, 'release', 4)
    expect(released).toMatchObject({ ok: true, level: { onHand: 10, reserved: 0 } })
  })

  it('refuses to reserve more than is available', () => {
    expect(applyMovement(level(3, 2), 'reserve', 2)).toEqual({ ok: false, error: 'insufficient_stock' })
  })

  it('refuses to release more than is reserved', () => {
    expect(applyMovement(level(5, 1), 'release', 2)).toEqual({ ok: false, error: 'insufficient_reserved' })
  })

  it('refuses a sale that would take on-hand below zero', () => {
    expect(applyMovement(level(2), 'sale', 3)).toEqual({ ok: false, error: 'insufficient_on_hand' })
  })

  it('refuses a sale that would leave reserved above on-hand', () => {
    expect(applyMovement(level(5, 4), 'sale', 2)).toEqual({ ok: false, error: 'reserved_exceeds_on_hand' })
  })

  it('accepts a sale that exactly empties the shelf', () => {
    expect(applyMovement(level(3), 'sale', 3)).toMatchObject({ ok: true, level: { onHand: 0, reserved: 0 } })
  })

  it('applies an adjustment in either direction', () => {
    expect(applyMovement(level(5), 'adjustment', -2)).toMatchObject({ ok: true, level: { onHand: 3 } })
    expect(applyMovement(level(5), 'adjustment', 2)).toMatchObject({ ok: true, level: { onHand: 7 } })
  })

  it('rejects an unknown type instead of silently doing nothing', () => {
    expect(applyMovement(level(5), 'teleport' as MovementType, 1)).toEqual({
      ok: false,
      error: 'unsupported_movement_type',
    })
  })

  it('keeps reserved <= on_hand for every accepted movement', () => {
    let current = level(20, 0)
    const sequence: [MovementType, number][] = [
      ['opening_balance', 20],
      ['reserve', 5],
      ['release', 2],
      ['sale', 3],
      ['sale_return', 1],
      ['damage', 1],
      ['adjustment', -4],
    ]
    for (const [type, quantity] of sequence) {
      const result = applyMovement(current, type, quantity)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      current = result.level
      expect(current.reserved).toBeLessThanOrEqual(current.onHand)
      expect(current.onHand).toBeGreaterThanOrEqual(0)
      expect(current.reserved).toBeGreaterThanOrEqual(0)
    }
    expect(MOVEMENT_TYPES).toContain('opening_balance')
  })
})

describe('cacheFromLevels', () => {
  it('sums available units across warehouses and floors the result', () => {
    expect(cacheFromLevels([level(3), level(2, 1)])).toBe(4)
    expect(cacheFromLevels([level(1.9), level(0.5)])).toBe(2)
  })

  it('is zero for a missing level list', () => {
    expect(cacheFromLevels([])).toBe(0)
  })
})

describe('isLowStock', () => {
  it('uses the configured threshold, not a hard-coded five', () => {
    expect(isLowStock(12, 15)).toBe(true)
    expect(isLowStock(16, 15)).toBe(false)
    expect(isLowStock(0, 15)).toBe(true)
  })

  it('is false for an unknown count', () => {
    expect(isLowStock(null, 5)).toBe(false)
    expect(isLowStock(undefined, 5)).toBe(false)
  })
})

describe('roundQuantity', () => {
  it('rounds to the three decimals the column stores', () => {
    expect(roundQuantity(1.23456)).toBe(1.235)
    expect(roundQuantity(1.2344)).toBe(1.234)
  })

  it('rounds negatives to the nearest step, not away from zero', () => {
    // -1.0005 is stored as slightly less than half a step, so it rounds down.
    expect(roundQuantity(-1.0005)).toBe(-1)
    expect(roundQuantity(-1.0006)).toBe(-1.001)
  })
})
