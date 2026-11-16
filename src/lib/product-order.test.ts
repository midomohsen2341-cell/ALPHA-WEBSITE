import { describe, expect, it } from 'vitest'
import type { Product } from '@/lib/catalog'
import { compareDefault, isInStock, parseProductSort, sortForShowcase, sortProducts } from '@/lib/product-order'

function product(overrides: Partial<Product> & Pick<Product, 'slug'>): Product {
  const base: Product = {
    slug: 'base',
    category: 'surveillance',
    name: { en: overrides.slug, ar: overrides.slug },
    summary: { en: '', ar: '' },
    specs: [],
    price: 100,
    stock: 10,
    images: ['/public/products/x/1.jpg'],
  }
  return { ...base, ...overrides }
}

const slugs = (rows: Product[]) => rows.map((row) => row.slug)

describe('parseProductSort', () => {
  it('keeps every known option', () => {
    for (const sort of ['featured', 'new', 'price-asc', 'price-desc', 'name-asc', 'name-desc'] as const) {
      expect(parseProductSort(sort)).toBe(sort)
    }
  })

  it('falls back to the default for missing or tampered values', () => {
    expect(parseProductSort(undefined)).toBe('featured')
    expect(parseProductSort('')).toBe('featured')
    expect(parseProductSort('cheapest')).toBe('featured')
  })
})

describe('isInStock', () => {
  it('treats a missing counter as available (quote-only lines)', () => {
    expect(isInStock({ stock: undefined })).toBe(true)
  })

  it('counts zero and negative as out of stock', () => {
    expect(isInStock({ stock: 0 })).toBe(false)
    expect(isInStock({ stock: -3 })).toBe(false)
  })
})

describe('compareDefault', () => {
  it('puts in-stock products before out-of-stock ones', () => {
    const rows = [
      product({ slug: 'sold-out', stock: 0, isFeatured: true }),
      product({ slug: 'available', stock: 4, name: { en: 'Zeta', ar: 'زيتا' } }),
    ]
    expect(slugs([...rows].sort((a, b) => compareDefault(a, b)))).toEqual(['available', 'sold-out'])
  })

  it('then featured, then the newest row, then name', () => {
    const rows = [
      product({ slug: 'plain', name: { en: 'Alpha', ar: 'ألفا' } }),
      product({ slug: 'fresh', createdAt: '2026-05-01T00:00:00Z', name: { en: 'Zeta', ar: 'زيتا' } }),
      product({ slug: 'featured', isFeatured: true, createdAt: '2025-01-01T00:00:00Z', name: { en: 'Omega', ar: 'أوميغا' } }),
    ]
    // Featured wins even though its row is older; the plain and fresh rows are
    // both unfeatured, so the newer one comes first regardless of its name.
    expect(slugs([...rows].sort((a, b) => compareDefault(a, b)))).toEqual(['featured', 'fresh', 'plain'])
  })

  it('gives the same arrangement in English and Arabic', () => {
    // The old rule compared the displayed name, so Latin and Arabic collation
    // produced a different order for the same category. The default order is now
    // language-independent: only the labels change with the locale.
    const rows = [
      product({ slug: 'router', name: { en: 'Wireless Router', ar: 'موجه لاسلكي' } }),
      product({ slug: 'switch', name: { en: '24-Port Switch', ar: 'سويتش 24 منفذ' } }),
      product({ slug: 'ap', name: { en: 'Ceiling Access Point', ar: 'نقطة وصول' } }),
    ]
    const en = slugs(sortProducts(rows, 'featured', 'en'))
    const ar = slugs(sortProducts(rows, 'featured', 'ar'))
    expect(ar).toEqual(en)
    expect(en).toEqual(['switch', 'ap', 'router'])
  })

  it('is stable for identical names thanks to the slug tiebreak', () => {
    const a = product({ slug: 'b-product', name: { en: 'Same', ar: 'نفس' } })
    const b = product({ slug: 'a-product', name: { en: 'Same', ar: 'نفس' } })
    expect(compareDefault(a, b)).toBeGreaterThan(0)
    expect(compareDefault(b, a)).toBeLessThan(0)
  })

  it('is deterministic regardless of the input order', () => {
    const rows = [
      product({ slug: 'c', name: { en: 'Camera C', ar: 'كاميرا ج' }, stock: 3 }),
      product({ slug: 'a', name: { en: 'Camera A', ar: 'كاميرا أ' }, stock: 3 }),
      product({ slug: 'b', name: { en: 'Camera B', ar: 'كاميرا ب' }, stock: 0 }),
    ]
    const forward = slugs(sortForShowcase(rows))
    const backward = slugs(sortForShowcase([...rows].reverse()))
    expect(forward).toEqual(backward)
    expect(forward).toEqual(['a', 'c', 'b'])
  })
})

describe('sortProducts', () => {
  const rows = [
    product({ slug: 'mid', price: 200, name: { en: 'Beta', ar: 'ب' } }),
    product({ slug: 'cheap', price: 100, name: { en: 'Zeta', ar: 'ز' } }),
    product({ slug: 'pricey', price: 300, name: { en: 'Alpha', ar: 'أ' } }),
  ]

  it('sorts by price while keeping the options unchanged', () => {
    expect(slugs(sortProducts(rows, 'price-asc', 'en'))).toEqual(['cheap', 'mid', 'pricey'])
    expect(slugs(sortProducts(rows, 'price-desc', 'en'))).toEqual(['pricey', 'mid', 'cheap'])
  })

  it('sorts by name in both directions', () => {
    expect(slugs(sortProducts(rows, 'name-asc', 'en'))).toEqual(['pricey', 'mid', 'cheap'])
    expect(slugs(sortProducts(rows, 'name-desc', 'en'))).toEqual(['cheap', 'mid', 'pricey'])
  })

  it('never mutates the input array', () => {
    const copy = [...rows]
    sortProducts(rows, 'price-asc', 'en')
    expect(rows).toEqual(copy)
  })

  it('breaks price ties by name and then slug', () => {
    const tied = [
      product({ slug: 'b', price: 100, name: { en: 'Twin', ar: 'توأم' } }),
      product({ slug: 'a', price: 100, name: { en: 'Twin', ar: 'توأم' } }),
    ]
    expect(slugs(sortProducts(tied, 'price-asc', 'en'))).toEqual(['a', 'b'])
  })
})
