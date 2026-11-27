import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { getCommerceSettings } from '@/lib/commerce/settings'

const isDb = isSupabaseConfigured()

export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
] as const
export const PAYMENT_STATUSES = ['pending', 'authorized', 'paid', 'failed', 'refunded', 'cancelled'] as const
export const PRODUCT_STATUSES = ['draft', 'published', 'archived'] as const
export const MESSAGE_STATUSES = ['new', 'read', 'replied', 'archived'] as const

export const ORDER_REVIEW_FILTERS = ['needs_review'] as const

/**
 * Orders a human must look at. The Paymob webhook writes machine-readable flags
 * into `orders.notes` (see `src/lib/payments/order-notes.ts`), so these two
 * substrings are the whole review queue. Read-only: the webhook owns the notes.
 */
const REVIEW_NOTE_FILTER = 'notes.ilike.%manual_review:%,notes.ilike.%stock_commit_failed%'

export type OrderRow = {
  id: string
  order_number: string
  status: string
  payment_status: string
  payment_method: string
  customer_name: string
  customer_phone: string
  customer_email: string | null
  governorate: string
  city: string
  total: number
  currency: string
  locale: string
  stock_committed: boolean
  cancel_requested: boolean
  created_at: string
}

export type ProductRow = {
  id: string
  slug: string
  sku: string | null
  name: { en: string; ar: string }
  price: number
  discount_percent: number
  stock: number
  status: string
  images: string[]
  is_featured: boolean
  is_new: boolean
  category_id: string
  subcategory_id: string | null
  brand_id: string | null
  categories?: { name: { en: string; ar: string } } | null
  brands?: { name: { en: string; ar: string } } | null
}

export type Page<T> = { rows: T[]; total: number; page: number; pageSize: number; pages: number }

const PAGE_SIZE = 20

function pageMeta(total: number, page: number, pageSize = PAGE_SIZE) {
  return { total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) }
}

/** Escapes a user string for use inside a PostgREST `or`/`ilike` filter. */
function like(value: string) {
  return value.replace(/[%,()]/g, ' ').trim()
}

export async function getOverview() {
  const empty = {
    counts: {} as Record<string, number>,
    paidTotal: 0,
    paidCount: 0,
    recent: [] as OrderRow[],
    lowStock: [] as ProductRow[],
    newMessages: 0,
    publishedProducts: 0,
    needsReview: 0,
  }
  if (!isDb) return empty
  try {
    const supabase = await createClient()

    const counts: Record<string, number> = {}
    for (const status of ORDER_STATUSES) {
      const { count } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('status', status)
      counts[status] = count ?? 0
    }

    const { data: paidOrders } = await supabase.from('orders').select('total').eq('payment_status', 'paid')
    const paidTotal = (paidOrders ?? []).reduce((sum, row) => sum + Number(row.total), 0)

    const { data: recent } = await supabase
      .from('orders')
      .select(
        'id,order_number,status,payment_status,payment_method,customer_name,customer_phone,customer_email,governorate,city,total,currency,locale,stock_committed,cancel_requested,created_at',
      )
      .order('created_at', { ascending: false })
      .limit(8)

    // The threshold is a setting, never a hard-coded 5 (the storefront badge
    // already reads the same value).
    const { lowStockThreshold } = await getCommerceSettings()

    const { data: lowStock } = await supabase
      .from('products')
      .select('id,slug,sku,name,price,discount_percent,stock,status,images,is_featured,is_new,category_id,subcategory_id,brand_id')
      .lte('stock', lowStockThreshold)
      .order('stock', { ascending: true })
      .limit(8)

    const { count: newMessages } = await supabase
      .from('contact_messages')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'new')

    const { count: publishedProducts } = await supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'published')

    const { count: needsReview } = await supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .or(REVIEW_NOTE_FILTER)

    return {
      counts,
      paidTotal,
      paidCount: paidOrders?.length ?? 0,
      recent: (recent ?? []) as OrderRow[],
      lowStock: (lowStock ?? []) as ProductRow[],
      newMessages: newMessages ?? 0,
      publishedProducts: publishedProducts ?? 0,
      needsReview: needsReview ?? 0,
    }
  } catch {
    return empty
  }
}

