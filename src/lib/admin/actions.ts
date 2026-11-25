'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { authorize } from './auth'
import { logAdminAction } from './audit'
import { planProductImport, type CsvImportIssue } from './csv'
import { MESSAGE_STATUSES, ORDER_STATUSES, PRODUCT_STATUSES } from './queries'
import { collectFieldErrors, resolveStatus } from './product-form'
import { escapeLike, nextCopySlug, toSlugBase } from './slug'
import { inventoryLedgerEnabled } from '@/lib/inventory/flag'
import { adjustStock, releaseOrderStock, returnOrderStock } from '@/lib/inventory/server'
import {
  cancelStockMessage,
  cancelStockWarning,
  isBenignStockError,
  planCancelStock,
  type CancelStockOutcome,
} from './order-stock'

export type ActionResult = {
  ok: boolean
  error?: string
  message?: string
  /**
   * A success the operator still has to act on (translated from
   * `admin.form.warnings`), e.g. a cancel that could not return stock.
   */
  warning?: string
  /** Per-field message codes, keyed by form input name (`nameEn`, `price`, …). */
  fields?: Record<string, string>
}

const ok = (message?: string): ActionResult => ({ ok: true, message })
const fail = (error: string, fields?: Record<string, string>): ActionResult =>
  fields ? { ok: false, error, fields } : { ok: false, error }

/** Maps a PostgREST/Postgres error to a translation key. */
function errorCode(error: { code?: string; message?: string } | null): string {
  if (!error) return 'failed'
  if (error.code === '23505') return 'duplicate'
  if (error.code === '23503') return 'invalidReference'
  if (error.code === '42501' || /row-level security|permission denied/i.test(error.message ?? '')) return 'forbidden'
  if (error.code === '23514') return 'invalidValue'
  if (/financial_fields_admin_only/.test(error.message ?? '')) return 'financialFields'
  return 'failed'
}

const int = (min: number, max: number) =>
  z.coerce.number().int().min(min).max(max)

const money = z.coerce.number().min(0).max(10_000_000)

function toLocalized(en: unknown, ar: unknown) {
  return { en: String(en ?? '').trim(), ar: String(ar ?? '').trim() }
}

function refresh(locale: string, ...paths: string[]) {
  for (const path of paths) revalidatePath(`/${locale}${path}`)
}

/* -------------------------------------------------------------------------- */
/* Orders                                                                     */
/* -------------------------------------------------------------------------- */

const orderStatusSchema = z.object({
  orderId: z.string().uuid(),
  status: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(500).optional().or(z.literal('')),
  locale: z.enum(['en', 'ar']).default('en'),
})

/**
 * Updates the fulfilment status only. Totals, payment status/state and stock
 * commitment are never accepted from this form; the database trigger
 * `guard_order_financial_fields` rejects them for non-admins as well.
 *
 * Stock and status are written in this order, and only in this order:
 *
 *   1. read the order and decide what the change means for stock
 *      (`planCancelStock`) — a cancel that must return units without a reason
 *      stops here, before anything is written;
 *   2. move the stock (release / `sale_return`) for a cancel;
 *   3. write the new status;
 *   4. write history + audit, then report which of the two happened.
 *
 * It is ledger-first on purpose. The RPCs are idempotent (`release` answers
 * `already_released`/`already_committed`, `sale_return` is absorbed by the
 * `(type, ref_id, product_id)` unique index), so a retry after a failed status
 * write repeats a no-op instead of moving stock twice. It also means a refused
 * movement (a real ledger failure) leaves the order exactly as it was, and the
 * error reaches the form instead of being swallowed.
 *
 * The refund path is deliberately unchanged: it still writes the status first
 * and then returns the units with the note as the reason.
 */
