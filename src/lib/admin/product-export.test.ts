import { describe, expect, it } from 'vitest'
import { planCategoryFilter, type CategoryNode } from './category-filter'
import { toCsv } from './csv'
import {
  PRODUCT_EXPORT_HEADER,
  PRODUCT_EXPORT_SELECT,
  exportRow,
  sanitizeTerm,
} from './product-export'

const categories: CategoryNode[] = [
  { id: 'main-ups', slug: 'ups', name: { en: 'UPS', ar: 'يو بي إس' }, parent_id: null, is_active: true },
  { id: 'sub-online', slug: 'online-ups', name: { en: 'Online', ar: 'أونلاين' }, parent_id: 'main-ups', is_active: true },
]

describe('PRODUCT_EXPORT_SELECT', () => {
  it('names the categories relationship instead of leaving it ambiguous', () => {
    // products has category_id and subcategory_id pointing at categories, so a
    // bare embed returns 300 / PGRST201.
    expect(PRODUCT_EXPORT_SELECT).toContain('category:categories!products_category_id_fkey(name)')
    expect(PRODUCT_EXPORT_SELECT).not.toMatch(/(^|,)categories\(/)
  })

  it('keeps every column the header needs', () => {
    for (const column of ['slug', 'sku', 'name', 'price', 'discount_percent', 'stock', 'status', 'is_featured', 'is_new']) {
      expect(PRODUCT_EXPORT_SELECT).toContain(column)
    }
    expect(PRODUCT_EXPORT_SELECT).toContain('brand:brands(name)')
  })
})

describe('exportRow', () => {
  it('maps a product to the header order, localizing both names and the category', () => {
    const row = exportRow({
      slug: 'ups-1500va',
      sku: 'ALPHA-0001',
      name: { en: 'UPS 1500VA', ar: 'يو بي إس 1500' },
      price: 7350,
      discount_percent: 0,
      stock: 4,
      status: 'published',
      category: { name: { en: 'UPS', ar: 'يو بي إس' } },
      brand: { name: { en: 'Alpha', ar: 'ألفا' } },
      is_featured: true,
      is_new: false,
    })
    expect(row).toHaveLength(PRODUCT_EXPORT_HEADER.length)
    expect(row).toEqual([
      'ups-1500va',
      'ALPHA-0001',
      'UPS 1500VA',
      'يو بي إس 1500',
      7350,
      0,
      4,
      'published',
      'UPS',
      'Alpha',
      'true',
      'false',
    ])
  })

  it('tolerates a missing category/brand and a null sku', () => {
    const row = exportRow({ slug: 'x', name: { en: 'X', ar: 'س' }, price: 1, status: 'draft' })
    expect(row[1]).toBe('')
    expect(row[8]).toBe('')
    expect(row[9]).toBe('')
    expect(row[11]).toBe('false')
  })

  it('keeps the formula-injection guard and the BOM/CRLF framing', () => {
    const csv = toCsv([[PRODUCT_EXPORT_HEADER.join(','), 'y'], exportRow({ slug: 'x', name: { en: '=HYPERLINK(1)', ar: '' } })])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv.endsWith('\r\n')).toBe(true)
    expect(csv).toContain("'=HYPERLINK(1)")
  })
})

describe('sanitizeTerm', () => {
  it('strips PostgREST syntax characters and trims', () => {
    expect(sanitizeTerm('  ups,1500 (va) % ')).toBe('ups 1500  va')
    expect(sanitizeTerm(null)).toBe('')
    expect(sanitizeTerm(undefined)).toBe('')
  })
})

describe('category filter used by the export', () => {
  it('expands a main category to its subcategories and keeps a subcategory alone', () => {
    expect(planCategoryFilter('main-ups', categories)).toEqual({ kind: 'main', id: 'main-ups', ids: ['main-ups', 'sub-online'] })
    expect(planCategoryFilter('sub-online', categories)).toEqual({ kind: 'sub', id: 'sub-online' })
    // A non-uuid value never reaches Postgres as a uuid filter.
    expect(planCategoryFilter('undefined', categories)).toEqual({ kind: 'all' })
  })
})
