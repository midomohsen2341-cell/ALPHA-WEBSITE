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

export type ActionResult = {
  ok: boolean
  error?: string
  message?: string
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

    const { data: updated, error } = await supabase
      .from('orders')
      .update({ status })
      .eq('id', orderId)
      .select('id,status')
      .maybeSingle()
    if (error) return fail(errorCode(error))
    if (!updated) return fail('forbidden')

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
      after: { status },
    })

    refresh(locale, '/admin', '/admin/orders', `/admin/orders/${orderId}`)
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
  stock: int(0, 1_000_000),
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
    stock: v.stock,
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
        after: { price: row.price, stock: row.stock, status: row.status },
      })
      refresh(v.locale, '/admin/products', `/admin/products/${v.id}`, '/admin/inventory', '/products', `/products/${row.slug}`)
      return ok('productSaved')
    }

    const { data, error } = await supabase.from('products').insert(row).select('id').maybeSingle()
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'product.create',
      targetTable: 'products',
      targetId: data?.id ?? null,
      summary: row.slug,
      after: { price: row.price, stock: row.stock, status: row.status },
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
      stock: source.stock,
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
  stock: int(0, 1_000_000),
  locale: z.enum(['en', 'ar']).default('en'),
})

export async function updateStockAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(['admin', 'editor'])
  if (!auth.ok) return fail(auth.error)
  const parsed = stockSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return fail('invalid')

  try {
    const supabase = await createClient()
    const { data: before } = await supabase.from('products').select('stock,slug').eq('id', parsed.data.productId).maybeSingle()
    if (!before) return fail('notFound')
    const { error } = await supabase
      .from('products')
      .update({ stock: parsed.data.stock })
      .eq('id', parsed.data.productId)
    if (error) return fail(errorCode(error))
    await logAdminAction(auth.session, {
      action: 'product.stock',
      targetTable: 'products',
      targetId: parsed.data.productId,
      summary: String(before.slug),
      before: { stock: before.stock },
      after: { stock: parsed.data.stock },
    })
    refresh(parsed.data.locale, '/admin/inventory', '/admin/products', `/products/${before.slug}`)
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
    for (let index = 0; index < targets.length; index += 25) {
      const chunk = targets.slice(index, index + 25)
      const results = await Promise.all(
        chunk.map(async (target) => {
          const patch: Record<string, number> = {}
          if (target.price !== undefined) patch.price = target.price
          if (target.stock !== undefined) patch.stock = target.stock
          const { error } = await supabase.from('products').update(patch).eq('id', target.id)
          return error ? error.code ?? 'failed' : null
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
