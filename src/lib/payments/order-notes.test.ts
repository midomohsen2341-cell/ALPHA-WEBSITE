import { describe, expect, it } from 'vitest'
import { ORDER_NOTES_MAX_LENGTH, appendOrderNote } from './order-notes'

describe('appendOrderNote', () => {
  it('keeps earlier notes and adds the flag on a new line', () => {
    expect(appendOrderNote('Customer asked for a later delivery', 'manual_review:paymob_refund tx=1')).toBe(
      'Customer asked for a later delivery\nmanual_review:paymob_refund tx=1',
    )
  })

  it('writes the flag when there are no notes yet', () => {
    expect(appendOrderNote(null, 'stock_commit_failed:no_stock:manual_review')).toBe(
      'stock_commit_failed:no_stock:manual_review',
    )
    expect(appendOrderNote('', 'stock_confirmed_late:reservation_already_released')).toBe(
      'stock_confirmed_late:reservation_already_released',
    )
    expect(appendOrderNote('   \n\n ', 'manual_review:paymob_void tx=2')).toBe('manual_review:paymob_void tx=2')
  })

  it('never duplicates the same flag on a re-delivery', () => {
    const once = appendOrderNote('first note', 'manual_review:amount_mismatch callback_cents=1 order_cents=2 tx=3')
    const twice = appendOrderNote(once, 'manual_review:amount_mismatch callback_cents=1 order_cents=2 tx=3')
    expect(twice).toBe(once)
    expect(twice.split('manual_review:').length).toBe(2)
  })

  it('still records a different flag for the same order', () => {
    const first = appendOrderNote('note', 'manual_review:paymob_void tx=1')
    const second = appendOrderNote(first, 'manual_review:paymob_refund refunded_amount_cents=500 tx=1')
    expect(second.split('\n')).toEqual(['note', 'manual_review:paymob_void tx=1', 'manual_review:paymob_refund refunded_amount_cents=500 tx=1'])
  })

  it('caps the total length by dropping the oldest lines, keeping the new flag', () => {
    const old = 'a'.repeat(60)
    const existing = [old, old, old, old].join('\n')
    const note = 'manual_review:paymob_capture tx=9'
    const result = appendOrderNote(existing, note, 150)

    expect(result.length).toBeLessThanOrEqual(150)
    expect(result.endsWith(note)).toBe(true)
    // Only as many old lines as fit are kept — the four originals cannot all survive.
    expect(result.split('\n').filter((line) => line === old)).toHaveLength(1)
  })

  it('truncates a single note longer than the limit', () => {
    const result = appendOrderNote(null, 'x'.repeat(ORDER_NOTES_MAX_LENGTH + 50))
    expect(result).toHaveLength(ORDER_NOTES_MAX_LENGTH)
  })

  it('leaves untouched notes alone when the flag is empty', () => {
    expect(appendOrderNote('kept note', '   ')).toBe('kept note')
    expect(appendOrderNote(null, '')).toBe('')
  })
})
