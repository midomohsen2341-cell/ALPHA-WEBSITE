import { describe, expect, it } from 'vitest'
import { formatFigure, legalFigureItems, positiveNumberOrNull, resolveLegalFigures } from './figures'

describe('positiveNumberOrNull', () => {
  it('accepts positive finite numbers and numeric strings', () => {
    expect(positiveNumberOrNull(5000)).toBe(5000)
    expect(positiveNumberOrNull('14')).toBe(14)
    expect(positiveNumberOrNull(2.5)).toBe(2.5)
  })

  it('rejects zero, negatives, NaN, booleans and nullish values', () => {
    expect(positiveNumberOrNull(0)).toBeNull()
    expect(positiveNumberOrNull(-3)).toBeNull()
    expect(positiveNumberOrNull(Number.NaN)).toBeNull()
    expect(positiveNumberOrNull(Number.POSITIVE_INFINITY)).toBeNull()
    expect(positiveNumberOrNull(true)).toBeNull()
    expect(positiveNumberOrNull('')).toBeNull()
    expect(positiveNumberOrNull('abc')).toBeNull()
    expect(positiveNumberOrNull(null)).toBeNull()
    expect(positiveNumberOrNull(undefined)).toBeNull()
  })
})

describe('resolveLegalFigures', () => {
  it('returns nulls when the owner has configured nothing', () => {
    expect(resolveLegalFigures({})).toEqual({
      freeShippingThreshold: null,
      returnWindowDays: null,
      warrantyMonths: null,
    })
    expect(resolveLegalFigures({ commerce: {}, legal: null })).toEqual({
      freeShippingThreshold: null,
      returnWindowDays: null,
      warrantyMonths: null,
    })
  })

  it('reads the real commerce row shape', () => {
    const figures = resolveLegalFigures({ commerce: { currency: 'EGP', freeShippingThreshold: 5000 } })
    expect(figures.freeShippingThreshold).toBe(5000)
    expect(figures.returnWindowDays).toBeNull()
  })

  it('reads the legal row, including snake_case aliases', () => {
    const figures = resolveLegalFigures({
      legal: { return_window_days: 14, warranty_months: '12', free_shipping_threshold: 3000 },
    })
    expect(figures).toEqual({ freeShippingThreshold: 3000, returnWindowDays: 14, warrantyMonths: 12 })
  })

  it('ignores zero and junk values rather than showing them', () => {
    const figures = resolveLegalFigures({ legal: { returnWindowDays: 0, warrantyMonths: 'soon' } })
    expect(figures.returnWindowDays).toBeNull()
    expect(figures.warrantyMonths).toBeNull()
  })

  it('prefers the commerce row for the shipping threshold', () => {
    const figures = resolveLegalFigures({
      commerce: { freeShippingThreshold: 5000 },
      legal: { freeShippingThreshold: 1000 },
    })
    expect(figures.freeShippingThreshold).toBe(5000)
  })
})

describe('legalFigureItems', () => {
  it('lists only configured figures, in order', () => {
    expect(legalFigureItems({ freeShippingThreshold: null, returnWindowDays: null, warrantyMonths: null })).toEqual([])
    expect(
      legalFigureItems({ freeShippingThreshold: 5000, returnWindowDays: null, warrantyMonths: 12 }),
    ).toEqual([
      { key: 'freeShipping', value: 5000 },
      { key: 'warranty', value: 12 },
    ])
  })

  it('formats values with Latin digits and grouping in both locales', () => {
    expect(formatFigure(5000)).toBe('5,000')
    expect(formatFigure(12)).toBe('12')
  })
})
