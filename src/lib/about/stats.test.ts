import { describe, expect, it } from 'vitest'
import { hasConfiguredStats, resolveConfiguredStats } from './stats'

describe('hasConfiguredStats', () => {
  it('is false when nothing is configured (seed values stay unpublished)', () => {
    expect(hasConfiguredStats(undefined)).toBe(false)
    expect(hasConfiguredStats(null)).toBe(false)
    expect(hasConfiguredStats({})).toBe(false)
    expect(hasConfiguredStats({ stats: [] })).toBe(false)
    expect(hasConfiguredStats([])).toBe(false)
  })

  it('is false when entries exist but carry no usable number or label', () => {
    expect(hasConfiguredStats({ stats: [{ key: 'a', value: 0, label: { en: 'A', ar: 'A' } }] })).toBe(false)
    expect(hasConfiguredStats({ stats: [{ key: 'a', value: -4, label: { en: 'A', ar: 'A' } }] })).toBe(false)
    expect(hasConfiguredStats({ stats: [{ key: 'a', value: 12 }] })).toBe(false)
    expect(hasConfiguredStats({ stats: [{ key: 'a', value: 12, label: {} }] })).toBe(false)
    expect(hasConfiguredStats({ stats: ['850'] })).toBe(false)
  })

  it('is true once the owner saves a real number with a label', () => {
    expect(
      hasConfiguredStats({
        stats: [{ key: 'installations', value: 850, suffix: '+', label: { en: 'Systems installed', ar: 'نظام' } }],
      }),
    ).toBe(true)
  })
})

describe('resolveConfiguredStats', () => {
  it('accepts both the { stats: [] } wrapper and a bare array', () => {
    const entry = { key: 'brands', value: 30, label: { en: 'Brand partners', ar: 'علامة' } }
    expect(resolveConfiguredStats({ stats: [entry] })).toHaveLength(1)
    expect(resolveConfiguredStats([entry])).toHaveLength(1)
  })

  it('keeps usable entries and drops invalid ones', () => {
    const stats = resolveConfiguredStats({
      stats: [
        { key: 'a', value: 4, suffix: '+', label: { en: 'A', ar: 'أ' } },
        { key: 'b', value: 0, label: { en: 'B', ar: 'ب' } },
        { key: 'c', value: 3 },
      ],
    })
    expect(stats).toEqual([{ key: 'a', value: 4, suffix: '+', label: { en: 'A', ar: 'أ' } }])
  })

  it('fills a missing language from the other one', () => {
    const [stat] = resolveConfiguredStats([{ value: 9, label: { ar: 'مدينة' } }])
    expect(stat.label).toEqual({ en: 'مدينة', ar: 'مدينة' })
    expect(stat.key).toBe('stat-1')
    expect(stat.suffix).toBe('')
  })
})