export async function updateOrderStatusAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor', 'support'])
  if (!auth.ok) return fail(auth.error)

  const parsed = orderStatusSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')
  const { orderId, status, note, locale } = parsed.data

  try {
    const supabase = await createClient()
    const { data: before, error: readError } = await supabase
      .from('orders')
      .select('status,order_number,payment_status,stock_committed')
      .eq('id', orderId)
      .maybeSingle()
    if (readError) return fail(errorCode(readError))
    if (!before) return fail('notFound')

    if (before.status === status) return ok('unchanged')
    if (before.status === 'refunded') return fail('terminal')

    const ledger = inventoryLedgerEnabled()
    const reason = (note || '').trim()
    // Putting units back after a refund is a manual decision that follows an
    // inspection, so the admin has to say why.
    if (ledger && status === 'refunded' && !reason) return fail('reasonRequired')

    // Step 1: what does a cancel mean for stock? Decided before any write, so
    // an order that must return units without a reason is refused untouched.
    const cancelPlan =
      ledger && status === 'cancelled'
        ? planCancelStock({
            ledger,
            stockCommitted: Boolean(before.stock_committed),
            currentStatus: before.status,
            reason,
          })
        : null
    if (cancelPlan?.action === 'reason_required') return fail('reasonRequired')

    // Step 2: stock first — see the note above the function for why.
    let stockEffect: string | undefined
    let message: string | undefined
    let warning: string | undefined

    if (cancelPlan && cancelPlan.action !== 'none') {
      if (cancelPlan.action === 'return') {
        const returned = await returnOrderStock(orderId, reason)
        // `not_committed` means the units were never sold: benign, and the
        // cancel still has to go through.
        if (!returned.ok && !isBenignStockError(returned.error)) return fail(returned.error)
        const outcome: CancelStockOutcome = returned.ok ? 'returned' : 'nothing_to_do'
        stockEffect = returned.ok ? 'sale_return' : returned.error
        message = cancelStockMessage(outcome)
      } else if (cancelPlan.action === 'release') {
        const released = await releaseOrderStock(orderId, reason || 'Order cancelled by admin')
        if (!released.ok && !isBenignStockError(released.error)) return fail(released.error)
        const outcome: CancelStockOutcome = released.ok ? 'released' : 'nothing_to_do'
        stockEffect = released.ok ? 'released' : released.error
        message = cancelStockMessage(outcome)
      } else {
        // Committed and already shipped/delivered: the units are sold. Calling
        // release here would only echo `already_committed`, so it is skipped;
        // the operator gets an explicit warning instead of a silent success.
        const outcome: CancelStockOutcome = 'kept_shipped'
        stockEffect = outcome
        message = cancelStockMessage(outcome)
        warning = cancelStockWarning(outcome) ?? undefined
      }
    }

    // Step 3: the status itself.
    const { data: updated, error } = await supabase
      .from('orders')
      .update({ status })
      .eq('id', orderId)
      .select('id,status')
      .maybeSingle()
    if (error) return fail(errorCode(error))
    if (!updated) return fail('forbidden')

    // Refunds keep the behaviour they always had: the status is already saved,
    // then the units come back with the note as the reason (a release is the
    // fallback for an order that was never committed).
    if (ledger && status === 'refunded') {
      const returned = await returnOrderStock(orderId, reason)
      if (returned.ok) {
        stockEffect = 'sale_return'
      } else {
        const released = await releaseOrderStock(orderId, reason)
        stockEffect = released.ok ? 'released' : returned.error
      }
      if (stockEffect && /insufficient|not_committed|already_committed/.test(stockEffect)) {
        console.warn('[admin] stock follow-up for', orderId, 'returned', stockEffect)
      }
    }

    // History is append-only and the anon/user client has no insert policy for
    // it, so this write uses the server-side service client after the checks
    // above. It is best-effort: a failure must not undo the status change.
    try {
      const admin = createAdminClient()
      await admin.from('order_status_history').insert({
        order_id: orderId,
        from_status: before.status,
        to_status: status,
        note: note || null,
        actor: `${auth.session.role}:${auth.session.email ?? auth.session.userId}`,
      })
    } catch (historyError) {
      console.warn('[admin] order history insert skipped:', (historyError as Error).message)
    }

    await logAdminAction(auth.session, {
      action: 'order.status',
      targetTable: 'orders',
      targetId: orderId,
      summary: `${before.order_number}: ${before.status} -> ${status}`,
      before: { status: before.status },
      after: { status, stock: stockEffect },
    })

    refresh(locale, '/admin', '/admin/orders', `/admin/orders/${orderId}`)
    if (message) return warning ? { ok: true, message, warning } : { ok: true, message }
    return ok('statusSaved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

/* -------------------------------------------------------------------------- */
/* Products                                                                   */
/* -------------------------------------------------------------------------- */

const productSchema = z.object({
  id: z.string().uuid().optional().or(z.literal('')),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug'),
  sku: z.string().trim().max(60).optional().or(z.literal('')),
  nameEn: z.string().trim().min(2).max(160),
  nameAr: z.string().trim().min(2).max(160),
  summaryEn: z.string().trim().max(400).optional().or(z.literal('')),
  summaryAr: z.string().trim().max(400).optional().or(z.literal('')),
  descriptionEn: z.string().trim().max(4000).optional().or(z.literal('')),
  descriptionAr: z.string().trim().max(4000).optional().or(z.literal('')),
  price: money,
  discount: z.coerce.number().min(0).max(100).default(0),
  // `stock` is deliberately absent: the form shows it read-only and only the
  // inventory adjustments (a ledger movement with a reason) may change it.
  status: z.enum(PRODUCT_STATUSES),
  categoryId: z.string().uuid(),
  subcategoryId: z.string().uuid().optional().or(z.literal('')),
  brandId: z.string().uuid().optional().or(z.literal('')),
  images: z.string().max(4000).optional().or(z.literal('')),
  isFeatured: z.string().optional(),
  isNew: z.string().optional(),
  locale: z.enum(['en', 'ar']).default('en'),
})

/**
 * Creates or updates a catalogue entry.
 *
 * The submit button's `intent` decides the stored status: "Save as draft"
 * always stores `draft`, "Save and publish" always stores `published`, and a
 * plain save keeps the status select (which defaults to `draft` for a new
 * product). Validation failures come back per field so the form can show them
 * inline in the current locale.
 */
export async function saveProductAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor'])
  if (!auth.ok) return fail(auth.error)

  const parsed = productSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid', collectFieldErrors(parsed.error.issues))
  const v = parsed.data
  const status = resolveStatus(formData.get('intent'), v.status)

  const images = (v.images || '')
    .split(/\r?\n|,/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.length < 500)
    .slice(0, 12)

  const row = {
    slug: v.slug,
    sku: v.sku || null,
    name: toLocalized(v.nameEn, v.nameAr),
    summary: toLocalized(v.summaryEn || v.nameEn, v.summaryAr || v.nameAr),
    description: toLocalized(v.descriptionEn || v.summaryEn || v.nameEn, v.descriptionAr || v.summaryAr || v.nameAr),
    price: v.price,
    discount_percent: v.discount,
    status,
    category_id: v.categoryId,
    subcategory_id: v.subcategoryId || null,
    brand_id: v.brandId || null,
    images,
    is_featured: v.isFeatured === 'on' || v.isFeatured === 'true',
    is_new: v.isNew === 'on' || v.isNew === 'true',
  }

  try {
    const supabase = await createClient()
    if (v.id) {
      const { error } = await supabase.from('products').update(row).eq('id', v.id)
      if (error) return fail(errorCode(error))
      await logAdminAction(auth.session, {
        action: 'product.update',
        targetTable: 'products',
        targetId: v.id,
        summary: row.slug,
        after: { price: row.price, status: row.status },
      })
      refresh(v.locale, '/admin/products', `/admin/products/${v.id}`, '/admin/inventory', '/products', `/products/${row.slug}`)
      return ok('productSaved')
    }

    // A new product starts at zero and gets its first units as an opening
    // adjustment, so every unit on the shelf has a ledger row.
    // stock-guard-allow: a brand-new product has no units to move yet.
    const { data, error } = await supabase.from('products').insert({ ...row, stock: 0 }).select('id').maybeSingle()
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'product.create',
      targetTable: 'products',
      targetId: data?.id ?? null,
      summary: row.slug,
      after: { price: row.price, stock: 0, status: row.status },
    })
    refresh(v.locale, '/admin/products', '/admin/inventory', '/products', `/products/${row.slug}`)
    return ok('productCreated')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

const duplicateIdSchema = z.string().uuid()

/**
 * Creates a draft copy of an existing product.
 *
 * The source is read with the caller's own session, so RLS applies on top of
 * `authorize()`. The copy always lands as `draft`, with no SKU (the column is
 * unique), no featured/new flags, and a slug resolved from a real read of the
 * existing slugs rather than from a failed insert. The source row is untouched.
 */
export async function duplicateProductAction(id: string, locale: string): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor'])
  if (!auth.ok) return fail(auth.error)

  const parsedId = duplicateIdSchema.safeParse(id)
  if (!parsedId.success) return fail('invalid')
  const targetLocale: 'en' | 'ar' = locale === 'ar' ? 'ar' : 'en'

  const supabase = await createClient()
  const { data: source, error: readError } = await supabase
    .from('products')
    .select('*')
    .eq('id', parsedId.data)
    .maybeSingle()
  if (readError) return fail(errorCode(readError))
  if (!source) return fail('notFound')

  const base = toSlugBase(String(source.slug ?? ''))
  const { data: existing, error: slugError } = await supabase
    .from('products')
    .select('slug')
    .like('slug', `${escapeLike(base || 'product')}-copy%`)
  if (slugError) return fail(errorCode(slugError))

  const taken = new Set<string>([
    ...(existing ?? []).map((row) => String(row.slug)),
    String(source.slug ?? ''),
  ])
  const slug = nextCopySlug(base, taken)
  if (!slug) return fail('duplicate')

  // stock-guard-allow: a copy starts empty; cloning units would invent stock.
  const { data: created, error: insertError } = await supabase
    .from('products')
    .insert({
      slug,
      sku: null,
      name: source.name,
      summary: source.summary,
      description: source.description,
      specs: source.specs,
      images: source.images,
      price: source.price,
      discount_percent: source.discount_percent,
      // The copy carries the catalogue data but no units: stock is not cloned.
      stock: 0,
      status: 'draft',
      category_id: source.category_id,
      subcategory_id: source.subcategory_id,
      brand_id: source.brand_id,
      is_featured: false,
      is_new: false,
    })
    .select('id')
    .maybeSingle()
  if (insertError) return fail(errorCode(insertError))
  if (!created?.id) return fail('failed')

  await logAdminAction(auth.session, {
    action: 'product.duplicate',
    targetTable: 'products',
    targetId: created.id,
    summary: `${source.slug} -> ${slug}`,
    before: { slug: source.slug },
    after: { slug, status: 'draft' },
  })

  refresh(targetLocale, '/admin/products', '/admin/inventory', '/products')
  redirect(`/${targetLocale}/admin/products/${created.id}?notice=duplicated`)
}

