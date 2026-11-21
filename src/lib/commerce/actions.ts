'use server'

import { headers } from 'next/headers'
import { z } from 'zod'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { checkRateLimit, hashIp } from '@/lib/rate-limit'
import { EGYPT_GOVERNORATES } from '@/data/egypt-locations'
import { effectiveUnitPrice, type CartItem } from './types'
import { cartSubtotal, validateStock } from './cart'
import { applyFreeShippingThreshold, computeCouponDiscount } from './pricing'
import { gatewayFor } from '@/lib/payments'
import { isPaymobConfigured } from '@/lib/payments/paymob'
import { sendOrderEmails } from '@/lib/commerce/email'
import { createOrderAccessToken, verifyOrderAccessToken } from '@/lib/commerce/order-access'
import { inventoryLedgerEnabled } from '@/lib/inventory/flag'
import { confirmOrderStock, releaseOrderStock, reserveOrderStock } from '@/lib/inventory/server'

function requireDb() {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured (URL/anon required for orders).')
  }
  // Service-role availability is enforced by createAdminClient() (server-only).
}

async function rateKey(action: string) {
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  return `${action}:${await hashIp(ip)}`
}

const checkoutSchema = z.object({
  locale: z.enum(['en', 'ar']),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(30),
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
  governorate: z.string().trim().min(2),
  city: z.string().trim().min(2).max(120),
  street: z.string().trim().min(3).max(240),
  area: z.string().trim().max(120).optional().or(z.literal('')),
  building: z.string().trim().max(60).optional().or(z.literal('')),
  floor: z.string().trim().max(40).optional().or(z.literal('')),
  apartment: z.string().trim().max(40).optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
  paymentMethod: z.enum(['cod', 'paymob_card', 'paymob_meeza', 'paymob_wallet']),
  couponCode: z.string().trim().max(40).optional().or(z.literal('')),
  items: z.array(z.object({ slug: z.string().min(1), quantity: z.number().int().min(1).max(99) })).min(1).max(50),
})

export type ShippingQuoteResult =
  | { ok: true; rate: number; estimatedDaysMin: number; estimatedDaysMax: number; freeThreshold: number }
  | { ok: false; error: string }

export async function getShippingQuote(governorate: string, subtotal: number): Promise<ShippingQuoteResult> {
  if (!EGYPT_GOVERNORATES.some((g) => g.id === governorate)) return { ok: false, error: 'invalid_governorate' }
  let rate = 85
  let estimatedDaysMin = 2
  let estimatedDaysMax = 5
  let freeThreshold = 5000
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createClient()
      const { data: setting } = await supabase.from('settings').select('value').eq('key', 'commerce').maybeSingle()
      const v = (setting?.value as { freeShippingThreshold?: number } | null)?.freeShippingThreshold
      if (typeof v === 'number') freeThreshold = v
      const { data } = await supabase
        .from('shipping_rates')
        .select('rate,estimated_days_min,estimated_days_max')
        .eq('governorate', governorate)
        .is('city', null)
        .eq('is_active', true)
        .maybeSingle()
      if (data) {
        rate = Number(data.rate)
        estimatedDaysMin = Number(data.estimated_days_min)
        estimatedDaysMax = Number(data.estimated_days_max)
      }
    } catch {}
  }
  rate = applyFreeShippingThreshold(subtotal, rate, freeThreshold)
  return { ok: true, rate, estimatedDaysMin, estimatedDaysMax, freeThreshold }
}

export type CouponResult =
  | { ok: true; code: string; discountType: 'percentage' | 'fixed'; value: number; discountAmount: number }
  | { ok: false; error: string }


export async function validateCoupon(code: string, subtotal: number): Promise<CouponResult> {
  const c = code.trim().toUpperCase()
  if (!c) return { ok: false, error: 'empty' }
  if (!isSupabaseConfigured()) return { ok: false, error: 'not_configured' }
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.from('coupons').select('*').eq('code', c).eq('is_active', true).maybeSingle()
    if (error || !data) return { ok: false, error: 'invalid' }
    if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) return { ok: false, error: 'expired' }
    if (data.usage_limit != null && Number(data.used_count) >= Number(data.usage_limit)) return { ok: false, error: 'limit' }
    if (subtotal < Number(data.min_order || 0)) return { ok: false, error: 'min_order' }
    const value = Number(data.value)
    const discountAmount = computeCouponDiscount(data.discount_type, value, subtotal)
    return { ok: true, code: c, discountType: data.discount_type, value, discountAmount }
  } catch {
    return { ok: false, error: 'invalid' }
  }
}

