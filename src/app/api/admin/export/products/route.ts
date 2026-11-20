import { NextResponse } from 'next/server'
import { authorize } from '@/lib/admin/auth'
import { createClient } from '@/lib/supabase/server'
import { toCsv } from '@/lib/admin/csv'
import { PRODUCT_STATUSES } from '@/lib/admin/queries'
import { planCategoryFilter, type CategoryNode } from '@/lib/admin/category-filter'
import { adminSurfaceAllowed } from '@/lib/admin/surface'
import {
  PRODUCT_EXPORT_HEADER,
  PRODUCT_EXPORT_MAX_ROWS,
  PRODUCT_EXPORT_SELECT,
  exportRow,
  sanitizeTerm,
} from '@/lib/admin/product-export'

export const dynamic = 'force-dynamic'

/**
 * Staff-only catalogue export. Column names match the import format for
 * `sku`/`slug`, `price` and `stock`, so an exported file can be edited and fed
 * straight back into the import box.
 *
 * The category filter follows the dashboard rule: a main category also matches
 * products filed under its subcategories, a subcategory matches itself only.
 */
export async function GET(request: Request) {
  // On the storefront origin this export does not exist: 404, not 401, so the
  // endpoint never reveals itself to unauthenticated probes.
  if (!adminSurfaceAllowed(request.headers.get('host'))) {
    return new NextResponse(null, { status: 404 })
  }

  const auth = await authorize()
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.error === 'anonymous' ? 401 : 403 })
  }

  const params = new URL(request.url).searchParams
  const status = params.get('status') ?? ''
  const category = params.get('category') ?? ''
  const term = sanitizeTerm(params.get('q'))

  const supabase = await createClient()

  // The category tree decides whether the id is a main category or a
  // subcategory; an unknown id falls back to "all categories".
  const { data: categories, error: categoriesError } = await supabase
    .from('categories')
    .select('id,slug,name,parent_id,is_active')
  if (categoriesError) {
    console.error('[admin/export/products] categories read failed', {
      code: categoriesError.code,
      message: categoriesError.message,
    })
    return NextResponse.json({ error: 'export_failed' }, { status: 500 })
  }
  const plan = planCategoryFilter(category, (categories ?? []) as CategoryNode[])

  let query = supabase
    .from('products')
    .select(PRODUCT_EXPORT_SELECT)
    .order('created_at', { ascending: false })
    .limit(PRODUCT_EXPORT_MAX_ROWS)

  if ((PRODUCT_STATUSES as readonly string[]).includes(status)) query = query.eq('status', status)
  if (plan.kind === 'sub') query = query.eq('subcategory_id', plan.id)
  else if (plan.kind === 'main') query = query.in('category_id', plan.ids)
  if (term) {
    query = query.or(
      `name->>en.ilike.%${term}%,name->>ar.ilike.%${term}%,sku.ilike.%${term}%,slug.ilike.%${term}%`,
    )
  }

  const { data, error } = await query
  if (error) {
    // Diagnostics stay in the server log: PostgREST code and message only,
    // never the client response and never a key.
    console.error('[admin/export/products] query failed', { code: error.code, message: error.message })
    return NextResponse.json({ error: 'export_failed' }, { status: 500 })
  }

  const rows = (data ?? []).map((product) => exportRow(product as unknown as Record<string, unknown>))
  const csv = toCsv([[...PRODUCT_EXPORT_HEADER], ...rows])
  const stamp = new Date().toISOString().slice(0, 10)

  return new NextResponse(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="products-${stamp}.csv"`,
      'cache-control': 'private, no-store',
    },
  })
}