const stockSchema = z.object({
  productId: z.string().uuid(),
  /** Ledger mode: signed correction, applied as one `adjustment` movement. */
  delta: z.coerce.number().min(-1_000_000).max(1_000_000).optional(),
  reason: z.string().trim().max(280).optional().or(z.literal('')),
  /** Legacy mode (flag off): the absolute count the previous form submitted. */
  stock: int(0, 1_000_000).optional(),
  locale: z.enum(['en', 'ar']).default('en'),
})

/**
 * Stock correction from the dashboard.
 *
 * With the ledger on this is an `adjustment` movement with a mandatory reason and
 * a signed delta — never an absolute overwrite, because two admins editing at
 * once would silently lose the other's count. With the flag off the previous
 * absolute write is kept so the old form keeps working.
 */
export async function updateStockAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor'])
  if (!auth.ok) return fail(auth.error)
  const parsed = stockSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')
  const { productId, locale } = parsed.data

  try {
    const supabase = await createClient()
    const { data: before } = await supabase.from('products').select('stock,slug').eq('id', productId).maybeSingle()
    if (!before) return fail('notFound')

    if (inventoryLedgerEnabled()) {
      const delta = parsed.data.delta
      const reason = (parsed.data.reason ?? '').trim()
      if (delta === undefined || delta === 0) return fail('invalid')
      if (!reason) return fail('reasonRequired')

      const result = await adjustStock({ productId, delta, reason, createdBy: auth.session.userId })
      if (!result.ok) return fail(result.error)

      await logAdminAction(auth.session, {
        action: 'product.adjustment',
        targetTable: 'stock_movements',
        targetId: result.movementId,
        summary: `${before.slug}: ${delta > 0 ? '+' : ''}${delta} (${reason})`,
        before: { stock: before.stock },
        after: { delta, reason },
      })
      refresh(locale, '/admin/inventory', '/admin/products', `/products/${before.slug}`)
      return ok('stockSaved')
    }

    if (parsed.data.stock === undefined) return fail('invalid')
    // stock-guard-allow: legacy absolute write for deployments where the flag is off.
    const { error } = await supabase.from('products').update({ stock: parsed.data.stock }).eq('id', productId)
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'product.stock',
      targetTable: 'products',
      targetId: productId,
      summary: String(before.slug),
      before: { stock: before.stock },
      after: { stock: parsed.data.stock },
    })
    refresh(locale, '/admin/inventory', '/admin/products', `/products/${before.slug}`)
    return ok('stockSaved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

/* -------------------------------------------------------------------------- */
/* Coupons                                                                    */
/* -------------------------------------------------------------------------- */

const couponSchema = z
  .object({
    id: z.string().uuid().optional().or(z.literal('')),
    code: z
      .string()
      .trim()
      .min(3)
      .max(40)
      .regex(/^[A-Za-z0-9_-]+$/, 'code'),
    discountType: z.enum(['percentage', 'fixed']),
    value: money,
    minOrder: money.default(0),
    expiresAt: z.string().trim().max(40).optional().or(z.literal('')),
    usageLimit: z.union([z.literal(''), z.coerce.number().int().min(1).max(1_000_000)]).optional(),
    isActive: z.string().optional(),
    locale: z.enum(['en', 'ar']).default('en'),
  })
  .refine((v) => v.discountType !== 'percentage' || v.value <= 100, { message: 'percentage', path: ['value'] })

export async function saveCouponAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor'])
  if (!auth.ok) return fail(auth.error)
  const parsed = couponSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message === 'percentage' ? 'percentage' : 'invalid')
  }
  const v = parsed.data

  let expiresAt: string | null = null
  if (v.expiresAt) {
    const date = new Date(v.expiresAt)
    if (Number.isNaN(date.getTime())) return fail('invalidDate')
    expiresAt = date.toISOString()
  }

  const row = {
    code: v.code.toUpperCase(),
    discount_type: v.discountType,
    value: v.value,
    min_order: v.minOrder,
    expires_at: expiresAt,
    usage_limit: v.usageLimit === '' || v.usageLimit === undefined ? null : Number(v.usageLimit),
    is_active: v.isActive === 'on' || v.isActive === 'true',
  }

  try {
    const supabase = await createClient()
    const { error } = v.id
      ? await supabase.from('coupons').update(row).eq('id', v.id)
      : await supabase.from('coupons').insert(row)
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: v.id ? 'coupon.update' : 'coupon.create',
      targetTable: 'coupons',
      targetId: v.id || null,
      summary: row.code,
      after: { code: row.code, type: row.discount_type, value: row.value, active: row.is_active },
    })
    refresh(v.locale, '/admin/coupons')
    return ok('couponSaved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

const toggleSchema = z.object({
  id: z.string().uuid(),
  isActive: z.enum(['true', 'false']),
  locale: z.enum(['en', 'ar']).default('en'),
})

export async function setCouponActiveAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor'])
  if (!auth.ok) return fail(auth.error)
  const parsed = toggleSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')
  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from('coupons')
      .update({ is_active: parsed.data.isActive === 'true' })
      .eq('id', parsed.data.id)
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'coupon.active',
      targetTable: 'coupons',
      targetId: parsed.data.id,
      after: { is_active: parsed.data.isActive === 'true' },
    })
    refresh(parsed.data.locale, '/admin/coupons')
    return ok('saved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

/* -------------------------------------------------------------------------- */
/* Shipping + commerce settings                                               */
/* -------------------------------------------------------------------------- */

const shippingSchema = z.object({
  id: z.string().uuid(),
  rate: money,
  minDays: int(0, 60),
  maxDays: int(0, 90),
  isActive: z.string().optional(),
  locale: z.enum(['en', 'ar']).default('en'),
})

export async function updateShippingRateAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor'])
  if (!auth.ok) return fail(auth.error)
  const parsed = shippingSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')
  const v = parsed.data
  if (v.maxDays < v.minDays) return fail('range')

  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from('shipping_rates')
      .update({
        rate: v.rate,
        estimated_days_min: v.minDays,
        estimated_days_max: v.maxDays,
        is_active: v.isActive === 'on' || v.isActive === 'true',
      })
      .eq('id', v.id)
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'shipping.update',
      targetTable: 'shipping_rates',
      targetId: v.id,
      after: { rate: v.rate, min: v.minDays, max: v.maxDays },
    })
    refresh(v.locale, '/admin/shipping', '/checkout')
    return ok('saved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

const commerceSchema = z.object({
  freeShippingThreshold: money,
  locale: z.enum(['en', 'ar']).default('en'),
})

export async function updateCommerceSettingsAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const auth = await authorize(['admin'])
  if (!auth.ok) return fail(auth.error)
  const parsed = commerceSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')

  try {
    const supabase = await createClient()
    const { data: current } = await supabase.from('settings').select('value').eq('key', 'commerce').maybeSingle()
    const value = { currency: 'EGP', ...(current?.value as Record<string, unknown> | null), freeShippingThreshold: parsed.data.freeShippingThreshold }
    const { error } = await supabase.from('settings').upsert({ key: 'commerce', value }, { onConflict: 'key' })
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'settings.commerce',
      targetTable: 'settings',
      targetId: 'commerce',
      after: { freeShippingThreshold: parsed.data.freeShippingThreshold },
    })
    refresh(parsed.data.locale, '/admin/shipping', '/checkout', '/cart')
    return ok('saved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

const companySchema = z.object({
  nameEn: z.string().trim().max(120).optional().or(z.literal('')),
  nameAr: z.string().trim().max(120).optional().or(z.literal('')),
  hotline: z.string().trim().max(40).optional().or(z.literal('')),
  whatsapp: z.string().trim().max(40).optional().or(z.literal('')),
  email: z.string().trim().max(160).optional().or(z.literal('')),
  warranty: z.string().trim().max(80).optional().or(z.literal('')),
  taxId: z.string().trim().max(60).optional().or(z.literal('')),
  crNumber: z.string().trim().max(60).optional().or(z.literal('')),
  locale: z.enum(['en', 'ar']).default('en'),
})

/**
 * Company/invoice details. Only approved values belong here: the form refuses
 * nothing that is blank, and the invoice hides empty fields rather than
 * inventing placeholder tax numbers.
 */
export async function updateCompanySettingsAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const auth = await authorize(['admin'])
  if (!auth.ok) return fail(auth.error)
  const parsed = companySchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')

  try {
    const supabase = await createClient()
    const { data: current } = await supabase.from('settings').select('value').eq('key', 'site').maybeSingle()
    const value = { ...(current?.value as Record<string, unknown> | null), ...parsed.data }
    delete (value as Record<string, unknown>).locale
    const { error } = await supabase.from('settings').upsert({ key: 'site', value }, { onConflict: 'key' })
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'settings.company',
      targetTable: 'settings',
      targetId: 'site',
      // Contact fields are business data, not secrets; tax/CR values are included
      // because the whole point of the audit trail is who changed invoice details.
      after: { nameEn: value.nameEn, hotline: value.hotline, taxId: value.taxId, crNumber: value.crNumber },
    })
    refresh(parsed.data.locale, '/admin/settings')
    return ok('saved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

/* -------------------------------------------------------------------------- */
/* Messages                                                                   */
/* -------------------------------------------------------------------------- */

const messageSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(MESSAGE_STATUSES),
  locale: z.enum(['en', 'ar']).default('en'),
})

