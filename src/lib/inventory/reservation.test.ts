import { describe, expect, it } from 'vitest'
import {
  RESERVATION_TTL_MS,
  applyMovement,
  computeAvailable,
  reservationExpired,
  reservationExpiresAt,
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
