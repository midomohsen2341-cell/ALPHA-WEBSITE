import { describe, expect, it } from 'vitest'
import { clampQuantity, DEFAULT_LOW_STOCK_THRESHOLD, stockState } from './stock'

describe('stockState', () => {
  it('treats an untracked stock as requestable rather than sold out', () => {
    expect(stockState(undefined)).toEqual({ status: 'unknown', available: true, maxQuantity: 99 })
    expect(stockState(null)).toEqual({ status: 'unknown', available: true, maxQuantity: 99 })
  })

  it('reports zero units as out of stock', () => {
    const state = stockState(0)
    expect(state.status).toBe('out')
    expect(state.available).toBe(false)
    expect(state.maxQuantity).toBe(1)
  })

  it('flags quantities at or below the threshold as low', () => {
    expect(stockState(1).status).toBe('low')
    expect(stockState(DEFAULT_LOW_STOCK_THRESHOLD).status).toBe('low')
    expect(stockState(DEFAULT_LOW_STOCK_THRESHOLD + 1).status).toBe('in')
  })

  it('honours a custom threshold from settings', () => {
    expect(stockState(9, 10).status).toBe('low')
    expect(stockState(11, 10).status).toBe('in')
    expect(stockState(3, 0).status).toBe('low')
  })

  it('caps the picker at the units on hand', () => {
    expect(stockState(3).maxQuantity).toBe(3)
    expect(stockState(250).maxQuantity).toBe(99)
    expect(stockState(-4).status).toBe('out')
  })
})

describe('clampQuantity', () => {
  it('keeps the quantity inside 1..max', () => {
    expect(clampQuantity(0, 5)).toBe(1)
    expect(clampQuantity(3, 5)).toBe(3)
    expect(clampQuantity(9, 5)).toBe(5)
    expect(clampQuantity(Number.NaN, 5)).toBe(1)
    expect(clampQuantity(2.7, 5)).toBe(2)
  })

  it('never returns less than one', () => {
    expect(clampQuantity(4, 0)).toBe(1)
  })
})