async function resolveItems(
  admin: ReturnType<typeof createAdminClient>,
  req: { slug: string; quantity: number }[],
): Promise<{ ok: true; items: CartItem[] } | { ok: false; error: string }> {
  const slugs = req.map((r) => r.slug)
  const { data, error } = await admin
    .from('products')
    .select('id,slug,sku,name,price,discount_percent,stock,images,status')
    .in('slug', slugs)
    .eq('status', 'published')
  if (error) return { ok: false, error: 'products' }
  const bySlug = new Map((data || []).map((p: any) => [p.slug, p]))
  const items: CartItem[] = []
  for (const r of req) {
    const p = bySlug.get(r.slug)
    if (!p) return { ok: false, error: 'product_missing' }
    items.push({
      slug: p.slug,
      name: p.name,
      price: Number(p.price),
      discount: p.discount_percent ? Number(p.discount_percent) : undefined,
      quantity: r.quantity,
      image: Array.isArray(p.images) ? p.images[0] : undefined,
      sku: p.sku || undefined,
      stock: typeof p.stock === 'number' ? p.stock : undefined,
    })
  }
  return { ok: true, items }
}


/**
 * One cart line per product.
 *
 * Two entries for the same slug used to become two `order_items` rows. The
 * ledger's idempotency key is (type, ref_id, product_id), so the reservation
 * only ever covered the first line and the order silently held half of what the
 * shopper asked for. Aggregating here also makes the cached stock check and the
 * RPC look at the same total.
 */
function mergeLines(items: CartItem[]): CartItem[] {
  const order: string[] = []
  const bySlug = new Map<string, CartItem>()
  for (const item of items) {
    const existing = bySlug.get(item.slug)
    if (!existing) {
      bySlug.set(item.slug, { ...item })
      order.push(item.slug)
      continue
    }
    bySlug.set(item.slug, { ...existing, quantity: existing.quantity + item.quantity })
  }
  return order.map((slug) => bySlug.get(slug) as CartItem)
}

export type PlaceOrderResult =
  | { ok: true; orderId: string; orderNumber: string; accessToken: string; redirectUrl?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> }

async function applyCouponAtomically(
  admin: ReturnType<typeof createAdminClient>,
  code: string,
  orderId: string,
  userId: string | null,
  subtotal: number,
): Promise<{ ok: true; code: string; discountAmount: number } | { ok: false; error: string }> {
  const c = code.trim().toUpperCase()
  const { data: crow } = await admin.from('coupons').select('id').eq('code', c).maybeSingle()
  if (!crow?.id) return { ok: false, error: 'coupon' }
  const { data, error } = await admin.rpc('consume_coupon', {
    p_coupon_id: crow.id,
    p_order_id: orderId,
    p_user_id: userId,
    p_subtotal: subtotal,
  })
  if (error) return { ok: false, error: 'coupon' }
  const res = data as any
  if (!res?.ok) return { ok: false, error: res?.error || 'coupon' }
  return { ok: true, code: res.code || c, discountAmount: Number(res.discount_amount || 0) }
}

