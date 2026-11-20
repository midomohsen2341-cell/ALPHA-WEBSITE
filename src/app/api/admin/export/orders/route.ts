import { NextResponse } from 'next/server'
import { authorize } from '@/lib/admin/auth'
import { createClient } from '@/lib/supabase/server'
import { toCsv } from '@/lib/admin/csv'
import { ORDER_STATUSES, PAYMENT_STATUSES } from '@/lib/admin/queries'
import { adminSurfaceAllowed } from '@/lib/admin/surface'

export const dynamic = 'force-dynamic'

const MAX_ROWS = 5000

/**
 * Staff-only orders export. Uses the caller's session, so the same RLS policy
 * that lets staff read orders in the dashboard applies here too.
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
  const payment = params.get('payment') ?? ''
  const term = (params.get('q') ?? '').replace(/[%,()]/g, ' ').trim()

  const supabase = await createClient()
  let query = supabase
    .from('orders')
    .select(
      'order_number,created_at,status,payment_status,payment_method,customer_name,customer_phone,customer_email,governorate,city,area,street,building,subtotal,discount_amount,shipping_cost,total,currency,coupon_code,stock_committed,locale',
    )
    .order('created_at', { ascending: false })
    .limit(MAX_ROWS)

  if ((ORDER_STATUSES as readonly string[]).includes(status)) query = query.eq('status', status)
  if ((PAYMENT_STATUSES as readonly string[]).includes(payment)) query = query.eq('payment_status', payment)
  if (term) {
    query = query.or(
      `order_number.ilike.%${term}%,customer_name.ilike.%${term}%,customer_phone.ilike.%${term}%,customer_email.ilike.%${term}%`,
    )
  }

  const { data, error } = await query
  if (error) return NextResponse.json({ error: 'export_failed' }, { status: 500 })

  const header = [
    'order_number',
    'created_at',
    'status',
    'payment_status',
    'payment_method',
    'customer_name',
    'customer_phone',
    'customer_email',
    'governorate',
    'city',
    'area',
    'street',
    'building',
    'subtotal',
    'discount_amount',
    'shipping_cost',
    'total',
    'currency',
    'coupon_code',
    'stock_committed',
    'locale',
  ]

  const rows = (data ?? []).map((order) => header.map((key) => (order as Record<string, unknown>)[key]))
  const csv = toCsv([header, ...rows])
  const stamp = new Date().toISOString().slice(0, 10)

  return new NextResponse(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="orders-${stamp}.csv"`,
      'cache-control': 'private, no-store',
    },
  })
}
