/**
 * Staging end-to-end harness for the inventory ledger (phase 1).
 *
 *   STAGING_CONFIRM=alpha-staging node scripts/staging-e2e.mjs preflight
 *   STAGING_CONFIRM=alpha-staging node scripts/staging-e2e.mjs a
 *   ...  c | d | e | f | g | h | i | guard | j-setup | j-verify | k | m | l | legacy | rls | release | all
 *
 * `l` is the only mode that needs the app: it posts to a running `next dev` on
 * E2E_APP_URL with E2E_PAYMOB_HMAC_SECRET (a random staging-only value). It
 * exercises the webhook HANDLER LOGIC, not a real Paymob signature.
 *
 * Safety rules baked in, in this order:
 *
 *   1. Credentials come from `.env.staging.local` only. `.env.local` and
 *      `.env.production` are opened for one purpose: to learn their Supabase
 *      URL, so this script can refuse to run against a project that is also
 *      configured as production. Every other line of those files is dropped
 *      before it is looked at — no production key is ever read into a variable.
 *   2. `STAGING_CONFIRM=alpha-staging` must be set in the process environment.
 *      A file cannot grant that; a human has to type it.
 *   3. This script never runs DDL, never runs arbitrary SQL and never writes
 *      `products.stock` directly. It writes orders the way `placeOrder` does
 *      and it moves stock only through the ledger RPCs.
 *
 * Why orders are created here instead of by calling the server action: the
 * harness runs outside Next, and `placeOrder` reads `headers()` (rate limit)
 * which only exists inside a request. So `createOrderLikePlaceOrder` below
 * repeats the same steps in the same order as
 * `src/lib/commerce/actions.ts` (resolve items -> cached stock check -> insert
 * order -> insert items -> reserve -> confirm/release), against the same RPCs
 * and the same tables. The differences are called out where they matter.
 *
 * Exit codes: 0 every check passed, 1 something failed, 2 configuration
 * refused, 3 blocked (missing key / missing staging fixture).
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

/* -------------------------------------------------------------------------- */
/* 0. Guard                                                                   */
/* -------------------------------------------------------------------------- */

const STAGING_FILE = '.env.staging.local'
const URL_ONLY_FILES = ['.env.local', '.env.production', '.env.production.local']
const CONFIRM = 'alpha-staging'