export async function updateMessageStatusAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor', 'support'])
  if (!auth.ok) return fail(auth.error)
  const parsed = messageSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')
  try {
    const supabase = await createClient()
    const { error } = await supabase.from('contact_messages').update({ status: parsed.data.status }).eq('id', parsed.data.id)
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'message.status',
      targetTable: 'contact_messages',
      targetId: parsed.data.id,
      after: { status: parsed.data.status },
    })
    refresh(parsed.data.locale, '/admin/messages', '/admin')
    return ok('saved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

/* -------------------------------------------------------------------------- */
/* FAQs                                                                       */
/* -------------------------------------------------------------------------- */

const faqSchema = z.object({
  id: z.string().uuid().optional().or(z.literal('')),
  questionEn: z.string().trim().min(3).max(300),
  questionAr: z.string().trim().min(3).max(300),
  answerEn: z.string().trim().min(3).max(2000),
  answerAr: z.string().trim().min(3).max(2000),
  category: z.string().trim().max(60).optional().or(z.literal('')),
  sortOrder: int(0, 999).default(0),
  isActive: z.string().optional(),
  locale: z.enum(['en', 'ar']).default('en'),
})

export async function saveFaqAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor'])
  if (!auth.ok) return fail(auth.error)
  const parsed = faqSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')
  const v = parsed.data
  const row = {
    question: toLocalized(v.questionEn, v.questionAr),
    answer: toLocalized(v.answerEn, v.answerAr),
    category: v.category || null,
    sort_order: v.sortOrder,
    is_active: v.isActive === 'on' || v.isActive === 'true',
  }
  try {
    const supabase = await createClient()
    const { error } = v.id
      ? await supabase.from('faqs').update(row).eq('id', v.id)
      : await supabase.from('faqs').insert(row)
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: v.id ? 'faq.update' : 'faq.create',
      targetTable: 'faqs',
      targetId: v.id || null,
      summary: row.question.en,
    })
    refresh(v.locale, '/admin/content', '/support')
    return ok('saved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}

/* -------------------------------------------------------------------------- */
/* CSV import (stock/price)                                                   */
/* -------------------------------------------------------------------------- */

export type CsvImportState = {
  ok: boolean
  error?: string
  plan?: {
    rows: number
    updates: number
    issues: CsvImportIssue[]
    applied: boolean
    appliedCount?: number
    skipped?: string[]
  }
}

const MAX_IMPORT_BYTES = 1_000_000
const MAX_IMPORT_APPLY = 500

/**
 * Two-step stock/price import.
 *
 * `intent=preview` validates the file and returns the plan without touching the
 * database. `intent=apply` repeats the same validation, then updates existing
 * products only (never creates or deletes) through the user-scoped client, so
 * the catalogue RLS policy still applies. One audit entry summarises the run.
 */
export async function importProductCsvAction(
  _prev: CsvImportState | null,
  formData: FormData,
): Promise<CsvImportState> {
  const auth = await authorize(['admin', 'editor'])
  if (!auth.ok) return { ok: false, error: auth.error }

  const intent = String(formData.get('intent') ?? 'preview')
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'noFile' }
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: 'tooLarge' }

  let plan
  try {
    plan = planProductImport(await file.text())
  } catch {
    return { ok: false, error: 'badFormat' }
  }
  if ('fatal' in plan) return { ok: false, error: plan.fatal }

  if (intent !== 'apply' || plan.updates.length === 0) {
    return {
      ok: true,
      plan: { rows: plan.rows, updates: plan.updates.length, issues: plan.issues, applied: false },
    }
  }
  if (plan.updates.length > MAX_IMPORT_APPLY) return { ok: false, error: 'tooMany' }

  try {
    const supabase = await createClient()
    const skus = plan.updates.map((row) => row.sku).filter((value): value is string => Boolean(value))
    const slugs = plan.updates.map((row) => row.slug).filter((value): value is string => Boolean(value))

    const bySku = new Map<string, string>()
    const bySlug = new Map<string, string>()
    if (skus.length > 0) {
      const { data } = await supabase.from('products').select('id,sku').in('sku', skus)
      for (const row of data ?? []) if (row.sku) bySku.set(String(row.sku).toLowerCase(), String(row.id))
    }
    if (slugs.length > 0) {
      const { data } = await supabase.from('products').select('id,slug').in('slug', slugs)
      for (const row of data ?? []) bySlug.set(String(row.slug).toLowerCase(), String(row.id))
    }

    const skipped: string[] = []
    const targets: { id: string; price?: number; stock?: number }[] = []
    for (const row of plan.updates) {
      const key = (row.sku ?? row.slug ?? '').toLowerCase()
      const id = row.sku ? bySku.get(key) : bySlug.get(key)
      if (!id) {
        skipped.push(row.sku ?? row.slug ?? '')
        continue
      }
      targets.push({ id, price: row.price, stock: row.stock })
    }

    let appliedCount = 0
    const issues = [...plan.issues]
    const ledger = inventoryLedgerEnabled()

    // Ledger mode turns every stock cell into one adjustment movement, so the
    // import needs the current count to compute the delta.
    const currentStock = new Map<string, number>()
    if (ledger) {
      const ids = targets.map((target) => target.id)
      for (let index = 0; index < ids.length; index += 100) {
        const { data: rows } = await supabase
          .from('products')
          .select('id,stock')
          .in('id', ids.slice(index, index + 100))
        for (const row of rows ?? []) currentStock.set(String(row.id), Number(row.stock))
      }
    }

    for (let index = 0; index < targets.length; index += 25) {
      const chunk = targets.slice(index, index + 25)
      const results = await Promise.all(
        chunk.map(async (target) => {
          const patch: Record<string, number> = {}
          if (target.price !== undefined) patch.price = target.price
          if (target.stock !== undefined && !ledger) patch.stock = target.stock

          if (Object.keys(patch).length > 0) {
            const { error } = await supabase.from('products').update(patch).eq('id', target.id)
            if (error) return error.code ?? 'failed'
          }

          if (ledger && target.stock !== undefined) {
            const delta = target.stock - (currentStock.get(target.id) ?? 0)
            if (delta !== 0) {
              const moved = await adjustStock({
                productId: target.id,
                delta,
                reason: `CSV import (counted ${target.stock})`,
                createdBy: auth.session.userId,
              })
              if (!moved.ok) return moved.error
            }
          }

          return null
        }),
      )
      for (const failure of results) {
        if (failure) issues.push({ line: 0, message: failure === '42501' ? 'forbidden' : 'updateFailed' })
        else appliedCount += 1
      }
    }

    await logAdminAction(auth.session, {
      action: 'product.import',
      targetTable: 'products',
      summary: `${appliedCount} updated, ${skipped.length} not found, ${issues.length} rejected`,
      after: { appliedCount, skipped: skipped.slice(0, 20), rejected: issues.length },
    })

    refresh('en', '/admin/products', '/admin/inventory', '/products')
    refresh('ar', '/admin/products', '/admin/inventory', '/products')

    return {
      ok: true,
      plan: {
        rows: plan.rows,
        updates: plan.updates.length,
        issues,
        applied: true,
        appliedCount,
        skipped: skipped.slice(0, 50),
      },
    }
  } catch (error) {
    return { ok: false, error: (error as Error).message || 'failed' }
  }
}