export async function listOrders(params: {
  q?: string
  status?: string
  payment?: string
  review?: string
  page?: number
}): Promise<Page<OrderRow>> {
  const page = Math.max(1, params.page ?? 1)
  const blank = { rows: [], total: 0, page, pageSize: PAGE_SIZE, pages: 1 }
  if (!isDb) return blank
  try {
    const supabase = await createClient()
    let query = supabase
      .from('orders')
      .select(
        'id,order_number,status,payment_status,payment_method,customer_name,customer_phone,customer_email,governorate,city,total,currency,locale,stock_committed,cancel_requested,created_at',
        { count: 'exact' },
      )
      .order('created_at', { ascending: false })

    if (params.status && (ORDER_STATUSES as readonly string[]).includes(params.status)) {
      query = query.eq('status', params.status)
    }
    if (params.payment && (PAYMENT_STATUSES as readonly string[]).includes(params.payment)) {
      query = query.eq('payment_status', params.payment)
    }
    const conditions: string[] = []
    const term = params.q ? like(params.q) : ''
    if (term) {
      conditions.push(
        `order_number.ilike.%${term}%,customer_name.ilike.%${term}%,customer_phone.ilike.%${term}%,customer_email.ilike.%${term}%`,
      )
    }
    if (params.review && (ORDER_REVIEW_FILTERS as readonly string[]).includes(params.review)) {
      conditions.push(REVIEW_NOTE_FILTER)
    }
    // One `or` for both filters: a second `or` parameter would replace the first.
    if (conditions.length > 0) query = query.or(conditions.join(','))

    const from = (page - 1) * PAGE_SIZE
    const { data, count } = await query.range(from, from + PAGE_SIZE - 1)
    return { rows: (data ?? []) as OrderRow[], ...pageMeta(count ?? 0, page) }
  } catch {
    return blank
  }
}

export async function getOrderDetail(id: string) {
  if (!isDb) return null
  try {
    const supabase = await createClient()
    const { data: order } = await supabase.from('orders').select('*').eq('id', id).maybeSingle()
    if (!order) return null
    const [{ data: items }, { data: history }] = await Promise.all([
      supabase.from('order_items').select('*').eq('order_id', id).order('created_at', { ascending: true }),
      supabase
        .from('order_status_history')
        .select('*')
        .eq('order_id', id)
        .order('created_at', { ascending: false })
        .limit(20),
    ])
    return { order, items: items ?? [], history: history ?? [] }
  } catch {
    return null
  }
}

export async function listProducts(params: {
  q?: string
  status?: string
  /** Main category plus its subcategory ids, from `planCategoryFilter`. */
  categoryIds?: string[]
  /** Set only when a subcategory was chosen; matches that subcategory alone. */
  subcategoryId?: string
  page?: number
}): Promise<Page<ProductRow>> {
  const page = Math.max(1, params.page ?? 1)
  const blank = { rows: [], total: 0, page, pageSize: PAGE_SIZE, pages: 1 }
  if (!isDb) return blank
  try {
    const supabase = await createClient()
    let query = supabase
      .from('products')
      .select(
        // `categories` is reachable through two foreign keys (category_id and
        // subcategory_id), so the embed must name the relationship or PostgREST
        // rejects it with PGRST201 / HTTP 300.
        'id,slug,sku,name,price,discount_percent,stock,status,images,is_featured,is_new,category_id,subcategory_id,brand_id,categories:categories!products_category_id_fkey(name),brands(name)',
        { count: 'exact' },
      )
      .order('created_at', { ascending: false })

    if (params.status && (PRODUCT_STATUSES as readonly string[]).includes(params.status)) {
      query = query.eq('status', params.status)
    }
    if (params.subcategoryId) query = query.eq('subcategory_id', params.subcategoryId)
    else if (params.categoryIds?.length) query = query.in('category_id', params.categoryIds)
    const term = params.q ? like(params.q) : ''
    if (term) query = query.or(`name->>en.ilike.%${term}%,name->>ar.ilike.%${term}%,sku.ilike.%${term}%,slug.ilike.%${term}%`)

    const from = (page - 1) * PAGE_SIZE
    const { data, count } = await query.range(from, from + PAGE_SIZE - 1)
    return { rows: (data ?? []) as unknown as ProductRow[], ...pageMeta(count ?? 0, page) }
  } catch {
    return blank
  }
}