function parseEnvFile(file) {
  const abs = path.resolve(process.cwd(), file)
  if (!fs.existsSync(abs)) return null
  const env = {}
  for (const raw of fs.readFileSync(abs, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const at = line.indexOf('=')
    if (at < 1) continue
    env[line.slice(0, at).trim()] = line.slice(at + 1).trim().replace(/^['"]|['"]$/g, '')
  }
  return env
}

/**
 * Reads only the Supabase URL lines of a file and throws the rest away.
 * The values of every other variable are never assigned to anything.
 */
function supabaseUrlsOnly(file) {
  const abs = path.resolve(process.cwd(), file)
  if (!fs.existsSync(abs)) return []
  const urls = []
  for (const raw of fs.readFileSync(abs, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const at = line.indexOf('=')
    if (at < 1) continue
    const name = line.slice(0, at).trim()
    if (!/SUPABASE_URL$/i.test(name)) continue
    const value = line.slice(at + 1).trim().replace(/^['"]|['"]$/g, '')
    if (value) urls.push({ file, name, origin: originOf(value) })
  }
  return urls
}

function originOf(value) {
  try {
    return new URL(value).origin.toLowerCase()
  } catch {
    return ''
  }
}

function refuse(message) {
  console.error(`REFUSED: ${message}`)
  console.error('Nothing was contacted and nothing was changed.')
  process.exit(2)
}

const staging = parseEnvFile(STAGING_FILE)
const stagingUrl = staging?.STAGING_SUPABASE_URL ?? ''
const stagingKey = staging?.STAGING_SUPABASE_SERVICE_ROLE_KEY ?? ''
const anonKey = staging?.STAGING_SUPABASE_ANON_KEY ?? ''

if (!stagingUrl || !stagingKey) {
  refuse(
    `missing STAGING_SUPABASE_URL / STAGING_SUPABASE_SERVICE_ROLE_KEY in ${STAGING_FILE}. ` +
      'Create that git-ignored file; this script never falls back to .env.local.',
  )
}
if (!/^https?:\/\//i.test(stagingUrl)) refuse(`STAGING_SUPABASE_URL in ${STAGING_FILE} is not an http(s) URL.`)

const stagingOrigin = originOf(stagingUrl)
if (!stagingOrigin) refuse('could not normalise the staging URL.')

const productionOrigins = []
for (const file of URL_ONLY_FILES) for (const entry of supabaseUrlsOnly(file)) productionOrigins.push(entry)
const clash = productionOrigins.find((entry) => entry.origin === stagingOrigin)
if (clash) {
  refuse(
    `the staging URL is the same project as ${clash.name} in ${clash.file}. ` +
      'This harness must never touch a project that is also configured as production.',
  )
}

if ((process.env.STAGING_CONFIRM ?? '').trim() !== CONFIRM) {
  refuse(
    `STAGING_CONFIRM must be "${CONFIRM}" in the process environment. ` +
      'Set it inline for the command; do not add it to a file.',
  )
}

console.log(`staging project accepted: ${stagingOrigin} (from ${STAGING_FILE})`)
console.log(
  productionOrigins.length
    ? `checked against ${productionOrigins.length} production URL entr(ies) in ${URL_ONLY_FILES.join(', ')}`
    : `no production URL entries found in ${URL_ONLY_FILES.join(', ')} (nothing to collide with)`,
)

/* -------------------------------------------------------------------------- */
/* Infrastructure                                                             */
/* -------------------------------------------------------------------------- */

const db = createClient(stagingUrl, stagingKey, { auth: { persistSession: false, autoRefreshToken: false } })

const TEST_SLUG = process.env.STAGING_TEST_PRODUCT_SLUG || 'stg-test-product'
const SECOND_SLUG_OVERRIDE = (process.env.E2E_SECOND_SLUG || '').trim()
const SECOND_SLUG = SECOND_SLUG_OVERRIDE || 'stg-test-product-2'
/** Where SECOND_SLUG came from, for the BLOCKED messages. */
const SECOND_SLUG_SOURCE = SECOND_SLUG_OVERRIDE ? 'E2E_SECOND_SLUG' : 'the default slug'
const PRODUCT_ID_OVERRIDE = (process.env.STAGING_TEST_PRODUCT_ID || '').trim()
// Must be one of the `EGYPT_GOVERNORATES` ids, which is what `placeOrder`
// validates and what `shipping_rates.governorate` stores ('Cairo', not 'cairo').
const GOVERNORATE = 'Cairo'

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`)
}
function info(line) {
  console.log(`      ${line}`)
}
function summarize() {
  const failed = results.filter((r) => !r.ok)
  console.log(`\nRESULT ${results.length - failed.length}/${results.length} checks passed`)
  if (failed.length) {
    for (const f of failed) console.error(`  FAILED: ${f.name}${f.detail ? ` — ${f.detail}` : ''}`)
  }
  // A mode that reported BLOCKED (3) keeps that code so a partial run is never
  // mistaken for a green one.
  if (process.exitCode !== 3) process.exitCode = failed.length ? 1 : 0
}

/** PostgREST error -> the stable code our server wrapper would report. */
function codeOf(error) {
  const text = String(error?.message ?? error ?? '').trim()
  const known = [
    'insufficient_stock',
    'insufficient_reserved',
    'insufficient_on_hand',
    'reserved_exceeds_on_hand',
    'quantity_required',
    'quantity_must_be_positive',
    'reason_required',
    'order_not_found',
    'not_committed',
    'already_committed',
    'reservation_already_released',
    'warehouse_not_found',
    'unsupported_movement_type',
  ]
  return known.find((k) => text.includes(k)) ?? (text || 'unknown')
}

async function rpc(name, args) {
  const { data, error } = await db.rpc(name, args)
  if (error) return { ok: false, error: codeOf(error), raw: error.message }
  // jsonb-returning RPCs
  if (data && typeof data === 'object' && !Array.isArray(data) && 'ok' in data) {
    // Keep the whole jsonb on failure too: a refusal carries flags such as
    // `late_confirm` that the checks need to see.
    if (data.ok !== true) return { ok: false, error: codeOf(data.error), data }
    return { ok: true, ...data, data }
  }
  return { ok: true, data }
}

async function must(label, promise) {
  const out = await promise
  if (out?.error) throw new Error(`${label}: ${out.error.message ?? out.error}`)
  return out?.data
}

let product = null
async function loadProduct() {
  if (product) return product
  const { data, error } = await db
    .from('products')
    .select('id,slug,sku,name,price,discount_percent,stock,status')
    .eq('slug', TEST_SLUG)
    .maybeSingle()
  if (error) throw new Error(`products: ${error.message}`)
  if (!data) throw new Error(`staging product "${TEST_SLUG}" not found — cannot run the harness`)
  if (PRODUCT_ID_OVERRIDE && PRODUCT_ID_OVERRIDE !== data.id) {
    throw new Error(`STAGING_TEST_PRODUCT_ID=${PRODUCT_ID_OVERRIDE} does not match slug ${TEST_SLUG} (${data.id})`)
  }
  product = data
  return product
}

/**
 * The second published product scenario F needs ("first line fine, second line
 * short"). Created on demand with the same category as the main fixture and
 * `stock` 0, then filled through `adjust_stock`, so the cache never drifts from
 * the ledger.
 */
let secondProduct = null
async function loadSecondProduct({ create = false } = {}) {
  if (secondProduct) return secondProduct
  const cols = 'id,slug,sku,name,price,discount_percent,stock,status'
  const { data, error } = await db.from('products').select(cols).eq('slug', SECOND_SLUG).maybeSingle()
  if (error) throw new Error(`products: ${error.message}`)
  if (data) {
    // Never republish from a read-only scenario; only the seed step repairs the
    // fixture. F reports the status instead of changing it.
    secondProduct = data
    return secondProduct
  }
  if (!create) return null

  const { data: base, error: baseError } = await db
    .from('products')
    .select('category_id')
    .eq('slug', TEST_SLUG)
    .maybeSingle()
  if (baseError) throw new Error(`products: ${baseError.message}`)
  if (!base?.category_id) throw new Error(`cannot clone a category from ${TEST_SLUG}`)

  const { data: inserted, error: insertError } = await db
    .from('products')
    .insert({
      category_id: base.category_id,
      slug: SECOND_SLUG,
      sku: 'STG-E2E-2',
      name: { en: 'Staging E2E product 2', ar: 'منتج اختبار 2' },
      description: { en: 'Fixture for the two-line scenario.', ar: 'منتج لاختبار السطر الثاني.' },
      price: 150,
      // The cache starts empty and is filled only through adjust_stock below.
      stock: 0,
      status: 'published',
    })
    .select(cols)
    .single()
  if (insertError || !inserted) {
    // A concurrent run may have created it first.
    const { data: again } = await db.from('products').select(cols).eq('slug', SECOND_SLUG).maybeSingle()
    if (!again) throw new Error(`could not create ${SECOND_SLUG}: ${insertError?.message ?? 'no row'}`)
    secondProduct = again
    return secondProduct
  }
  info(`created fixture product ${SECOND_SLUG} (${inserted.id}) with stock 0`)
  secondProduct = inserted
  return secondProduct
}

/** Sum of every stock_levels row for a product, plus the cached int column. */
async function snapshot(productId) {
  const { data, error } = await db
    .from('stock_levels')
    .select('on_hand,reserved,warehouse_id')
    .eq('product_id', productId)
  if (error) throw new Error(`stock_levels: ${error.message}`)
  const onHand = (data ?? []).reduce((s, r) => s + Number(r.on_hand), 0)
  const reserved = (data ?? []).reduce((s, r) => s + Number(r.reserved), 0)
  const { data: p } = await db.from('products').select('stock').eq('id', productId).maybeSingle()
  return {
    onHand: round(onHand),
    reserved: round(reserved),
    available: round(onHand - reserved),
    rows: (data ?? []).length,
    cache: Number(p?.stock ?? NaN),
  }
}

function round(n) {
  return Math.round(Number(n) * 1000) / 1000
}

async function movements(refId) {
  const { data, error } = await db
    .from('stock_movements')
    .select('id,type,quantity,ref_type,ref_id,reason,created_at')
    .eq('ref_id', refId)
    .order('created_at', { ascending: true })
  if (error) throw new Error(`stock_movements: ${error.message}`)
  return data ?? []
}

function tally(list) {
  const out = {}
  for (const m of list) out[m.type] = (out[m.type] ?? 0) + 1
  return out
}
function describe(list) {
  return list.map((m) => `${m.type} ${m.quantity}`).join(', ') || 'none'
}

/* -------------------------------------------------------------------------- */
/* Order creation, mirroring src/lib/commerce/actions.ts                      */
/* -------------------------------------------------------------------------- */

function orderNumber() {
  return `E2E-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${Math.random()
    .toString(36)
    .slice(2, 7)
    .toUpperCase()}`
}

async function shippingFor(subtotal) {
  let rate = 85
  let freeThreshold = 5000
  const { data: setting } = await db.from('settings').select('value').eq('key', 'commerce').maybeSingle()
  const v = setting?.value?.freeShippingThreshold
  if (typeof v === 'number') freeThreshold = v
  const { data } = await db
    .from('shipping_rates')
    .select('rate,estimated_days_min,estimated_days_max')
    .eq('governorate', GOVERNORATE)
    .is('city', null)
    .eq('is_active', true)
    .maybeSingle()
  if (data) rate = Number(data.rate)
  if (subtotal >= freeThreshold) rate = 0
  return rate
}

/**
 * The exact inventory-relevant part of `placeOrder`. `ledger: false` keeps the
 * legacy branch (products.stock via commit_order_stock) so step 3's flag-off
 * comparison uses the same code.
 */
async function createOrderLikePlaceOrder({
  items,
  paymentMethod = 'cod',
  ledger = true,
  label = '',
  // `placeOrder` merges two cart entries for the same product into one line;
  // `duplicateLines` keeps them so the guard mode can prove the RPC aggregates.
  duplicateLines = false,
  // The cached `products.stock` read is only a fast path. `bypassCache` models a
  // stale cache so the ledger RPC is the thing that decides (scenario F).
  bypassCache = false,
}) {
  const admin = db
  const slugs = items.map((i) => i.slug)
  const { data: rows, error } = await admin
    .from('products')
    .select('id,slug,sku,name,price,discount_percent,stock,status')
    .in('slug', slugs)
    .eq('status', 'published')
  if (error) return { ok: false, error: 'products' }
  const bySlug = new Map((rows ?? []).map((p) => [p.slug, p]))

  const resolvedLines = []
  for (const item of items) {
    const p = bySlug.get(item.slug)
    if (!p) return { ok: false, error: 'product_missing' }
    const unit = round(Number(p.price) * (1 - Number(p.discount_percent ?? 0) / 100))
    resolvedLines.push({
      productId: p.id,
      slug: p.slug,
      name: p.name,
      sku: p.sku || null,
      quantity: item.quantity,
      unitPrice: unit,
      stock: typeof p.stock === 'number' ? p.stock : undefined,
    })
  }

  // Same aggregation as `placeOrder`: one line per product before anything else
  // looks at the total.
  let resolved = resolvedLines
  if (!duplicateLines) {
    const order = []
    const bySlug = new Map()
    for (const line of resolvedLines) {
      const seen = bySlug.get(line.slug)
      if (!seen) {
        bySlug.set(line.slug, { ...line })
        order.push(line.slug)
        continue
      }
      bySlug.set(line.slug, { ...seen, quantity: seen.quantity + line.quantity })
    }
    resolved = order.map((slug) => bySlug.get(slug))
  }

  // validateStock(): the cached fast path. The RPC is the authority.
  if (!bypassCache) {
    for (const line of resolved) {
      if (typeof line.stock === 'number' && line.stock >= 0 && line.quantity > line.stock) {
        return { ok: false, error: 'stock', stage: 'cached_stock', line: line.slug }
      }
    }
  }

  const subtotal = round(resolved.reduce((s, l) => s + l.unitPrice * l.quantity, 0))
  const shipping = await shippingFor(subtotal)

  const { data: order, error: oerr } = await admin
    .from('orders')
    .insert({
      order_number: orderNumber(),
      user_id: null,
      status: 'pending',
      payment_method: paymentMethod,
      payment_status: 'pending',
      customer_name: 'E2E Harness',
      customer_email: null,
      customer_phone: '+201000000000',
      governorate: GOVERNORATE,
      city: 'Cairo',
      street: 'Harness street 1',
      shipping_notes: label ? `e2e: ${label}` : 'e2e',
      subtotal,
      discount_amount: 0,
      shipping_cost: shipping,
      total: round(subtotal + shipping),
      coupon_code: null,
      locale: 'en',
    })
    .select('id,order_number')
    .single()
  if (oerr || !order) return { ok: false, error: `create_order: ${oerr?.message ?? 'no row'}` }

  const { error: ierr } = await admin.from('order_items').insert(
    resolved.map((l) => ({
      order_id: order.id,
      product_id: l.productId,
      product_slug: l.slug,
      name: l.name,
      sku: l.sku,
      unit_price: l.unitPrice,
      quantity: l.quantity,
      line_total: round(l.unitPrice * l.quantity),
    })),
  )
  if (ierr) {
    await admin.from('orders').update({ status: 'cancelled', payment_status: 'cancelled' }).eq('id', order.id)
    return { ok: false, error: 'create_items' }
  }

  const base = { orderId: order.id, orderNumber: order.order_number, subtotal, resolved, total: round(subtotal + shipping) }

  if (ledger) {
    const reserved = await rpc('reserve_order_stock', { p_order_id: order.id })
    if (!reserved.ok) {
      await admin.from('orders').update({ status: 'cancelled', payment_status: 'cancelled' }).eq('id', order.id)
      return { ok: false, error: 'stock', stage: 'reserve', ledgerError: reserved.error, ...base }
    }
  }

  if (paymentMethod === 'cod') {
    if (ledger) {
      const committed = await rpc('confirm_order_stock', { p_order_id: order.id })
      if (!committed.ok) {
        await rpc('release_order_stock', { p_order_id: order.id, p_reason: 'COD confirmation failed' })
        await admin.from('orders').update({ status: 'cancelled', payment_status: 'failed' }).eq('id', order.id)
        return { ok: false, error: 'stock_commit', ...base }
      }
    } else {
      const { data: commit } = await admin.rpc('commit_order_stock', { p_order_id: order.id })
      if (commit && commit.ok === false) {
        await admin.from('orders').update({ status: 'cancelled', payment_status: 'failed' }).eq('id', order.id)
        return { ok: false, error: 'stock_commit', ...base }
      }
    }
    await admin.from('orders').update({ status: 'confirmed' }).eq('id', order.id).eq('status', 'pending')
    await admin.from('order_status_history').insert({
      order_id: order.id,
      from_status: 'pending',
      to_status: 'confirmed',
      note: 'COD order placed (e2e)',
      actor: 'system',
    })
  } else {
    await admin.from('order_status_history').insert({
      order_id: order.id,
      from_status: null,
      to_status: 'pending',
      note: 'Awaiting payment (e2e)',
      actor: 'system',
    })
  }
  return { ok: true, ...base }
}

async function order(orderId) {
  const { data } = await db.from('orders').select('*').eq('id', orderId).maybeSingle()
  return data
}
async function cancelOrder(orderId, note) {
  await db.from('orders').update({ status: 'cancelled' }).eq('id', orderId)
  return rpc('release_order_stock', { p_order_id: orderId, p_reason: note })
}

/** Seed +3 the way the task asks: through adjust_stock, with a reason. */
async function seedUnits(n = 3, target = null, reason = 'e2e seed') {
  const p = target ?? (await loadProduct())
  const before = await snapshot(p.id)
  const out = await rpc('adjust_stock', {
    p_product_id: p.id,
    p_quantity: n,
    p_reason: reason,
    p_warehouse_id: null,
    p_created_by: null,
  })
  const after = await snapshot(p.id)
  return { ok: out.ok, error: out.error, before, after, movementId: out.data }
}

/* -------------------------------------------------------------------------- */
/* Modes                                                                      */
/* -------------------------------------------------------------------------- */

const modes = {}

modes.preflight = async () => {
  console.log('\n== preflight (read-only) ==')

  const { error: tableError } = await db.from('stock_levels').select('product_id').limit(1)
  if (tableError) {
    console.log(`BLOCKED: stock_levels is not readable (${tableError.message})`)
    console.log('The phase-1 migration is probably not applied on staging; nothing else can run.')
    process.exitCode = 3
    return
  }
  check('ledger tables are present on staging', true)

  const { data: warehouses } = await db.from('warehouses').select('id,code,is_default,is_active')
  const def = (warehouses ?? []).find((w) => w.is_default && w.is_active)
  check('a default active warehouse exists', Boolean(def), `${(warehouses ?? []).length} warehouse row(s)`)
  if (def) info(`default warehouse: code=${def.code} id=${def.id}`)

  const { data: settings } = await db.from('settings').select('key,value')
  const commerce = (settings ?? []).find((s) => s.key === 'commerce')
  check('settings.commerce exists', Boolean(commerce), commerce ? JSON.stringify(commerce.value) : 'missing')
  if (!commerce) {
    info('until it exists, getShippingQuote falls back to freeShippingThreshold=5000.')
    info('suggested (you run it):')
    info(
      "  insert into public.settings (key, value) values ('commerce', '{\"freeShippingThreshold\":5000}'::jsonb) " +
        'on conflict (key) do nothing;',
    )
  }

  const { data: rates } = await db.from('shipping_rates').select('governorate,city,rate,is_active')
  const blanks = (rates ?? []).filter((r) => r.city !== null && r.city.trim() === '')
  const govRates = (rates ?? []).filter((r) => r.city === null && r.is_active)
  info(`active governorate rates: ${govRates.map((r) => `${r.governorate}=${r.rate}`).join(', ') || 'none'}`)
  info(`all rate governorates: ${[...new Set((rates ?? []).map((r) => `${r.governorate}/${r.city === null ? 'null' : r.city === '' ? "''" : r.city}`))].join(', ')}`)
  // A governorate-level rate is the row with `city is null`. A blank string is a
  // different value, so it is invisible to getShippingQuote() and the quote falls
  // back to 85 without an error.
  check(
    'governorate-level rates use NULL, not a blank city',
    blanks.length === 0,
    blanks.length ? `${blanks.length} row(s) with city='' — apply 20261121000004_shipping_rates_null_city.sql` : 'ok',
  )
  check(
    `exactly one governorate-level rate exists for "${GOVERNORATE}"`,
    (rates ?? []).filter((r) => r.city === null && r.governorate === GOVERNORATE).length === 1,
    `${(rates ?? []).filter((r) => r.city === null && r.governorate === GOVERNORATE).length} row(s)`,
  )
  check(
    `an active shipping rate exists for "${GOVERNORATE}"`,
    govRates.some((r) => r.governorate === GOVERNORATE),
    `${govRates.length} active governorate rate(s) of ${(rates ?? []).length} row(s)`,
  )
  if (govRates.some((r) => r.governorate === GOVERNORATE)) {
    info(`resolved ${GOVERNORATE} shipping (subtotal 0): ${await shippingFor(0)} EGP`)
  }
  if (!govRates.some((r) => r.governorate === GOVERNORATE)) {
    info('required columns: governorate text, city text null, rate numeric, estimated_days_min int,')
    info('                  estimated_days_max int (>= min), is_active bool')
    info('suggested (you run it):')
    // `on conflict (governorate, city)` cannot see a NULL city, so the guard is
    // an explicit NOT EXISTS (the one-default-per-governorate index enforces it).
    info('  insert into public.shipping_rates ')
    info('    (governorate, city, rate, estimated_days_min, estimated_days_max, is_active)')
    info(`  select '${GOVERNORATE}', null, 85, 2, 5, true`)
    info(`   where not exists (select 1 from public.shipping_rates where governorate = '${GOVERNORATE}' and city is null);`)
  }

  const p = await loadProduct()
  info(`test product: ${p.slug} id=${p.id} status=${p.status} cache.stock=${p.stock}`)
  const snap = await snapshot(p.id)
  info(
    `ledger: on_hand=${snap.onHand} reserved=${snap.reserved} available=${snap.available} ` +
      `levels_rows=${snap.rows} cache=${snap.cache}`,
  )
  check('test product is published', p.status === 'published')
  check('cache matches the ledger for the test product', snap.cache === Math.max(0, Math.floor(snap.available)))

  const { data: zero } = await db.from('products').select('id,slug,stock,status').eq('stock', 0).limit(5)
  info(`zero-stock products available for scenario G: ${(zero ?? []).map((z) => z.slug).join(', ') || 'none'}`)
  const { data: published } = await db
    .from('products')
    .select('slug,stock,fulfillment_mode')
    .eq('status', 'published')
    .order('stock', { ascending: false })
    .limit(15)
  for (const row of published ?? []) info(`  product ${row.slug} stock=${row.stock} mode=${row.fulfillment_mode}`)

  check('STAGING_SUPABASE_ANON_KEY present for the RLS check', Boolean(anonKey), anonKey ? 'yes' : 'missing')
}

modes.seed = async () => {
  console.log('\n== seed (+3 on the main fixture, +5 on the second product) ==')
  const out = await seedUnits(3)
  check('adjust_stock +3 accepted', out.ok, out.error ?? `movement ${out.movementId}`)
  info(`on_hand ${out.before.onHand} -> ${out.after.onHand}; cache ${out.before.cache} -> ${out.after.cache}`)
  check('cache follows the ledger', out.after.cache === Math.floor(out.after.available), `cache=${out.after.cache}`)

  // Scenario F needs a second published product whose line is short. It is
  // created with stock 0 and then filled through adjust_stock only.
  const second = await loadSecondProduct({ create: true })
  if (second.status !== 'published') {
    await db.from('products').update({ status: 'published' }).eq('id', second.id)
    second.status = 'published'
    info(`${second.slug} was not published; set status=published for the fixture`)
  }
  const secondBefore = await snapshot(second.id)
  const secondSeed = await seedUnits(5, second, 'e2e seed (second product)')
  check(
    `adjust_stock +5 on ${SECOND_SLUG} accepted`,
    secondSeed.ok,
    secondSeed.error ?? `movement ${secondSeed.movementId}`,
  )
  const secondAfter = await snapshot(second.id)
  info(`${SECOND_SLUG}: on_hand ${secondBefore.onHand} -> ${secondAfter.onHand}; available=${secondAfter.available}`)
  check(
    `${SECOND_SLUG} has at least 5 available for scenario F`,
    secondAfter.available >= 5,
    `available=${secondAfter.available}`,
  )
  check('second product cache follows the ledger', secondAfter.cache === Math.floor(secondAfter.available), `cache=${secondAfter.cache}`)
  console.log(`  SECOND_PRODUCT_ID=${second.id}`)
}

modes.a = async () => {
  console.log('\n== A: COD order for one unit ==')
  const p = await loadProduct()
  const before = await snapshot(p.id)
  const res = await createOrderLikePlaceOrder({ items: [{ slug: p.slug, quantity: 1 }], paymentMethod: 'cod', label: 'A' })
  check('order created', res.ok, res.ok ? `order ${res.orderNumber}` : String(res.error ?? res.ledgerError))
  if (!res.ok) return
  const o = await order(res.orderId)
  const moves = await movements(res.orderId)
  const after = await snapshot(p.id)
  info(`ledger movement(s): ${describe(moves)}`)
  info(`before on_hand=${before.onHand} reserved=${before.reserved} | after on_hand=${after.onHand} reserved=${after.reserved} cache=${after.cache}`)
  info(`order status=${o.status} payment=${o.payment_status}/${o.payment_method} stock_committed=${o.stock_committed}`)

  const t = tally(moves)
  check('one reserve movement', t.reserve === 1)
  check('one release movement (confirm turns the hold into a sale)', t.release === 1)
  check('one sale movement', t.sale === 1)
  check('no other movement type', Object.keys(t).every((k) => ['reserve', 'release', 'sale'].includes(k)))
  check('available dropped by exactly 1', round(before.available - after.available) === 1, `${before.available} -> ${after.available}`)
  // Measured against this run's own baseline: a hold left behind by an earlier
  // scenario or run is not this order's doing, so it must not fail A — and the
  // delta still catches a second unit that stayed reserved.
  check(
    'reserved back to the pre-scenario baseline',
    after.reserved === before.reserved,
    `${before.reserved} -> ${after.reserved}`,
  )
  check('orders.stock_committed = true', o.stock_committed === true)
  check('cache.stock = floor(available)', after.cache === Math.floor(after.available), `cache=${after.cache}`)

  // B: replay the confirmation.
  console.log('\n== B: replay confirm_order_stock on the same order ==')
  const replay = await rpc('confirm_order_stock', { p_order_id: res.orderId })
  const moves2 = await movements(res.orderId)
  const after2 = await snapshot(p.id)
  check('replay reports ok', replay.ok, JSON.stringify(replay.data ?? replay.error))
  check('replay reports idempotent=true', replay.ok && replay.data?.idempotent === true)
  check('no new movement on replay', moves2.length === moves.length, `${moves.length} -> ${moves2.length}`)
  check('stock unchanged on replay', after2.onHand === after.onHand && after2.cache === after.cache)

  console.log(`  ORDER_A=${res.orderId}`)
}

modes.c = async () => {
  console.log('\n== C: cancel an unpaid (card, pending) order ==')
  const p = await loadProduct()
  const before = await snapshot(p.id)
  const created = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: 1 }],
    paymentMethod: 'paymob_card',
    label: 'C',
  })
  check('pending card order created', created.ok, created.ok ? created.orderNumber : String(created.error))
  if (!created.ok) return
  const held = await snapshot(p.id)
  check('reservation is held', held.reserved === round(before.reserved + 1), `reserved=${held.reserved}`)
  check('available dropped while held', round(before.available - held.available) === 1)

  // The admin cancel path (src/lib/admin/actions.ts) sets the status and then
  // releases through the same RPC.
  const released = await cancelOrder(created.orderId, 'Order cancelled by admin (e2e)')
  const after = await snapshot(p.id)
  const moves = await movements(created.orderId)
  info(`movement(s): ${describe(moves)}`)
  check('release succeeded', released.ok, released.error ?? '')
  // Delta, not absolute 0: see scenario A.
  check(
    'reserved back to the pre-scenario baseline',
    after.reserved === before.reserved,
    `${before.reserved} -> ${after.reserved}`,
  )
  check('available restored', after.available === before.available, `${before.available} -> ${after.available}`)
  check('exactly one reserve + one release', tally(moves).reserve === 1 && tally(moves).release === 1 && !tally(moves).sale)
  console.log(`  ORDER_C=${created.orderId}`)
}

modes.d = async () => {
  console.log('\n== D: two concurrent COD orders for the last unit ==')
  const p = await loadProduct()
  const start = await snapshot(p.id)
  // Drain to exactly one available unit through the ledger, remembering how
  // much was removed so the harness can put it back at the end.
  const drain = start.available - 1
  if (drain > 0) {
    const out = await rpc('adjust_stock', {
      p_product_id: p.id,
      p_quantity: -drain,
      p_reason: 'e2e D: drain to one unit',
      p_warehouse_id: null,
      p_created_by: null,
    })
    if (!out.ok) {
      check('drain to one available unit', false, out.error)
      return
    }
  }
  if (start.available < 1) {
    const seed = await seedUnits(1)
    check('topped up one unit for scenario D', seed.ok, seed.error ?? '')
  }
  const ready = await snapshot(p.id)
  info(`available before the race: ${ready.available}`)
  check('exactly one unit is available', ready.available === 1)

  // Two requests, both reading the cache as plenty; only the RPC decides.
  const mk = (label) =>
    createOrderLikePlaceOrder({ items: [{ slug: p.slug, quantity: 1 }], paymentMethod: 'cod', label }).then((r) => ({
      label,
      ...r,
    }))
  const [r1, r2] = await Promise.all([mk('D-1'), mk('D-2')])
  const winners = [r1, r2].filter((r) => r.ok)
  const losers = [r1, r2].filter((r) => !r.ok)
  info(`D-1 => ${r1.ok ? 'ok' : `${r1.error}/${r1.ledgerError ?? ''}`}  D-2 => ${r2.ok ? 'ok' : `${r2.error}/${r2.ledgerError ?? ''}`}`)
  check('exactly one order succeeded', winners.length === 1, `${winners.length} winner(s)`)
  check('the loser was rejected with an out-of-stock code', losers.length === 1 && losers[0].error === 'stock', losers[0]?.ledgerError ?? losers[0]?.error ?? '')
  if (losers[0]?.orderId) {
    const loserOrder = await order(losers[0].orderId)
    check('the rejected order was cancelled, not left pending', loserOrder?.status === 'cancelled', loserOrder?.status)
    const loserMoves = await movements(losers[0].orderId)
    check('the rejected order has no ledger movement', loserMoves.length === 0, describe(loserMoves))
    console.log(`  ORDER_D_LOSER=${losers[0].orderId}`)
  }
  const after = await snapshot(p.id)
  check('no negative on_hand', after.onHand >= 0, `on_hand=${after.onHand}`)
  check('no negative reserved', after.reserved >= 0, `reserved=${after.reserved}`)
  check('available is 0 after the race', after.available === 0, `available=${after.available}`)
  if (winners[0]) {
    const wmoves = await movements(winners[0].orderId)
    check('the winner produced exactly reserve+release+sale', wmoves.length === 3, describe(wmoves))
    console.log(`  ORDER_D_WINNER=${winners[0].orderId}`)
  }
  // Put the drained units back so later scenarios have stock.
  if (drain > 0) {
    const restore = await rpc('adjust_stock', {
      p_product_id: p.id,
      p_quantity: drain,
      p_reason: 'e2e D: restore drained units',
      p_warehouse_id: null,
      p_created_by: null,
    })
    check('drained units restored', restore.ok, restore.error ?? '')
  }
}

modes.e = async () => {
  console.log('\n== E: order for more than is available (all-or-nothing) ==')
  const p = await loadProduct()
  const seed = await seedUnits(1)
  check('seeded 1 unit', seed.ok, seed.error ?? '')
  const before = await snapshot(p.id)
  const want = Math.max(2, Math.ceil(before.available) + 2)
  const res = await createOrderLikePlaceOrder({ items: [{ slug: p.slug, quantity: want }], paymentMethod: 'cod', label: 'E' })
  const after = await snapshot(p.id)
  info(`asked for ${want}, available was ${before.available}`)
  check('order rejected', !res.ok, res.ok ? 'it succeeded!' : `error=${res.error} stage=${res.stage ?? ''}`)
  check('no reservation left behind', after.reserved === before.reserved, `${before.reserved} -> ${after.reserved}`)
  check('on_hand untouched', after.onHand === before.onHand)
  if (res.orderId) {
    const moves = await movements(res.orderId)
    check('no ledger movement for the rejected order', moves.length === 0, describe(moves))
    const o = await order(res.orderId)
    check('rejected order is cancelled', o?.status === 'cancelled', o?.status)
    console.log(`  ORDER_E=${res.orderId}`)
  }
}

modes.f = async () => {
  console.log('\n== F: two lines, the second one short ==')
  info(`second product: "${SECOND_SLUG}" (from ${SECOND_SLUG_SOURCE})`)
  const p = await loadProduct()
  const second = await loadSecondProduct({ create: false })
  if (!second) {
    console.log(`BLOCKED: no product with slug "${SECOND_SLUG}" (from ${SECOND_SLUG_SOURCE}).`)
    console.log('  Use a second published product: E2E_SECOND_SLUG=<slug> node scripts/staging-e2e.mjs f')
    console.log('  or create the default fixture:  node scripts/staging-e2e.mjs seed')
    console.log('Nothing was written.')
    process.exitCode = 3
    return
  }
  if (second.slug === p.slug) {
    console.log(`BLOCKED: E2E_SECOND_SLUG points at the main fixture (${p.slug}); F needs a different product.`)
    console.log('Nothing was written.')
    process.exitCode = 3
    return
  }
  if (second.status !== 'published') {
    console.log(`BLOCKED: "${second.slug}" exists but is not published (status=${second.status}).`)
    console.log('  Publish it, or run the seed step to create/repair the default fixture.')
    console.log('Nothing was written.')
    process.exitCode = 3
    return
  }
  const before = await snapshot(p.id)
  const secondBefore = await snapshot(second.id)
  info(`second product ${second.slug}: on_hand=${secondBefore.onHand} reserved=${secondBefore.reserved} available=${secondBefore.available}`)
  if (secondBefore.available < 1) {
    console.log(`BLOCKED: "${second.slug}" is published but has no available units.`)
    console.log('  Run `node scripts/staging-e2e.mjs seed` to top it up (+5 through adjust_stock),')
    console.log('  or point E2E_SECOND_SLUG at a product with stock.')
    process.exitCode = 3
    return
  }
  const short = Math.ceil(secondBefore.available) + 5
  // The cached fast path would reject the second line before the ledger ran, so
  // this order models a stale cache: the first line reserves, then the second
  // one fails inside the RPC and everything rolls back.
  const res = await createOrderLikePlaceOrder({
    items: [
      { slug: p.slug, quantity: 1 },
      { slug: second.slug, quantity: short },
    ],
    paymentMethod: 'cod',
    label: 'F',
    bypassCache: true,
  })
  const after = await snapshot(p.id)
  const secondAfter = await snapshot(second.id)
  info(`lines: ${p.slug} x1 (fine), ${second.slug} x${short} (short, available was ${secondBefore.available})`)
  check('order rejected', !res.ok, res.ok ? 'it succeeded!' : `error=${res.error}/${res.ledgerError ?? res.stage ?? ''}`)
  check('first line not reserved', after.reserved === before.reserved, `reserved=${after.reserved}`)
  check('first line on_hand untouched', after.onHand === before.onHand)
  check('short line not reserved', secondAfter.reserved === secondBefore.reserved, `reserved=${secondAfter.reserved}`)
  check('short line on_hand untouched', secondAfter.onHand === secondBefore.onHand)
  if (res.orderId) {
    const moves = await movements(res.orderId)
    check('no partial movement', moves.length === 0, describe(moves))
    const o = await order(res.orderId)
    check('rejected order is cancelled', o?.status === 'cancelled', o?.status)
    console.log(`  ORDER_F=${res.orderId}`)
  }
}

modes.guard = async () => {
  console.log('\n== GUARD: two lines of one product, then a reserve after a release ==')
  const p = await loadProduct()
  const seed = await seedUnits(2)
  check('seeded 2 units', seed.ok, seed.error ?? '')
  const before = await snapshot(p.id)

  // Two order_items rows for the same product, exactly what the old checkout
  // produced. The RPC must reserve the sum, not just the first line.
  const created = await createOrderLikePlaceOrder({
    items: [
      { slug: p.slug, quantity: 1 },
      { slug: p.slug, quantity: 1 },
    ],
    paymentMethod: 'paymob_card',
    label: 'guard-two-lines',
    duplicateLines: true,
  })
  check('order with two lines of one product created', created.ok, created.ok ? created.orderNumber : String(created.error))
  if (!created.ok) return

  const { data: lines } = await db.from('order_items').select('id,quantity,product_id').eq('order_id', created.orderId)
  check('the order really has two order_items rows', (lines ?? []).length === 2, `${(lines ?? []).length} row(s)`)

  const held = await snapshot(p.id)
  const moves = await movements(created.orderId)
  const reserveMoves = moves.filter((m) => m.type === 'reserve')
  info(`movement(s) after reserve: ${describe(moves)}`)
  check('second line was not silently skipped: reserved = 2', held.reserved === round(before.reserved + 2), `reserved=${held.reserved}`)
  check('exactly one reserve movement', reserveMoves.length === 1, `${reserveMoves.length} reserve row(s)`)
  check('the reserve movement covers both lines', Number(reserveMoves[0]?.quantity) === 2, `quantity=${reserveMoves[0]?.quantity}`)

  // Release and try to reserve again: the old function answered ok and held
  // nothing, so a later confirmation could sell stock it did not own.
  const released = await rpc('release_order_stock', {
    p_order_id: created.orderId,
    p_reason: 'e2e guard: release before re-reserve',
  })
  const afterRelease = await snapshot(p.id)
  check('release accepted', released.ok, released.error ?? '')
  check('reserved back to the starting value', afterRelease.reserved === before.reserved, `reserved=${afterRelease.reserved}`)

  const again = await rpc('reserve_order_stock', { p_order_id: created.orderId })
  check(
    'second reserve refused with reservation_already_released',
    !again.ok && again.error === 'reservation_already_released',
    String(again.error),
  )
  const afterRefused = await snapshot(p.id)
  check('the refused reserve held nothing', afterRefused.reserved === afterRelease.reserved, `reserved=${afterRefused.reserved}`)

  // A payment arriving after the release is a legitimate late confirmation:
  // the money is real, so the sale must go through against free stock and be
  // flagged, not dropped.
  const late = await rpc('confirm_order_stock', { p_order_id: created.orderId })
  check('late confirm after a release is accepted', late.ok, JSON.stringify(late.data ?? late.error))
  check('late confirm is flagged with late_confirm=true', late.ok && late.data?.late_confirm === true, JSON.stringify(late.data ?? late.error))
  const afterLate = await snapshot(p.id)
  const lateMoves = await movements(created.orderId)
  info(`movement(s) after the late confirm: ${describe(lateMoves)}`)
  check('late confirm sold the order exactly once', tally(lateMoves).sale === 1, describe(lateMoves))
  check(
    'the sale covers both lines',
    Number(lateMoves.find((m) => m.type === 'sale')?.quantity) === 2,
    `quantity=${lateMoves.find((m) => m.type === 'sale')?.quantity}`,
  )
  check('the already-released hold was not released twice', tally(lateMoves).release === 1, describe(lateMoves))
  check('on_hand dropped by exactly 2', round(afterLate.onHand - before.onHand) === -2, `${before.onHand} -> ${afterLate.onHand}`)
  check('on_hand never went negative', afterLate.onHand >= 0, `on_hand=${afterLate.onHand}`)
  check('nothing is left reserved', afterLate.reserved === afterRelease.reserved, `reserved=${afterLate.reserved}`)
  check('cache still follows the ledger', afterLate.cache === Math.floor(afterLate.available), `cache=${afterLate.cache}`)
  const row = await order(created.orderId)
  check('the order was marked committed', row?.stock_committed === true, `stock_committed=${row?.stock_committed}`)

  // ------------------------------------------------------------------------
  // The same late payment, but another order now holds the free units. Selling
  // would oversell, so it must be refused and write nothing.
  // ------------------------------------------------------------------------
  console.log('\n== GUARD: late confirm with the remaining stock held by another order ==')
  const topUp = round(2 - afterLate.available)
  if (topUp > 0) {
    const refill = await seedUnits(topUp)
    check('topped the fixture up for the short late confirm', refill.ok, refill.error ?? '')
  }
  const beforeShort = await snapshot(p.id)
  const free = Math.floor(beforeShort.available)
  check('at least 2 units are free for the short scenario', free >= 2, `available=${beforeShort.available}`)
  if (free < 2) {
    console.log('BLOCKED: not enough free stock to set up the short late confirm')
    process.exitCode = 3
    return
  }

  const short = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: 2 }],
    paymentMethod: 'paymob_card',
    label: 'guard-late-short',
  })
  check('short late-confirm order created', short.ok, short.ok ? short.orderNumber : String(short.error))
  if (!short.ok) return
  const shortRelease = await rpc('release_order_stock', {
    p_order_id: short.orderId,
    p_reason: 'e2e guard: release before the late confirm',
  })
  check('short order released', shortRelease.ok, shortRelease.error ?? '')

  // A second pending order takes every free unit, including the two the released
  // order wants back.
  const holder = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: free }],
    paymentMethod: 'paymob_card',
    label: 'guard-late-holder',
  })
  check('a second order holds the remaining stock', holder.ok, holder.ok ? holder.orderNumber : String(holder.error))
  if (!holder.ok) return
  const tight = await snapshot(p.id)
  check(
    'available is now below the released quantity',
    tight.available < 2,
    `available=${tight.available}`,
  )

  const blocked = await rpc('confirm_order_stock', { p_order_id: short.orderId })
  check(
    'late confirm is refused with insufficient_stock',
    !blocked.ok && blocked.error === 'insufficient_stock',
    JSON.stringify(blocked.data ?? blocked.error),
  )
  check('the refusal is flagged as a late confirm', blocked.data?.late_confirm === true, JSON.stringify(blocked.data ?? blocked.error))
  const afterBlocked = await snapshot(p.id)
  const blockedMoves = await movements(short.orderId)
  info(`movement(s) for the refused order: ${describe(blockedMoves)}`)
  check('the refused late confirm sold nothing', !tally(blockedMoves).sale, describe(blockedMoves))
  check('no oversell: on_hand unchanged', afterBlocked.onHand === tight.onHand, `${tight.onHand} -> ${afterBlocked.onHand}`)
  check('on_hand never went negative', afterBlocked.onHand >= 0, `on_hand=${afterBlocked.onHand}`)
  check(
    'the other order still holds its units',
    afterBlocked.reserved === tight.reserved,
    `reserved=${afterBlocked.reserved}`,
  )
  check('cache still follows the ledger', afterBlocked.cache === Math.floor(afterBlocked.available), `cache=${afterBlocked.cache}`)
  const shortRow = await order(short.orderId)
  check('the refused order is not marked committed', shortRow?.stock_committed === false, `stock_committed=${shortRow?.stock_committed}`)

  // Leave the fixture as it was: the holder must not keep units reserved, and
  // the released order must not keep the extra stock the scenario topped up.
  const holderRelease = await rpc('release_order_stock', {
    p_order_id: holder.orderId,
    p_reason: 'e2e guard: cleanup',
  })
  check('holder released during cleanup', holderRelease.ok, holderRelease.error ?? '')
  await db.from('orders').update({ status: 'cancelled', payment_status: 'cancelled' }).in('id', [short.orderId, holder.orderId])
  const cleanup = await snapshot(p.id)
  info(`after cleanup: on_hand=${cleanup.onHand} reserved=${cleanup.reserved} available=${cleanup.available} cache=${cleanup.cache}`)
  check('cleanup left nothing reserved', cleanup.reserved === before.reserved, `reserved=${cleanup.reserved}`)
  check('cache still follows the ledger after cleanup', cleanup.cache === Math.floor(cleanup.available), `cache=${cleanup.cache}`)

  console.log(`  ORDER_GUARD=${created.orderId}`)
  console.log(`  ORDER_GUARD_SHORT=${short.orderId}`)
  console.log(`  ORDER_GUARD_HOLDER=${holder.orderId}`)
}

modes.g = async () => {
  console.log('\n== G: zero-stock product ==')
  const p = await loadProduct()
  const { data: zero } = await db.from('products').select('id,slug,stock,status').eq('stock', 0).limit(1)
  let target = zero?.[0] ?? null
  let restored = null
  if (!target) {
    // No zero-stock product exists; empty the test product through the ledger,
    // remembering the exact amount so it can go back unchanged.
    const before = await snapshot(p.id)
    if (before.available !== 0) {
      const drain = await rpc('adjust_stock', {
        p_product_id: p.id,
        p_quantity: -before.available,
        p_reason: 'e2e G: temporarily empty the product',
        p_warehouse_id: null,
        p_created_by: null,
      })
      if (!drain.ok) {
        check('emptied the product through the ledger', false, drain.error)
        return
      }
      restored = before.available
    }
    target = { id: p.id, slug: p.slug, stock: 0, status: p.status }
    info(`no zero-stock product found; ${p.slug} was emptied through adjust_stock (will be refilled)`)
  }
  const res = await createOrderLikePlaceOrder({ items: [{ slug: target.slug, quantity: 1 }], paymentMethod: 'cod', label: 'G' })
  check('order refused', !res.ok, res.ok ? 'it succeeded!' : `error=${res.error} stage=${res.stage ?? ''}`)
  check('refused on the cached stock guard before any order row', res.error === 'stock' && res.stage === 'cached_stock', `${res.error}/${res.stage ?? ''}`)
  if (res.orderId) {
    const moves = await movements(res.orderId)
    check('no reservation attempted', moves.length === 0, describe(moves))
  }
  if (restored) {
    const back = await rpc('adjust_stock', {
      p_product_id: p.id,
      p_quantity: restored,
      p_reason: 'e2e G: refill after zero-stock probe',
      p_warehouse_id: null,
      p_created_by: null,
    })
    check('product refilled', back.ok, back.error ?? '')
  }
}

modes.h = async () => {
  console.log('\n== H: manual adjustments ==')
  const p = await loadProduct()
  const before = await snapshot(p.id)
  const up = await rpc('adjust_stock', {
    p_product_id: p.id,
    p_quantity: 2,
    p_reason: 'e2e H: +2 stock count correction',
    p_warehouse_id: null,
    p_created_by: null,
  })
  const mid = await snapshot(p.id)
  check('+2 accepted', up.ok, up.error ?? `movement ${up.data}`)
  check('+2 applied to on_hand', mid.onHand === round(before.onHand + 2), `${before.onHand} -> ${mid.onHand}`)
  check('+2 cached', mid.cache === Math.floor(mid.available), `cache=${mid.cache}`)

  const down = await rpc('adjust_stock', {
    p_product_id: p.id,
    p_quantity: -1,
    p_reason: 'e2e H: -1 stock count correction',
    p_warehouse_id: null,
    p_created_by: null,
  })
  const after = await snapshot(p.id)
  check('-1 accepted', down.ok, down.error ?? `movement ${down.data}`)
  check('-1 applied to on_hand', after.onHand === round(mid.onHand - 1), `${mid.onHand} -> ${after.onHand}`)

  const noReason = await rpc('adjust_stock', {
    p_product_id: p.id,
    p_quantity: 1,
    p_reason: '   ',
    p_warehouse_id: null,
    p_created_by: null,
  })
  check('adjustment without a reason refused', !noReason.ok && noReason.error === 'reason_required', String(noReason.error))
  const unchanged = await snapshot(p.id)
  check('the refused adjustment changed nothing', unchanged.onHand === after.onHand)

  const zero = await rpc('adjust_stock', {
    p_product_id: p.id,
    p_quantity: 0,
    p_reason: 'e2e H: zero delta',
    p_warehouse_id: null,
    p_created_by: null,
  })
  check('zero-delta adjustment refused with quantity_required', !zero.ok && zero.error === 'quantity_required', String(zero.error))

  const { data: audit } = await db
    .from('admin_audit_log')
    .select('id,action,target_table,target_id,summary,created_at')
    .eq('target_table', 'stock_movements')
    .order('created_at', { ascending: false })
    .limit(5)
  info(`admin_audit_log rows for stock_movements: ${(audit ?? []).length}`)
  if (audit?.length) {
    for (const row of audit) info(`  ${row.created_at} ${row.action} ${row.summary ?? ''}`)
  }
  console.log('NOTE: adjust_stock writes the movement only. The audit entry is written by the')
  console.log('      admin server action (src/lib/admin/actions.ts updateStockAction -> logAdminAction),')
  console.log('      which needs an admin session; see the report for what this means.')
  // Console lines the RPC itself must have produced for the two accepted moves.
  const ledgerRows = await db
    .from('stock_movements')
    .select('type,quantity,reason,ref_type,ref_id')
    .eq('product_id', p.id)
    .eq('type', 'adjustment')
    .order('created_at', { ascending: false })
    .limit(4)
  for (const m of ledgerRows?.data ?? []) info(`  ledger: adjustment ${m.quantity} — ${m.reason} (ref ${m.ref_type ?? 'null'})`)
}

modes.i = async () => {
  console.log('\n== I: return stock after a confirmed order ==')
  const p = await loadProduct()
  const created = await createOrderLikePlaceOrder({ items: [{ slug: p.slug, quantity: 1 }], paymentMethod: 'cod', label: 'I' })
  check('confirmed COD order created', created.ok, created.ok ? created.orderNumber : String(created.error))
  if (!created.ok) return
  const committed = await snapshot(p.id)

  const noReason = await rpc('return_order_stock', { p_order_id: created.orderId, p_reason: '' })
  check('return without a reason refused', !noReason.ok && noReason.error === 'reason_required', String(noReason.error))

  const returned = await rpc('return_order_stock', {
    p_order_id: created.orderId,
    p_reason: 'e2e I: customer returned the item',
  })
  const after = await snapshot(p.id)
  check('return accepted', returned.ok, returned.error ?? '')
  check('on_hand increased by 1', after.onHand === round(committed.onHand + 1), `${committed.onHand} -> ${after.onHand}`)
  const moves = await movements(created.orderId)
  check('a sale_return movement exists', moves.some((m) => m.type === 'sale_return'), describe(moves))

  const pending = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: 1 }],
    paymentMethod: 'paymob_card',
    label: 'I-uncommitted',
  })
  if (pending.ok) {
    const early = await rpc('return_order_stock', { p_order_id: pending.orderId, p_reason: 'e2e I: too early' })
    check('return on an uncommitted order refused with not_committed', !early.ok && early.error === 'not_committed', String(early.error))
    await cancelOrder(pending.orderId, 'e2e I: cleanup of the uncommitted order')
    console.log(`  ORDER_I_UNCOMMITTED=${pending.orderId}`)
  }
  console.log(`  ORDER_I=${created.orderId}`)
}

modes['j-setup'] = async () => {
  console.log('\n== J (setup): create one expiring card hold and one COD hold ==')
  const p = await loadProduct()
  const seed = await seedUnits(2)
  check('seeded 2 units', seed.ok, seed.error ?? '')
  const card = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: 1 }],
    paymentMethod: 'paymob_card',
    label: 'J-card',
  })
  const cod = await createOrderLikePlaceOrder({ items: [{ slug: p.slug, quantity: 1 }], paymentMethod: 'cod', label: 'J-cod' })
  check('card order held (pending/pending)', card.ok && (await order(card.orderId))?.payment_status === 'pending')
  check('COD order created', cod.ok, cod.ok ? cod.orderNumber : String(cod.error))
  if (!card.ok || !cod.ok) return
  const snap = await snapshot(p.id)
  info(`reserved now ${snap.reserved} (one card hold + one committed COD sale)`)
  console.log('\nRun this yourself, then re-run `node scripts/staging-e2e.mjs j-verify`:')
  console.log(
    `  update public.orders set created_at = now() - interval '31 minutes' where id = '${card.orderId}';`,
  )
  console.log(`\n  ORDER_J_CARD=${card.orderId}`)
  console.log(`  ORDER_J_COD=${cod.orderId}`)
}

modes['j-verify'] = async () => {
  console.log('\n== J (verify): release_expired_reservations ==')
  const p = await loadProduct()
  const cardId = (process.env.ORDER_J_CARD || '').trim()
  const codId = (process.env.ORDER_J_COD || '').trim()
  if (!cardId || !codId) {
    console.log('BLOCKED: pass ORDER_J_CARD and ORDER_J_COD (printed by j-setup).')
    process.exitCode = 3
    return
  }
  const cardBefore = await order(cardId)
  const codBefore = await order(codId)
  check('the card hold is older than 30 minutes', cardBefore && Date.now() - new Date(cardBefore.created_at).getTime() > 30 * 60 * 1000, cardBefore?.created_at)
  check('the COD order is still pending/pending', codBefore?.payment_status === 'pending' && codBefore?.stock_committed === true, `committed=${codBefore?.stock_committed}`)

  const out = await rpc('release_expired_reservations', { p_limit: 50 })
  check('release_expired_reservations ran', out.ok, out.error ?? '')
  const released = (out.data ?? []).map((r) => r.order_id)
  info(`released: ${released.join(', ') || 'none'}`)
  check('the card hold was released', released.includes(cardId))
  check('the COD order was NOT released', !released.includes(codId))
  const cardMoves = await movements(cardId)
  check('the card order now has reserve+release only', tally(cardMoves).reserve === 1 && tally(cardMoves).release === 1 && !tally(cardMoves).sale, describe(cardMoves))
  const snap = await snapshot(p.id)
  info(`reserved=${snap.reserved} available=${snap.available}`)
  check('no reservation left over from the card order', snap.reserved === 0, `reserved=${snap.reserved}`)
}

modes.k = async () => {
  console.log('\n== K: refund (admin path) on a paid/confirmed order ==')
  const p = await loadProduct()
  const created = await createOrderLikePlaceOrder({ items: [{ slug: p.slug, quantity: 1 }], paymentMethod: 'cod', label: 'K' })
  check('confirmed order created', created.ok, created.ok ? created.orderNumber : String(created.error))
  if (!created.ok) return
  const committed = await snapshot(p.id)
  // What the admin action does for status=refunded: status write, then
  // return_order_stock with the note as the reason (falls back to release).
  await db.from('orders').update({ status: 'refunded', payment_status: 'refunded' }).eq('id', created.orderId)
  const returned = await rpc('return_order_stock', { p_order_id: created.orderId, p_reason: 'e2e K: refund approved' })
  const after = await snapshot(p.id)
  const moves = await movements(created.orderId)
  info(`movement(s): ${describe(moves)}`)
  check('refund return accepted', returned.ok, returned.error ?? '')
  check('on_hand increased by 1', after.onHand === round(committed.onHand + 1), `${committed.onHand} -> ${after.onHand}`)
  check('stock came back as a sale_return, not a raw +1', (tally(moves).sale_return ?? 0) === 1)
  const { data: hist } = await db
    .from('order_status_history')
    .select('to_status,note,actor')
    .eq('order_id', created.orderId)
    .order('created_at', { ascending: false })
  info(`status history rows: ${(hist ?? []).length} (the e2e wrote the status directly, not through the admin action)`)
  console.log(`  ORDER_K=${created.orderId}`)
}

/* -------------------------------------------------------------------------- */
/* M: cancelling a confirmed COD order returns its stock                      */
/* -------------------------------------------------------------------------- */

/**
 * The bug this covers: COD is committed at placement, so `release_order_stock`
 * answered `already_committed` on cancel and the units stayed sold. The admin
 * action now decides first and returns the units (`sale_return`) when the order
 * has not shipped, then writes the status.
 *
 * The scenario repeats that order of operations, because the action itself
 * needs a request (headers/rate limit) and cannot be called from here.
 */
modes.m = async () => {
  console.log('\n== M: cancel a confirmed COD order returns the stock ==')
  const p = await loadProduct()
  const seeded = await seedUnits(1)
  check('seeded 1 unit for a baseline', seeded.ok, seeded.error ?? '')
  const before = await snapshot(p.id)

  const created = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: 1 }],
    paymentMethod: 'cod',
    label: 'M',
  })
  check('confirmed COD order created', created.ok, created.ok ? created.orderNumber : String(created.error))
  if (!created.ok) return

  const placed = await order(created.orderId)
  check(
    'stock was committed at placement, not on delivery',
    placed?.stock_committed === true,
    `stock_committed=${placed?.stock_committed}`,
  )
  const sold = await snapshot(p.id)
  check('the unit is sold (on_hand down by 1)', sold.onHand === round(before.onHand - 1), `${before.onHand} -> ${sold.onHand}`)
  check('placement left no reservation behind', sold.reserved === 0, `reserved=${sold.reserved}`)

  // Step 1 of the action: committed + not shipped + a reason => return.
  const returned = await rpc('return_order_stock', {
    p_order_id: created.orderId,
    p_reason: 'e2e M: cancelled before shipping',
  })
  check('return accepted', returned.ok, returned.error ?? '')

  // Step 2: the status write, after the movement.
  const { error: statusError } = await db.from('orders').update({ status: 'cancelled' }).eq('id', created.orderId)
  check('status written after the stock movement', !statusError, statusError?.message ?? '')

  const moves = await movements(created.orderId)
  info(`movement(s): ${describe(moves)}`)
  check('exactly one sale_return for the line', (tally(moves).sale_return ?? 0) === 1, describe(moves))

  const after = await snapshot(p.id)
  check('on_hand is back to the pre-order level', after.onHand === round(before.onHand), `${sold.onHand} -> ${after.onHand}`)
  check('reserved is still 0', after.reserved === 0, `reserved=${after.reserved}`)
  check('cache equals the ledger', after.cache === Math.floor(after.available), `cache=${after.cache} available=${after.available}`)
  check('the order is cancelled', (await order(created.orderId))?.status === 'cancelled')

  // Idempotency: a repeat (double submit, or the action re-run after a failed
  // status write) must not put the units back twice.
  const again = await rpc('return_order_stock', { p_order_id: created.orderId, p_reason: 'e2e M: repeat' })
  check('a repeat is accepted, not an error', again.ok, again.error ?? '')
  const repeat = await snapshot(p.id)
  const repeatMoves = await movements(created.orderId)
  check(
    'a repeat moves no stock',
    repeat.onHand === after.onHand && repeat.cache === after.cache,
    `${after.onHand} -> ${repeat.onHand}`,
  )
  check('still exactly one sale_return row', (tally(repeatMoves).sale_return ?? 0) === 1, describe(repeatMoves))
  console.log(`  ORDER_M=${created.orderId}`)
}

/* -------------------------------------------------------------------------- */
/* L: Paymob webhook HANDLER LOGIC                                            */
/* -------------------------------------------------------------------------- */

/**
 * The same field list `verifyPaymobHmac` (src/lib/payments/paymob.ts) signs.
 * Kept here so the harness can produce a signature the route accepts.
 */
const PAYMOB_HMAC_FIELDS = [
  'amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id',
  'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment',
  'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success',
]

function paymobHmac(obj, secret) {
  const get = (path) => {
    let cur = obj
    for (const part of path.split('.')) cur = cur?.[part]
    if (cur === true) return 'true'
    if (cur === false) return 'false'
    return cur == null ? '' : String(cur)
  }
  return crypto.createHmac('sha512', secret).update(PAYMOB_HMAC_FIELDS.map(get).join('')).digest('hex')
}

function transactionFor(orderRow, { success, txId }) {
  return {
    id: txId,
    amount_cents: Math.round(Number(orderRow.total) * 100),
    created_at: new Date().toISOString(),
    currency: 'EGP',
    error_occured: false,
    has_parent_transaction: false,
    integration_id: 1,
    is_3d_secure: true,
    is_auth: false,
    is_capture: false,
    is_refunded: false,
    is_standalone_payment: true,
    is_voided: false,
    order: { id: 900000 + (txId % 100000), merchant_order_id: orderRow.order_number },
    owner: 1,
    pending: false,
    source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
    success,
  }
}

async function postWebhook(obj, hmac, appUrl) {
  const res = await fetch(`${appUrl}/api/payments/paymob/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', hmac },
    body: JSON.stringify({ obj }),
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json }
}

modes.l = async () => {
  console.log('\n== L: Paymob webhook handler logic ==')
  console.log('  HANDLER LOGIC ONLY — not a real Paymob signature.')
  console.log('  The HMAC is computed with a STAGING-ONLY random secret taken from the')
  console.log('  process environment; the app must run with the same PAYMOB_HMAC_SECRET.')

  const appUrl = (process.env.E2E_APP_URL || 'http://localhost:4890').replace(/\/$/, '')
  const secret = (process.env.E2E_PAYMOB_HMAC_SECRET || '').trim()
  if (!secret) {
    console.log('BLOCKED: set E2E_PAYMOB_HMAC_SECRET in the process environment (random, staging only)')
    console.log('         and start the app with PAYMOB_HMAC_SECRET=<the same value>.')
    process.exitCode = 3
    return
  }
  info(`posting to ${appUrl}`)

  const p = await loadProduct()
  const seed = await seedUnits(2)
  check('seeded 2 units', seed.ok, seed.error ?? '')
  const before = await snapshot(p.id)

  const paid = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: 1 }],
    paymentMethod: 'paymob_card',
    label: 'L-valid',
  })
  check('pending card order created', paid.ok, paid.ok ? paid.orderNumber : String(paid.error))
  if (!paid.ok) return
  const paidOrder = await order(paid.orderId)
  const heldSnap = await snapshot(p.id)
  check('the card order holds one unit', heldSnap.reserved === round(before.reserved + 1), `reserved=${heldSnap.reserved}`)

  const txId = 910000 + Math.floor(Math.random() * 80000)
  const successObj = transactionFor(paidOrder, { success: true, txId })

  // 1) A signature from a different secret must be rejected before any write.
  const tampered = await postWebhook(successObj, paymobHmac(successObj, `${secret}-wrong`), appUrl)
  check('a wrong signature is refused with 401', tampered.status === 401, `status=${tampered.status}`)
  const afterTampered = await snapshot(p.id)
  check('the refused webhook moved no stock', afterTampered.reserved === heldSnap.reserved, `reserved=${afterTampered.reserved}`)
  const noSale = await movements(paid.orderId)
  check('the refused webhook wrote no movement', !tally(noSale).sale, describe(noSale))

  // 2) Valid success: hold -> sale.
  const good = await postWebhook(successObj, paymobHmac(successObj, secret), appUrl)
  check('valid signature accepted', good.status === 200 && good.json?.ok === true, `status=${good.status} body=${JSON.stringify(good.json)}`)
  const paidRow = await order(paid.orderId)
  check('order confirmed and paid', paidRow?.status === 'confirmed' && paidRow?.payment_status === 'paid', `${paidRow?.status}/${paidRow?.payment_status}`)
  const afterPaid = await snapshot(p.id)
  const paidMoves = await movements(paid.orderId)
  info(`movement(s): ${describe(paidMoves)}`)
  check('reserve + release + sale exactly once', tally(paidMoves).reserve === 1 && tally(paidMoves).release === 1 && tally(paidMoves).sale === 1, describe(paidMoves))
  check('one unit was sold', afterPaid.onHand === round(before.onHand - 1), `${before.onHand} -> ${afterPaid.onHand}`)
  check('nothing is still reserved', afterPaid.reserved === before.reserved, `reserved=${afterPaid.reserved}`)

  // 3) Duplicate delivery of the same transaction is a no-op.
  const duplicate = await postWebhook(successObj, paymobHmac(successObj, secret), appUrl)
  check('duplicate delivery reported as duplicate', duplicate.status === 200 && duplicate.json?.duplicate === true, JSON.stringify(duplicate.json))
  const afterDuplicate = await snapshot(p.id)
  const dupMoves = await movements(paid.orderId)
  check('duplicate wrote no movement', dupMoves.length === paidMoves.length, `${paidMoves.length} -> ${dupMoves.length}`)
  check('duplicate left stock untouched', afterDuplicate.onHand === afterPaid.onHand && afterDuplicate.reserved === afterPaid.reserved)
  console.log(`  ORDER_L_PAID=${paid.orderId}`)

  // 4) A failed payment releases the hold instead of keeping it.
  const failedOrder = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: 1 }],
    paymentMethod: 'paymob_card',
    label: 'L-failed',
  })
  check('second pending card order created', failedOrder.ok, failedOrder.ok ? failedOrder.orderNumber : String(failedOrder.error))
  if (!failedOrder.ok) return
  const failedRow = await order(failedOrder.orderId)
  const failedHeld = await snapshot(p.id)
  const failedObj = transactionFor(failedRow, { success: false, txId: txId + 1 })
  const failedCall = await postWebhook(failedObj, paymobHmac(failedObj, secret), appUrl)
  check('failed payment accepted', failedCall.status === 200 && failedCall.json?.ok === true, `status=${failedCall.status}`)
  const failedAfter = await snapshot(p.id)
  const failedMoves = await movements(failedOrder.orderId)
  info(`movement(s): ${describe(failedMoves)}`)
  check('the failed payment released the hold', failedAfter.reserved === round(failedHeld.reserved - 1), `reserved=${failedAfter.reserved}`)
  check('release with no sale', tally(failedMoves).reserve === 1 && tally(failedMoves).release === 1 && !tally(failedMoves).sale, describe(failedMoves))
  check('nothing was sold', failedAfter.onHand === failedHeld.onHand, `${failedHeld.onHand} -> ${failedAfter.onHand}`)
  const failedState = await order(failedOrder.orderId)
  check('the order is marked failed, not cancelled out of stock', failedState?.payment_status === 'failed', `${failedState?.status}/${failedState?.payment_status}`)
  console.log(`  ORDER_L_FAILED=${failedOrder.orderId}`)
}