/* -------------------------------------------------------------------------- */
/* Staff roles                                                                */
/* -------------------------------------------------------------------------- */

const roleSchema = z.object({
  profileId: z.string().uuid(),
  role: z.enum(['admin', 'editor', 'support', 'customer']),
  locale: z.enum(['en', 'ar']).default('en'),
})

/**
 * Admin-only role assignment. Admins cannot change their own role here, which
 * prevents an accidental lockout and blocks self-escalation paths through the
 * dashboard. RLS (`profiles_update_own` + `is_admin()`) is the second gate.
 */
export async function updateStaffRoleAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin'])
  if (!auth.ok) return fail(auth.error)
  const parsed = roleSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')
  if (parsed.data.profileId === auth.session.userId) return fail('selfRole')

  try {
    const supabase = await createClient()
    const { data: before } = await supabase.from('profiles').select('role').eq('id', parsed.data.profileId).maybeSingle()
    const { error } = await supabase.from('profiles').update({ role: parsed.data.role }).eq('id', parsed.data.profileId)
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'staff.role',
      targetTable: 'profiles',
      targetId: parsed.data.profileId,
      before: { role: before?.role ?? null },
      after: { role: parsed.data.role },
    })
    refresh(parsed.data.locale, '/admin/staff')
    return ok('saved')
  } catch (error) {
    return fail((error as Error).message || 'failed')
  }
}
