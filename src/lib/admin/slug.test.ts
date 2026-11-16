import { describe, expect, it } from 'vitest'
import {
  SLUG_MAX,
  copySuffix,
  escapeLike,
  isValidSlug,
  nextCopySlug,
  toSlugBase,
} from './slug'

describe('copySuffix', () => {
  it('starts with copy, then counts from 2', () => {
    expect(copySuffix(1)).toBe('copy')
    expect(copySuffix(2)).toBe('copy-2')
    expect(copySuffix(10)).toBe('copy-10')
  })
})

describe('toSlugBase', () => {
  it('normalizes case, spacing and punctuation to the slug alphabet', () => {
    expect(toSlugBase('UPS 1500VA / Pro')).toBe('ups-1500va-pro')
    expect(toSlugBase('--Hello__World--')).toBe('hello-world')
    expect(toSlugBase('')).toBe('')
  })

  it('leaves no ASCII behind for Arabic input, so the caller falls back', () => {
    expect(toSlugBase('يو-بي-إس')).toBe('')
  })
})

describe('nextCopySlug', () => {
  it('appends -copy for the base case', () => {
    expect(nextCopySlug('ups-1500va', [])).toBe('ups-1500va-copy')
  })

  it('increments -copy-2, -copy-3 while those are taken', () => {
    expect(nextCopySlug('ups-1500va', ['ups-1500va-copy'])).toBe('ups-1500va-copy-2')
    expect(nextCopySlug('ups-1500va', ['ups-1500va-copy', 'ups-1500va-copy-2'])).toBe('ups-1500va-copy-3')
    expect(nextCopySlug('ups-1500va', ['UPS-1500VA-COPY'])).toBe('ups-1500va-copy-2')
  })

  it('ignores unrelated slugs and stays within the length limit', () => {
    expect(nextCopySlug('ups-1500va', ['other-product'])).toBe('ups-1500va-copy')
    const long = 'a'.repeat(SLUG_MAX)
    const slug = nextCopySlug(long, [])!
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX)
    expect(isValidSlug(slug)).toBe(true)
  })

  it('falls back to product-copy when the base has no ASCII left', () => {
    expect(nextCopySlug('يو-بي-إس', [])).toBe('product-copy')
    expect(nextCopySlug('يو-بي-إس', ['product-copy'])).toBe('product-copy-2')
  })

  it('gives up after 1000 taken candidates instead of guessing', () => {
    const sourceSlug = 'ups'
    const taken = new Set<string>()
    for (let attempt = 1; attempt <= 1000; attempt += 1) taken.add(nextCopySlug(sourceSlug, taken)!)
    expect(nextCopySlug(sourceSlug, taken)).toBeNull()
  })
})

describe('escapeLike', () => {
  it('escapes the PostgREST wildcards', () => {
    expect(escapeLike('a%b_c\\d')).toBe('a\\%b\\_c\\\\d')
  })
})

describe('isValidSlug', () => {
  it('accepts generated slugs and rejects the invalid shapes', () => {
    expect(isValidSlug('ups-1500va-copy-2')).toBe(true)
    expect(isValidSlug('Ups Copy')).toBe(false)
    expect(isValidSlug('-lead')).toBe(false)
    expect(isValidSlug('double--dash')).toBe(false)
    expect(isValidSlug('a'.repeat(SLUG_MAX + 1))).toBe(false)
  })
})