modes.legacy = async () => {
  console.log('\n== 3. INVENTORY_LEDGER=0 path (legacy products.stock) ==')
  const p = await loadProduct()
  const before = await snapshot(p.id)
  const res = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: 1 }],
    paymentMethod: 'cod',
    ledger: false,
    label: 'legacy',
  })
  check('legacy COD order created (commit_order_stock)', res.ok, res.ok ? res.orderNumber : `error=${res.error}`)
  if (!res.ok) return
  const after = await snapshot(p.id)
  const moves = await movements(res.orderId)
  const o = await order(res.orderId)
  info(`cache.stock ${before.cache} -> ${after.cache}; ledger available ${before.available} -> ${after.available}`)
  info(`order status=${o?.status} stock_committed=${o?.stock_committed}`)
  check('no ledger movement for a legacy order', moves.length === 0, describe(moves))
  check('legacy path did not move the ledger', after.onHand === before.onHand && after.reserved === before.reserved)

  // The legacy path decremented products.stock without a ledger row, so the
  // cache is now one below the ledger. Record the same sale in the ledger so
  // staging is left consistent (a repair, not part of the flag-off behaviour).
  const catchUp = await rpc('apply_stock_movement', {
    p_product_id: p.id,
    p_type: 'sale',
    p_quantity: 1,
    p_warehouse_id: null,
    p_unit_cost: null,
    p_ref_type: 'legacy_e2e',
    p_ref_id: res.orderId,
    p_reason: 'e2e legacy: ledger catch-up for a flag-off sale',
    p_created_by: null,
  })
  const repaired = await snapshot(p.id)
  check('ledger caught up with the flag-off sale', catchUp.ok, catchUp.error ?? '')
  check('cache and ledger agree again', repaired.cache === Math.floor(repaired.available), `cache=${repaired.cache} available=${repaired.available}`)

  // Legacy cancel: the old code has no ledger release; the order just flips.
  const unpaid = await createOrderLikePlaceOrder({
    items: [{ slug: p.slug, quantity: 1 }],
    paymentMethod: 'paymob_card',
    ledger: false,
    label: 'legacy-unpaid',
  })
  if (unpaid.ok) {
    await db.from('orders').update({ status: 'cancelled', payment_status: 'cancelled' }).eq('id', unpaid.orderId)
    const cancelled = await order(unpaid.orderId)
    const moves2 = await movements(unpaid.orderId)
    check('legacy cancel leaves no ledger rows', moves2.length === 0, describe(moves2))
    check('legacy cancel sets status cancelled', cancelled?.status === 'cancelled')
    console.log(`  ORDER_LEGACY_UNPAID=${unpaid.orderId}`)
  }
  console.log(`  ORDER_LEGACY=${res.orderId}`)
}