/**
 * Lightweight `(category_id, subcategory_id)` read for the catalogue counts in
 * the filter dropdown. No product fields leave this function.
 */
export async function getCategoryProductRefs(): Promise<
  { category_id: string | null; subcategory_id: string | null }[]
> {
  if (!isDb) return []
  try {
    const supabase = await createClient()
    const { data } = await supabase.from('products').select('category_id,subcategory_id').limit(5000)
    return (data ?? []) as { category_id: string | null; subcategory_id: string | null }[]
  } catch {
    return []
  }
}

export async function getProductForEdit(id: string) {
  if (!isDb) return null
  try {
    const supabase = await createClient()
    const { data } = await supabase.from('products').select('*').eq('id', id).maybeSingle()
    return data ?? null
  } catch {
    return null
  }
}

export async function getCatalogueOptions() {
  if (!isDb) return { categories: [], brands: [] }
  try {
    const supabase = await createClient()
    const [{ data: categories }, { data: brands }] = await Promise.all([
      supabase.from('categories').select('id,slug,name,parent_id,is_active').order('sort_order'),
      supabase.from('brands').select('id,slug,name,is_active').order('sort_order'),
    ])
    return { categories: categories ?? [], brands: brands ?? [] }
  } catch {
    return { categories: [], brands: [] }
  }
}

export async function listLowStock(threshold: number) {
  if (!isDb) return [] as ProductRow[]
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('products')
      .select('id,slug,sku,name,price,discount_percent,stock,status,images,is_featured,is_new,category_id,subcategory_id,brand_id')
      .lte('stock', threshold)
      .order('stock', { ascending: true })
      .limit(100)
    return (data ?? []) as ProductRow[]
  } catch {
    return []
  }
}

export type InventoryRow = ProductRow & {
  on_hand: number
  reserved: number
  available: number
}

export type MovementRow = {
  id: string
  product_id: string
  type: string
  quantity: number
  reason: string | null
  ref_type: string | null
  ref_id: string | null
  created_at: string
  products?: { name: { en: string; ar: string } | null; slug: string } | null
}

/**
 * Every product with its ledger position.
 *
 * The available figure comes from `stock_levels`, not from the cached
 * `products.stock`, so the dashboard shows the truth even if the cache drifts.
 * `products.stock` is kept in the select because it is what the storefront
 * displays and the difference is exactly what an admin needs to see.
 */
export async function listInventory(): Promise<InventoryRow[]> {
  if (!isDb) return [] as InventoryRow[]
  try {
    const supabase = await createClient()
    const [{ data: products }, { data: levels }] = await Promise.all([
      supabase
        .from('products')
        .select('id,slug,sku,name,price,discount_percent,stock,status,images,is_featured,is_new,category_id,subcategory_id,brand_id')
        .order('stock', { ascending: true })
        .limit(500),
      supabase.from('stock_levels').select('product_id,on_hand,reserved'),
    ])

    const byProduct = new Map<string, { on_hand: number; reserved: number }>()
    for (const level of levels ?? []) {
      const key = String(level.product_id)
      const current = byProduct.get(key) ?? { on_hand: 0, reserved: 0 }
      byProduct.set(key, {
        on_hand: current.on_hand + Number(level.on_hand),
        reserved: current.reserved + Number(level.reserved),
      })
    }

    return ((products ?? []) as ProductRow[]).map((product) => {
      const level = byProduct.get(product.id) ?? { on_hand: Number(product.stock), reserved: 0 }
      return {
        ...product,
        on_hand: level.on_hand,
        reserved: level.reserved,
        available: Math.max(0, level.on_hand - level.reserved),
      }
    })
  } catch {
    return []
  }
}

/** The most recent ledger rows, newest first, with the product name attached. */
export async function listInventoryMovements(limit = 200): Promise<MovementRow[]> {
  if (!isDb) return [] as MovementRow[]
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('stock_movements')
      .select('id,product_id,type,quantity,reason,ref_type,ref_id,created_at,products(name,slug)')
      .order('created_at', { ascending: false })
      .limit(limit)
    // PostgREST types an embedded to-one relation as an array.
    return (data ?? []) as unknown as MovementRow[]
  } catch {
    return []
  }
}

