import { describe, expect, it } from 'vitest'
import { isWishlisted, mergeWishlists, parseWishlist, toggleWishlistItem, type WishlistItem } from './logic'

const item = (slug: string, price = 100): WishlistItem => ({
  slug,
  name: { en: slug, ar: slug },
  price,
})

describe('toggleWishlistItem', () => {
  it('adds a product that is not saved', () => {
    expect(toggleWishlistItem([], item('a'))).toEqual([item('a')])
  })

  it('removes a product that is already saved', () => {
    expect(toggleWishlistItem([item('a'), item('b')], item('a'))).toEqual([item('b')])
  })
})

describe('isWishlisted', () => {
  it('matches by slug only', () => {
    expect(isWishlisted([item('a')], 'a')).toBe(true)
    expect(isWishlisted([item('a')], 'b')).toBe(false)
  })
})

describe('mergeWishlists', () => {
  it('unions guest and account lists without duplicates', () => {
    const merged = mergeWishlists([item('a'), item('b')], [item('b'), item('c')])
    expect(merged.map((entry) => entry.slug)).toEqual(['a', 'b', 'c'])
  })

  it('is idempotent: merging the result again changes nothing', () => {
    const guest = [item('a')]
    const account = [item('a'), item('c')]
    const once = mergeWishlists(guest, account)
    const twice = mergeWishlists(once, account)
    expect(twice).toEqual(once)
  })

  it('keeps the guest copy when both sides hold the same slug', () => {
    const merged = mergeWishlists([item('a', 11)], [item('a', 99)])
    expect(merged).toEqual([item('a', 11)])
  })
})

describe('parseWishlist', () => {
  it('accepts a valid stored list', () => {
    expect(parseWishlist([{ slug: 'a', name: { en: 'A', ar: 'أ' }, price: 5 }])).toEqual([
      { slug: 'a', name: { en: 'A', ar: 'أ' }, price: 5, discount: undefined, image: undefined, sku: undefined, stock: undefined },
    ])
  })

  it('drops malformed rows and duplicates', () => {
    const parsed = parseWishlist([
      null,
      'text',
      { slug: 'a' },
      { slug: 'b', name: { en: 'B', ar: 'ب' }, price: 1 },
      { slug: 'b', name: { en: 'B', ar: 'ب' }, price: 2 },
    ])
    expect(parsed.map((entry) => entry.slug)).toEqual(['b'])
  })

  it('returns an empty list for non-array input', () => {
    expect(parseWishlist({})).toEqual([])
    expect(parseWishlist(undefined)).toEqual([])
  })
})