/*
 * Telling a permission decision apart from a broken probe.
 *
 * `anon` access is proven by the DATABASE saying no (SQLSTATE 42501 / "permission
 * denied") or by RLS filtering every row out. Anything else — an invalid API key,
 * an expired JWT, a 401, DNS/TLS/timeout — means the probe never reached the
 * policies, so the only honest outcome is BLOCKED. The old version counted any
 * error as "anon cannot read", which turned a wrong key into a PASS.
 */
const DENIAL_TEXT = /permission denied|insufficient privilege|row-level security/i
const AUTH_TEXT =
  /invalid api key|no api key|missing api key|apikey|invalid jwt|jwt expired|jwt is invalid|jwt malformed|unauthorized|not authenticated|invalid signature|invalid claim/i
const TRANSPORT_TEXT = /fetch failed|failed to fetch|network|econnrefused|enotfound|eai_again|etimedout|socket hang up|connection|timeout|aborted/i

function rlsVerdict(error) {
  const code = String(error?.code ?? '')
  const message = String(error?.message ?? error ?? '')
  const status = Number(error?.status ?? 0)
  const name = String(error?.name ?? '')
  const text = `${code} ${message}`
  const withStatus = `${status ? `HTTP ${status} ` : ''}${message || 'no message'}`
  // A real denial comes first: PostgREST answers 42501 with "permission denied"
  // and never with an auth phrase.
  if (code === '42501' || DENIAL_TEXT.test(text)) return { kind: 'denied', detail: `${code ? `${code} ` : ''}${message}` }
  if (AUTH_TEXT.test(text) || status === 401 || name === 'AuthRetryableFetchError') return { kind: 'auth', detail: withStatus }
  if (TRANSPORT_TEXT.test(text) || name === 'AuthUnknownError') return { kind: 'transport', detail: withStatus }
  if (code === 'PGRST202' || /schema cache/i.test(text)) return { kind: 'hidden', detail: withStatus }
  return { kind: 'unknown', detail: withStatus }
}