export async function placeOrder(input: unknown): Promise<PlaceOrderResult> {
  const rl = await checkRateLimit(await rateKey('place_order'), { limit: 8, windowMs: 10 * 60 * 1000 })
  if (!rl.ok) return { ok: false, error: 'rate_limited' }

  const parsed = checkoutSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: 'invalid', fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]> }
  }
  const v = parsed.data
  if (!EGYPT_GOVERNORATES.some((g) => g.id === v.governorate)) return { ok: false, error: 'invalid_governorate' }
  if (v.paymentMethod !== 'cod' && !isPaymobConfigured(v.paymentMethod)) return { ok: false, error: 'paymob_not_configured' }
  try { requireDb() } catch (e: any) { return { ok: false, error: e?.message || 'db_not_configured' } }

  const admin = createAdminClient()
  const resolved = await resolveItems(admin, v.items)
  if (!resolved.ok) return { ok: false, error: resolved.error }
  const resolvedItems = mergeLines(resolved.items)
  const stockCheck = validateStock(resolvedItems)
  if (!stockCheck.ok) return { ok: false, error: 'stock' }

  const subtotal = cartSubtotal(resolvedItems)
  const shipping = await getShippingQuote(v.governorate, subtotal)
  if (!shipping.ok) return { ok: false, error: shipping.error }
  if (v.couponCode) {
    const pre = await validateCoupon(v.couponCode, subtotal)
    if (!pre.ok) return { ok: false, error: 'coupon' }
  }

  let discountAmount = 0
  let couponCode: string | null = null
  const totalBeforeCoupon = Math.max(0, subtotal + shipping.rate)
  const orderNumber = `AEG-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`

  let userId: string | null = null
  try { const supabase = await createClient(); const { data } = await supabase.auth.getUser(); userId = data.user?.id || null } catch {}

  const { data: prodRows } = await admin.from('products').select('id,slug').in('slug', resolvedItems.map((i) => i.slug))
  const idBySlug = new Map((prodRows || []).map((p: any) => [p.slug, p.id]))
  const isCod = v.paymentMethod === 'cod'
  const { data: order, error: oerr } = await admin.from('orders').insert({
    order_number: orderNumber, user_id: userId, status: 'pending', payment_method: v.paymentMethod, payment_status: 'pending',
    customer_name: v.fullName, customer_email: v.email || null, customer_phone: v.phone,
    governorate: v.governorate, city: v.city, area: v.area || null, street: v.street,
    building: v.building || null, floor: v.floor || null, apartment: v.apartment || null, shipping_notes: v.notes || null,
    subtotal, discount_amount: 0, shipping_cost: shipping.rate, total: totalBeforeCoupon, coupon_code: null, locale: v.locale,
  }).select('id,order_number').single()
  if (oerr || !order) return { ok: false, error: 'create_order' }

  const itemsPayload = resolvedItems.map((i) => ({
    order_id: order.id, product_id: idBySlug.get(i.slug) || null, product_slug: i.slug, name: i.name, sku: i.sku || null,
    unit_price: effectiveUnitPrice(i), quantity: i.quantity, line_total: effectiveUnitPrice(i) * i.quantity,
  }))
  const { error: ierr } = await admin.from('order_items').insert(itemsPayload)
  if (ierr) { await admin.from('orders').update({ status: 'cancelled', payment_status: 'cancelled' }).eq('id', order.id); return { ok: false, error: 'create_items' } }

  // Ledger mode: the check above reads the cache and is only a fast path. The
  // reservation is the authority, and it locks the level row inside the RPC.
  // An unpaid online order keeps this hold for 30 minutes (see
  // release_expired_reservations, which skips COD orders on purpose).
  const ledger = inventoryLedgerEnabled()
  if (ledger) {
    const reserved = await reserveOrderStock(order.id)
    if (!reserved.ok) {
      await admin.from('orders').update({ status: 'cancelled', payment_status: 'cancelled' }).eq('id', order.id)
      return { ok: false, error: 'stock' }
    }
  }

  if (v.couponCode) {
    const consumed = await applyCouponAtomically(admin, v.couponCode, order.id, userId, subtotal)
    if (!consumed.ok) {
      if (ledger) await releaseOrderStock(order.id, 'Coupon rejected')
      await admin.from('orders').update({ status: 'cancelled', payment_status: 'cancelled' }).eq('id', order.id)
      return { ok: false, error: 'coupon' }
    }
    discountAmount = consumed.discountAmount; couponCode = consumed.code
    await admin.from('orders').update({ discount_amount: discountAmount, coupon_code: couponCode, total: Math.max(0, subtotal - discountAmount + shipping.rate) }).eq('id', order.id)
  }

  const accessToken = createOrderAccessToken(order.id).token
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:4886'
  const confirmationUrl = `${siteUrl}/${v.locale}/order-confirmation/${order.id}?t=${encodeURIComponent(accessToken)}`

  if (isCod) {
    // Ledger mode confirms the hold (release + sale); otherwise the legacy RPC
    // keeps its current behaviour untouched.
    let committedOk = true
    if (ledger) {
      const committed = await confirmOrderStock(order.id)
      committedOk = committed.ok
    } else {
      const { data: commit } = await admin.rpc('commit_order_stock', { p_order_id: order.id })
      committedOk = (commit as any)?.ok !== false
    }
    if (!committedOk) {
      if (ledger) await releaseOrderStock(order.id, 'COD confirmation failed')
      await admin.from('orders').update({ status: 'cancelled', payment_status: 'failed' }).eq('id', order.id)
      return { ok: false, error: 'stock_commit' }
    }
    await admin.from('orders').update({ status: 'confirmed' }).eq('id', order.id).eq('status', 'pending')
    await admin.from('order_status_history').insert({ order_id: order.id, from_status: 'pending', to_status: 'confirmed', note: 'COD order placed', actor: 'system' })
    sendOrderEmails({ orderId: order.id, orderNumber: order.order_number, locale: v.locale, accessToken }).catch(() => {})
    return { ok: true, orderId: order.id, orderNumber: order.order_number, accessToken }
  }

  await admin.from('order_status_history').insert({ order_id: order.id, from_status: null, to_status: 'pending', note: 'Awaiting payment', actor: 'system' })
  try {
    const intent = await gatewayFor(v.paymentMethod).createIntent({
      orderId: order.id, orderNumber: order.order_number, amountCents: Math.round(Math.max(0, subtotal - discountAmount + shipping.rate) * 100),
      currency: 'EGP', method: v.paymentMethod, customer: { name: v.fullName, email: v.email || null, phone: v.phone }, locale: v.locale, returnUrl: confirmationUrl,
    })
    if (intent.reference) await admin.from('orders').update({ paymob_order_id: intent.reference }).eq('id', order.id)
    return { ok: true, orderId: order.id, orderNumber: order.order_number, accessToken, redirectUrl: intent.redirectUrl || intent.iframeUrl }
  } catch (e: any) {
    if (ledger) await releaseOrderStock(order.id, 'Payment intent failed')
    await admin.from('orders').update({ status: 'cancelled', payment_status: 'failed' }).eq('id', order.id)
    return { ok: false, error: e?.message || 'payment_intent' }
  }
}

