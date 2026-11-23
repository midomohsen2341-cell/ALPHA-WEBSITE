import { describe, expect, it } from 'vitest'
import {
  RESERVATION_TTL_MS,
  applyMovement,
  checkReserve,
  computeAvailable,
  planConfirm,
  reservationExpired,
  reservationExpiresAt,
  reservationState,
} from './ledger'

const level = (onHand: number, reserved = 0) => ({ onHand, reserved })

describe('reservation lifecycle', () => {
  it('holds units without removing them', () => {
    const held = applyMovement(level(5), 'reserve', 2)
    expect(held.ok).toBe(true)
    if (!held.ok) return
    expect(held.level).toEqual({ onHand: 5, reserved: 2 })
    expect(computeAvailable(held.level)).toBe(3)
  })

  it('cannot reserve the same unit twice', () => {
    const first = applyMovement(level(1), 'reserve', 1)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(computeAvailable(first.level)).toBe(0)
    expect(applyMovement(first.level, 'reserve', 1)).toEqual({ ok: false, error: 'insufficient_stock' })
  })

  it('releases a hold and rejects a second release', () => {
    const held = applyMovement(level(4), 'reserve', 4)
    if (!held.ok) throw new Error('reserve failed')
    const released = applyMovement(held.level, 'release', 4)
    expect(released).toMatchObject({ ok: true, level: { onHand: 4, reserved: 0 } })
    if (!released.ok) return
    expect(applyMovement(released.level, 'release', 4)).toEqual({ ok: false, error: 'insufficient_reserved' })
  })

  it('confirms a hold as a sale only when the release comes first', () => {
    const held = applyMovement(level(3), 'reserve', 2)
    if (!held.ok) throw new Error('reserve failed')
    const released = applyMovement(held.level, 'release', 2)
    if (!released.ok) throw new Error('release failed')
    const sold = applyMovement(released.level, 'sale', 2)
    expect(sold).toMatchObject({ ok: true, level: { onHand: 1, reserved: 0 } })
  })

  it('a sale with a live hold is refused when it would strand the reservation', () => {
    const held = applyMovement(level(2), 'reserve', 2)
    if (!held.ok) throw new Error('reserve failed')
    // Selling the reserved units without releasing them first is exactly the
    // double-spend the DB constraint forbids.
    expect(applyMovement(held.level, 'sale', 2)).toEqual({ ok: false, error: 'reserved_exceeds_on_hand' })
  })

  it('does not let on-demand orders reserve when nothing is free', () => {
    expect(applyMovement(level(0), 'reserve', 1)).toEqual({ ok: false, error: 'insufficient_stock' })
  })
})

describe('a released reservation is never silently re-reserved', () => {
  const sequence = (...types: ('reserve' | 'release' | 'sale')[]) => types.map((type) => ({ type }))

  it('reports the state from the last reserve/release/sale', () => {
    expect(reservationState([])).toBe('none')
    expect(reservationState(sequence('reserve'))).toBe('active')
    expect(reservationState(sequence('reserve', 'release'))).toBe('released')
    expect(reservationState(sequence('reserve', 'release', 'sale'))).toBe('committed')
  })

  it('refuses a reserve after a release (the old code answered ok)', () => {
    expect(checkReserve(sequence('reserve', 'release'))).toEqual({
      ok: false,
      error: 'reservation_already_released',
    })
  })

  it('refuses a reserve on a committed order', () => {
    expect(checkReserve(sequence('reserve', 'release', 'sale'))).toEqual({ ok: false, error: 'already_committed' })
  })

  it('still allows the first reserve and its replay while the hold is live', () => {
    expect(checkReserve([])).toEqual({ ok: true })
    expect(checkReserve(sequence('reserve'))).toEqual({ ok: true })
  })

  it('still cannot re-reserve a released order', () => {
    expect(checkReserve(sequence('reserve', 'release')).ok).toBe(false)
  })
})

describe('a payment can land after its hold was released', () => {
  const sequence = (...types: ('reserve' | 'release' | 'sale')[]) => types.map((type) => ({ type }))
  const released = sequence('reserve', 'release')

  it('sells free stock and flags the late confirmation', () => {
    // One unit was held, the hold was released, so nothing is reserved and the
    // unit is free again. The money is real: sell it, do not drop the order.
    expect(planConfirm(released, level(1), 1)).toEqual({ ok: true, mode: 'late_confirm' })
    expect(planConfirm([], level(5), 2)).toEqual({ ok: true, mode: 'late_confirm' })

    const sold = applyMovement(level(1), 'sale', 1)
    expect(sold).toMatchObject({ ok: true, level: { onHand: 0, reserved: 0 } })
    if (!sold.ok) return
    expect(sold.level.onHand).toBe(0)
    expect(sold.level.onHand).toBeGreaterThanOrEqual(0)
  })

  it('leaves a live hold on the ordinary path', () => {
    expect(planConfirm(sequence('reserve'), level(3), 2)).toEqual({ ok: true, mode: 'held' })
  })

  it('is a no-op for an order that is already sold', () => {
    expect(planConfirm(sequence('reserve', 'release', 'sale'), level(0), 1)).toEqual({
      ok: true,
      mode: 'idempotent',
    })
  })

  it('refuses the late confirmation when another order holds the stock', () => {
    // Order A's hold was released, but order B reserved every free unit before
    // the payment for A arrived. Selling A now is the oversell this refuses.
    const heldByAnother = applyMovement(level(3), 'reserve', 3)
    if (!heldByAnother.ok) throw new Error('reserve failed')
    expect(planConfirm(released, heldByAnother.level, 2)).toEqual({ ok: false, error: 'insufficient_stock' })

    // Available is 0, so on_hand never moves: no negative stock, no oversell.
    expect(applyMovement(heldByAnother.level, 'sale', 2)).toEqual({
      ok: false,
      error: 'reserved_exceeds_on_hand',
    })
    expect(heldByAnother.level).toEqual({ onHand: 3, reserved: 3 })
    expect(computeAvailable(heldByAnother.level)).toBe(0)
  })

  it('refuses when free stock is less than the order, and never oversells', () => {
    expect(planConfirm(released, level(5, 4), 2)).toEqual({ ok: false, error: 'insufficient_stock' })
    expect(applyMovement(level(5, 4), 'sale', 2)).toEqual({ ok: false, error: 'reserved_exceeds_on_hand' })
  })
})

describe('reservation TTL', () => {
  const createdAt = new Date('2026-11-20T10:00:00.000Z')

  it('is thirty minutes', () => {
    expect(RESERVATION_TTL_MS).toBe(30 * 60 * 1000)
  })

  it('expires exactly at the boundary', () => {
    expect(reservationExpired(createdAt, new Date('2026-11-20T10:29:59.999Z'))).toBe(false)
    expect(reservationExpired(createdAt, new Date('2026-11-20T10:30:00.000Z'))).toBe(true)
  })

  it('reports the expiry timestamp', () => {
    expect(reservationExpiresAt(createdAt).toISOString()).toBe('2026-11-20T10:30:00.000Z')
  })

  it('accepts an ISO string, which is what PostgREST returns', () => {
    expect(reservationExpired('2026-11-20T10:00:00.000Z', new Date('2026-11-20T10:45:00.000Z'))).toBe(true)
  })

  it('does not call an unparseable timestamp expired', () => {
    expect(reservationExpired('not-a-date', new Date())).toBe(false)
  })
})