function blockRls(why, detail) {
  console.log(`BLOCKED: ${why}${detail ? ` (${detail})` : ''}`)
}

modes.rls = async () => {
  console.log('\n== 3. RLS with the anon key ==')
  if (!anonKey) {
    console.log('BLOCKED: STAGING_SUPABASE_ANON_KEY is not in .env.staging.local.')
    console.log('Add that name there (value from the staging project settings) and re-run `rls`.')
    console.log('Until then nothing about anon access has been verified.')
    process.exitCode = 3
    return
  }
  // A trailing newline or quotes around the value produce a 401 that looks
  // exactly like a denial, so never let a malformed key reach the probes.
  if (!/^[A-Za-z0-9._-]+$/.test(anonKey)) {
    console.log('BLOCKED: STAGING_SUPABASE_ANON_KEY contains whitespace or quotes; it cannot be a valid key.')
    console.log('Nothing was contacted. Fix the value in .env.staging.local and re-run `rls`.')
    process.exitCode = 3
    return
  }
  const anon = createClient(stagingUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // Sanity call first: `categories` is public (categories_public_read), so a
  // successful read proves the key and the transport work. Without it, an error
  // on the probes below would say nothing about RLS.
  const sanity = await anon.from('categories').select('id').limit(1)
  if (sanity.error) {
    const verdict = rlsVerdict(sanity.error)
    blockRls('the anon key could not read the public categories table', `${verdict.kind}: ${verdict.detail}`)
    console.log('  An auth/transport failure is not an RLS result; nothing about anon access was verified.')
    console.log('  Fix STAGING_SUPABASE_ANON_KEY (staging project settings) and re-run `rls`.')
    process.exitCode = 3
    return
  }
  check(
    'the anon key works (public categories read)',
    true,
    `${(sanity.data ?? []).length} row(s) returned; the key was accepted`,
  )

  /** Runs one probe; returns 'ok' to continue or 'stop' after BLOCKED. */
  const probe = async (label, failureLabel, call) => {
    const { data, error } = await call()
    if (!error) {
      // No error means the policies (or the grant) let this through.
      const rows = (data ?? []).length
      check(label, rows === 0, rows === 0 ? 'RLS filtered every row' : `${rows} row(s) returned for anon`)
      return 'ok'
    }
    const verdict = rlsVerdict(error)
    if (verdict.kind === 'denied') {
      check(label, true, `denied: ${verdict.detail}`)
      return 'ok'
    }
    if (verdict.kind === 'hidden') {
      console.log(`BLOCKED: ${failureLabel} (${verdict.detail})`)
      console.log('  The function is not exposed to anon at all, which the RPC path cannot tell apart from')
      console.log('  a missing function; confirm EXECUTE is revoked in SQL before calling this verified.')
    } else {
      console.log(`BLOCKED: ${failureLabel} (${verdict.kind}: ${verdict.detail})`)
      console.log('  An auth/transport failure is not a permission denial; nothing about RLS was verified.')
    }
    process.exitCode = 3
    return 'stop'
  }

  /**
   * Anon probe for an RPC.
   *
   * A revoked EXECUTE comes back as 42501 "permission denied for function", so a
   * denial is a PASS and nothing else is. Auth and transport failures never
   * reached the database, so they are BLOCKED. `hidden` (PGRST202 / schema
   * cache) means PostgREST does not expose the function to anon, which the RPC
   * path cannot tell apart from a missing function — BLOCKED, never PASS.
   *
   * Any other error can only come from inside the function body — a business
   * error such as `order_not_found` is the database executing it for anon — so
   * that is a FAIL, not BLOCKED.
   *
   * Every argument is null on purpose: even if a grant were open, the call has
   * no order or product id to act on and writes nothing.
   */
  const probeRpc = async (name, args) => {
    const { error } = await anon.rpc(name, args)
    if (!error) {
      check(
        `anon cannot execute ${name}`,
        false,
        'the call returned without an error — anon can execute it',
      )
      return 'ok'
    }
    const verdict = rlsVerdict(error)
    if (verdict.kind === 'denied') {
      check(`anon cannot execute ${name}`, true, `denied: ${verdict.detail}`)
      return 'ok'
    }
    if (verdict.kind === 'auth' || verdict.kind === 'transport') {
      blockRls(
        `the anon call to ${name} failed before reaching a permission decision`,
        `${verdict.kind}: ${verdict.detail}`,
      )
      console.log('  An auth/transport failure is not a permission denial; fix the key and re-run `rls`.')
      process.exitCode = 3
      return 'stop'
    }
    if (verdict.kind === 'hidden') {
      console.log(`BLOCKED: ${name} is not exposed to anon through PostgREST (${verdict.detail}).`)
      console.log('  That is not the same as a revoked EXECUTE; confirm the grant in SQL (05 / 09) before')
      console.log('  calling this verified.')
      process.exitCode = 3
      return 'stop'
    }
    check(
      `anon cannot execute ${name}`,
      false,
      `the call reached the function body: ${verdict.detail}`,
    )
    return 'ok'
  }

  for (const table of ['warehouses', 'stock_levels', 'stock_movements']) {
    const out = await probe(`anon cannot read ${table}`, `the anon read of ${table} failed for a non-RLS reason`, () =>
      anon.from(table).select('*').limit(1),
    )
    if (out === 'stop') return
  }

  // Every SECURITY DEFINER RPC the rollout touches has to answer "permission
  // denied" for the anon key, not just be hard to find:
  //   * the seven ledger functions (migration 1);
  //   * `commit_order_stock`, the legacy RPC migration 7 locks — it moves
  //     products.stock from the browser key if the lock is missing;
  //   * `increment_download_count`, locked by migration 8.
  // A leaked grant shows up here as a FAIL (the body ran) or as a BLOCKED
  // disclosure, never as a PASS.
  const calls = [
    ['adjust_stock', { p_product_id: null, p_quantity: 1, p_reason: 'anon probe' }],
    ['reserve_order_stock', { p_order_id: null }],
    ['confirm_order_stock', { p_order_id: null }],
    ['release_order_stock', { p_order_id: null, p_reason: 'anon probe' }],
    ['return_order_stock', { p_order_id: null, p_reason: 'anon probe' }],
    ['release_expired_reservations', { p_limit: 1 }],
    ['apply_stock_movement', { p_product_id: null, p_type: 'adjustment', p_quantity: 1, p_reason: 'anon probe' }],
    ['commit_order_stock', { p_order_id: null }],
    ['increment_download_count', { p_download_id: null }],
  ]
  for (const [name, args] of calls) {
    const out = await probeRpc(name, args)
    if (out === 'stop') return
  }
}

/*
 * Clears holds a previous run left behind (a `l` run that stopped half way, for
 * example). It only touches orders this harness created, still unpaid, and not
 * COD: a COD order commits at creation, so one that is still pending/pending
 * cannot be holding a reservation. One RPC per order, nothing else is written.
 */
modes.release = async () => {
  console.log('\n== release: clear leftover harness holds ==')

  const { data: rows, error } = await db
    .from('orders')
    .select('id,order_number,status,payment_status,payment_method')
    .like('order_number', 'E2E-%')
    .eq('status', 'pending')
    .eq('payment_status', 'pending')
    .neq('payment_method', 'cod')
    .order('created_at', { ascending: true })
  if (error) {
    check('leftover orders readable', false, error.message)
    return
  }

  const leftovers = rows ?? []
  info(`${leftovers.length} leftover pending harness order(s)`)
  for (const o of leftovers) {
    const out = await rpc('release_order_stock', {
      p_order_id: o.id,
      p_reason: 'e2e cleanup: release a leftover hold',
    })
    // A second run finds the same rows. `reservation_already_released` and
    // `already_committed` both mean the RPC has nothing left to release here,
    // which is a clean state, not a failure.
    const clean = !out.ok && (out.error === 'reservation_already_released' || out.error === 'already_committed')
    const line = out.ok ? 'released' : clean ? `nothing to release (${out.error})` : `ERROR ${out.error}`
    console.log(`  ${o.order_number}  ${line}`)
    check(`${o.order_number}: hold released`, out.ok || clean, out.ok ? '' : out.error)
  }

  const p = await loadProduct()
  const after = await snapshot(p.id)
  // The scenario baselines start from zero: no order outside the run holds a
  // unit of the fixture. After every leftover hold is released it must be there
  // again, and the cached column must still equal the ledger.
  check(`${p.slug} reserved is back to the baseline`, after.reserved === 0, `reserved=${after.reserved}`)
  check(
    'cache still follows the ledger',
    after.cache === Math.floor(after.available),
    `cache=${after.cache} available=${after.available}`,
  )
}

modes.all = async () => {
  // G runs first, while the product is still empty; legacy runs last because it
  // deliberately bypasses the ledger.
  // `l` is left out: it needs a running app with a staging-only HMAC secret.
  // `j-setup` is left out too: each run would seed two more units and leave two
  // more holds behind, so J stays a deliberate two-step of its own (j-setup, the
  // manual created_at update, j-verify).
  // `m` is left out so this list keeps its documented length; run it on its own
  // after touching the cancel/refund path (it is self-balancing: it seeds one
  // unit and returns it).
  for (const m of ['preflight', 'g', 'seed', 'a', 'c', 'd', 'e', 'f', 'guard', 'h', 'i', 'k', 'legacy', 'rls']) {
    await modes[m]()
  }
}

const mode = (process.argv[2] || '').trim()
if (!modes[mode]) {
  console.error(`Unknown mode "${mode}". Use one of: ${Object.keys(modes).join(', ')}`)
  process.exit(2)
}
try {
  await modes[mode]()
} catch (error) {
  console.error(`\nABORTED: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
summarize()