export type OrderAccess = { token?: string | null; allowOwner?: boolean }

export async function getOrderById(orderId: string, access?: OrderAccess) {
  if (!isSupabaseConfigured()) return null
  try {
    const admin = createAdminClient()
    const { data: order } = await admin.from('orders').select('*').eq('id', orderId).maybeSingle()
    if (!order) return null
    let authorized = false
    if (access?.token && verifyOrderAccessToken(orderId, access.token)) authorized = true
    if (!authorized && access?.allowOwner !== false) {
      try { const supabase = await createClient(); const { data: u } = await supabase.auth.getUser(); if (u.user && order.user_id && u.user.id === order.user_id) authorized = true } catch {}
    }
    if (!authorized) return null
    const { data: items } = await admin.from('order_items').select('*').eq('order_id', orderId)
    return { order, items: items || [] }
  } catch { return null }
}

/** Server-only: fetch order without guest token check (trusted internal paths). */
export async function getOrderByIdInternal(orderId: string) {
  if (!isSupabaseConfigured()) return null
  try {
    const admin = createAdminClient()
    const { data: order } = await admin.from('orders').select('*').eq('id', orderId).maybeSingle()
    if (!order) return null
    const { data: items } = await admin.from('order_items').select('*').eq('order_id', orderId)
    return { order, items: items || [] }
  } catch { return null }
}

export async function getMyOrders() {
  if (!isSupabaseConfigured()) return []
  try {
    const supabase = await createClient(); const { data: u } = await supabase.auth.getUser(); if (!u.user) return []
    const { data } = await supabase.from('orders').select('id,order_number,status,payment_status,payment_method,total,created_at,locale').eq('user_id', u.user.id).order('created_at', { ascending: false })
    return data || []
  } catch { return [] }
}

export async function requestOrderCancel(orderId: string): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'not_configured' }
  try {
    const supabase = await createClient(); const { data: u } = await supabase.auth.getUser(); if (!u.user) return { ok: false, error: 'auth' }
    const { data } = await supabase.from('orders').update({ cancel_requested: true, cancel_reason: 'customer_request' }).eq('id', orderId).eq('user_id', u.user.id).eq('status', 'pending').select('id').maybeSingle()
    if (!data) return { ok: false, error: 'not_pending' }
    return { ok: true }
  } catch { return { ok: false, error: 'failed' } }
}
