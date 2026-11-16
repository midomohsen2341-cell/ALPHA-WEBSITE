import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { planCategoryFilter, type CategoryNode } from './category-filter'
import { toCsv } from './csv'
import { PRODUCT_EXPORT_HEADER, PRODUCT_EXPORT_SELECT, exportRow } from './product-export'

/**
 * Read-only check of the export query against the real project. Runs only when
 * `RUN_DB_CHECKS=1` and the Supabase env vars are present, so the normal unit
 * run never touches the network. It issues SELECTs only.
 */
const enabled = process.env.RUN_DB_CHECKS === '1'

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Supabase env vars are not loaded')
  return createClient(url, key, { auth: { persistSession: false } })
}

describe.skipIf(!enabled)('products export against the real database', () => {
  it('the un-hinted categories embed is rejected with PGRST201 (the reported bug)', async () => {
    const { error } = await db()
      .from('products')
      .select('slug,categories(name)')
      .limit(1)
    expect(error?.code).toBe('PGRST201')
    expect(error?.message).toContain('more than one relationship')
  })

  it('exports every product with the hinted select and the documented header', async () => {
    const { data, error } = await db()
      .from('products')
      .select(PRODUCT_EXPORT_SELECT)
      .order('created_at', { ascending: false })
      .limit(5000)

    expect(error).toBeNull()
    // Compared against a live count instead of a fixed number so the check does
    // not rot when the catalogue grows.
    const { count } = await db().from('products').select('id', { count: 'exact', head: true })
    expect(data).toHaveLength(count ?? -1)
    expect(data!.length).toBeGreaterThan(0)

    const csv = toCsv([
      [...PRODUCT_EXPORT_HEADER],
      ...(data ?? []).map((row) => exportRow(row as unknown as Record<string, unknown>)),
    ])
    const headerLine = csv.replace(/^\uFEFF/, '').split('\r\n')[0]
    expect(headerLine).toBe(
      'slug,sku,name_en,name_ar,price,discount_percent,stock,status,category,brand,is_featured,is_new',
    )
    console.log(`rows=${data?.length} header=${headerLine}`)
  })

  it('filters by main category including its subcategories, and by subcategory alone', async () => {
    const { data: categories } = await db().from('categories').select('id,slug,name,parent_id,is_active')
    const nodes = (categories ?? []) as CategoryNode[]

    const main = nodes.find((node) => !node.parent_id && nodes.some((child) => child.parent_id === node.id))
    expect(main).toBeTruthy()
    const mainPlan = planCategoryFilter(main!.id, nodes)
    expect(mainPlan.kind).toBe('main')

    const { data: all } = await db().from('products').select('category_id,subcategory_id').limit(5000)
    const expectedMain = (all ?? []).filter(
      (row) => row.category_id === main!.id || (mainPlan.kind === 'main' && mainPlan.ids.includes(row.subcategory_id as string)),
    ).length

    const { data: byMain, error: mainError } = await db()
      .from('products')
      .select(PRODUCT_EXPORT_SELECT)
      .in('category_id', mainPlan.kind === 'main' ? mainPlan.ids : [])
      .limit(5000)
    expect(mainError).toBeNull()
    expect(byMain).toHaveLength(expectedMain)
    expect(expectedMain).toBeGreaterThan(0)

    const child = nodes.find((node) => node.parent_id === main!.id)
    const { data: bySub, error: subError } = await db()
      .from('products')
      .select(PRODUCT_EXPORT_SELECT)
      .eq('subcategory_id', child!.id)
      .limit(5000)
    expect(subError).toBeNull()
    const expectedSub = (all ?? []).filter((row) => row.subcategory_id === child!.id).length
    expect(bySub).toHaveLength(expectedSub)

    console.log(`main=${main!.slug} rows=${byMain?.length} sub=${child!.slug} rows=${bySub?.length}`)
  })

  it('filters by status and by a search term without error', async () => {
    const { data: published, error } = await db()
      .from('products')
      .select(PRODUCT_EXPORT_SELECT)
      .eq('status', 'published')
      .limit(5000)
    expect(error).toBeNull()
    expect(published?.length).toBeGreaterThan(0)

    const { error: termError } = await db()
      .from('products')
      .select(PRODUCT_EXPORT_SELECT)
      .or('name->>en.ilike.%ups%,name->>ar.ilike.%ups%,sku.ilike.%ups%,slug.ilike.%ups%')
      .limit(5000)
    expect(termError).toBeNull()

    console.log(`published=${published?.length}`)
  })
})