export type CouponRow = {
  id: string
  code: string
  discount_type: string
  value: number
  min_order: number
  expires_at: string | null
  usage_limit: number | null
  used_count: number
  is_active: boolean
  created_at: string
}

export async function listCoupons(): Promise<CouponRow[]> {
  if (!isDb) return []
  try {
    const supabase = await createClient()
    const { data } = await supabase.from('coupons').select('*').order('created_at', { ascending: false }).limit(200)
    return (data ?? []) as CouponRow[]
  } catch {
    return []
  }
}

export type ShippingRow = {
  id: string
  governorate: string
  city: string | null
  rate: number
  estimated_days_min: number
  estimated_days_max: number
  is_active: boolean
}

export async function listShippingRates(): Promise<ShippingRow[]> {
  if (!isDb) return []
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('shipping_rates')
      .select('id,governorate,city,rate,estimated_days_min,estimated_days_max,is_active')
      .order('governorate')
      .limit(300)
    return (data ?? []) as ShippingRow[]
  } catch {
    return []
  }
}

export async function getSettings(): Promise<Record<string, Record<string, unknown>>> {
  if (!isDb) return {}
  try {
    const supabase = await createClient()
    const { data } = await supabase.from('settings').select('key,value')
    const map: Record<string, Record<string, unknown>> = {}
    for (const row of data ?? []) map[row.key as string] = (row.value ?? {}) as Record<string, unknown>
    return map
  } catch {
    return {}
  }
}

export type MessageRow = {
  id: string
  name: string
  email: string | null
  phone: string | null
  subject: string | null
  message: string
  locale: string
  status: string
  created_at: string
}

export async function listMessages(params: { status?: string; page?: number }): Promise<Page<MessageRow>> {
  const page = Math.max(1, params.page ?? 1)
  const blank = { rows: [], total: 0, page, pageSize: PAGE_SIZE, pages: 1 }
  if (!isDb) return blank
  try {
    const supabase = await createClient()
    let query = supabase.from('contact_messages').select('*', { count: 'exact' }).order('created_at', { ascending: false })
    if (params.status && (MESSAGE_STATUSES as readonly string[]).includes(params.status)) {
      query = query.eq('status', params.status)
    }
    const from = (page - 1) * PAGE_SIZE
    const { data, count } = await query.range(from, from + PAGE_SIZE - 1)
    return { rows: (data ?? []) as MessageRow[], ...pageMeta(count ?? 0, page) }
  } catch {
    return blank
  }
}

export async function listFaqs() {
  if (!isDb) return []
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('faqs')
      .select('id,question,answer,category,sort_order,is_active')
      .order('sort_order')
      .limit(200)
    return (data ?? []) as {
      id: string
      question: { en: string; ar: string }
      answer: { en: string; ar: string }
      category: string | null
      sort_order: number
      is_active: boolean
    }[]
  } catch {
    return []
  }
}

export async function listStaff() {
  if (!isDb) return []
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('profiles')
      .select('id,role,full_name,locale,created_at')
      .neq('role', 'customer')
      .order('created_at')
      .limit(100)
    return (data ?? []) as { id: string; role: string; full_name: string | null; locale: string; created_at: string }[]
  } catch {
    return []
  }
}

export async function listAudit(page = 1) {
  const blank = { rows: [], total: 0, page, pageSize: 30, pages: 1, available: false }
  if (!isDb) return blank
  try {
    const supabase = await createClient()
    const from = (page - 1) * 30
    const { data, count, error } = await supabase
      .from('admin_audit_log')
      .select('id,actor_email,actor_role,action,target_table,target_id,summary,created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, from + 29)
    if (error) return { ...blank, available: false }
    return {
      rows: (data ?? []) as {
        id: string
        actor_email: string | null
        actor_role: string | null
        action: string
        target_table: string
        target_id: string | null
        summary: string | null
        created_at: string
      }[],
      total: count ?? 0,
      page,
      pageSize: 30,
      pages: Math.max(1, Math.ceil((count ?? 0) / 30)),
      available: true,
    }
  } catch {
    return blank
  }
}
