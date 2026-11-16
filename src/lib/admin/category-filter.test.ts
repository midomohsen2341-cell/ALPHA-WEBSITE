import { describe, expect, it } from 'vitest'
import {
  categoryChoices,
  categoryCounts,
  planCategoryFilter,
  productMatchesFilter,
  subcategoryIds,
  type CategoryNode,
} from './category-filter'

const categories: CategoryNode[] = [
  { id: 'main-surveillance', slug: 'surveillance', name: { en: 'Surveillance', ar: 'المراقبة' }, parent_id: null, is_active: true },
  { id: 'sub-cctv', slug: 'cctv-ip-cameras', name: { en: 'CCTV', ar: 'كاميرات' }, parent_id: 'main-surveillance', is_active: true },
  { id: 'sub-nvr', slug: 'nvrs-dvrs', name: { en: 'NVRs', ar: 'مسجلات' }, parent_id: 'main-surveillance', is_active: true },
  { id: 'main-ups', slug: 'ups', name: { en: 'UPS', ar: 'يو بي إس' }, parent_id: null, is_active: true },
]

const products = [
  { category_id: 'main-surveillance', subcategory_id: 'sub-cctv' },
  { category_id: 'main-surveillance', subcategory_id: 'sub-nvr' },
  { category_id: 'main-surveillance', subcategory_id: null },
  { category_id: 'main-ups', subcategory_id: null },
]

describe('planCategoryFilter', () => {
  it('treats an empty or unknown selection as no filter', () => {
    expect(planCategoryFilter('', categories)).toEqual({ kind: 'all' })
    expect(planCategoryFilter(undefined, categories)).toEqual({ kind: 'all' })
    expect(planCategoryFilter('   ', categories)).toEqual({ kind: 'all' })
    // A stale or hand-edited URL must not reach Postgres as a non-uuid filter.
    expect(planCategoryFilter('not-a-uuid', categories)).toEqual({ kind: 'all' })
  })

  it('expands a main category to itself plus its subcategories', () => {
    expect(planCategoryFilter('main-surveillance', categories)).toEqual({
      kind: 'main',
      id: 'main-surveillance',
      ids: ['main-surveillance', 'sub-cctv', 'sub-nvr'],
    })
  })

  it('keeps a subcategory selection to that subcategory', () => {
    expect(planCategoryFilter('sub-cctv', categories)).toEqual({ kind: 'sub', id: 'sub-cctv' })
  })

  it('lists only the direct children of a main category', () => {
    expect(subcategoryIds(categories, 'main-ups')).toEqual([])
    expect(subcategoryIds(categories, 'main-surveillance')).toEqual(['sub-cctv', 'sub-nvr'])
  })
})

describe('productMatchesFilter', () => {
  it('matches a main category, its subcategory products and products with no subcategory', () => {
    const plan = planCategoryFilter('main-surveillance', categories)
    expect(products.filter((product) => productMatchesFilter(product, plan))).toHaveLength(3)
    expect(productMatchesFilter({ category_id: 'main-ups', subcategory_id: null }, plan)).toBe(false)
  })

  it('matches a subcategory only, excluding siblings and the parent level', () => {
    const plan = planCategoryFilter('sub-cctv', categories)
    expect(productMatchesFilter({ category_id: 'main-surveillance', subcategory_id: 'sub-cctv' }, plan)).toBe(true)
    expect(productMatchesFilter({ category_id: 'main-surveillance', subcategory_id: 'sub-nvr' }, plan)).toBe(false)
    expect(productMatchesFilter({ category_id: 'main-surveillance', subcategory_id: null }, plan)).toBe(false)
  })
})

describe('categoryCounts', () => {
  it('counts subcategories separately and main categories inclusively', () => {
    const counts = categoryCounts(products, categories)
    expect(counts.get('main-surveillance')).toBe(3)
    expect(counts.get('sub-cctv')).toBe(1)
    expect(counts.get('sub-nvr')).toBe(1)
    expect(counts.get('main-ups')).toBe(1)
  })
})

describe('categoryChoices', () => {
  it('orders each main category before its indented subcategories and localizes labels', () => {
    const counts = categoryCounts(products, categories)
    expect(categoryChoices(categories, counts, 'en')).toEqual([
      { id: 'main-surveillance', label: 'Surveillance', depth: 0, count: 3 },
      { id: 'sub-cctv', label: 'CCTV', depth: 1, count: 1 },
      { id: 'sub-nvr', label: 'NVRs', depth: 1, count: 1 },
      { id: 'main-ups', label: 'UPS', depth: 0, count: 1 },
    ])
    expect(categoryChoices(categories, counts, 'ar').map((choice) => choice.label)).toEqual([
      'المراقبة',
      'كاميرات',
      'مسجلات',
      'يو بي إس',
    ])
  })
})
