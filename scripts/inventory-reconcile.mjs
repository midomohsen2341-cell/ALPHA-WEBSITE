/**
 * Compares the `products.stock` cache with the ledger, read-only.
 *
 *   node scripts/inventory-reconcile.mjs
 *
 * Credentials come from `.env.staging.local` only
 * (`STAGING_SUPABASE_URL` / `STAGING_SUPABASE_SERVICE_ROLE_KEY`). Production
 * variables are never read, and this script issues SELECTs only: it reports,
 * it never repairs. A repair is an `adjustment` movement with a reason, made by
 * an admin after they decide which number is right.
 *
 * Exit codes: 0 in sync, 1 drift found, 2 configuration missing.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const FILE = '.env.staging.local'

function readStagingEnv() {
  const file = path.resolve(process.cwd(), FILE)
  if (!fs.existsSync(file)) return null
  const env = {}
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const at = line.indexOf('=')
    if (at < 1) continue
    env[line.slice(0, at).trim()] = line.slice(at + 1).trim().replace(/^['"]|['"]$/g, '')
  }
  return env
}

const env = readStagingEnv()
const url = env?.STAGING_SUPABASE_URL ?? ''
const key = env?.STAGING_SUPABASE_SERVICE_ROLE_KEY ?? ''

if (!url || !key) {
  console.error(`Missing STAGING_SUPABASE_URL / STAGING_SUPABASE_SERVICE_ROLE_KEY in ${FILE}.`)
  console.error('Create that file (it is git-ignored) before running the reconciliation.')
  process.exit(2)
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

// A missing table or a refused connection should read as a configuration
// problem, not as a raw stack trace.
function fail(error) {
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`)
  console.error('Nothing was changed: this script only reads.')
  // exitCode rather than exit(): a hard exit while the HTTP agent closes trips
  // a libuv assertion on Windows and loses the code.
  process.exitCode = 2
}
// A top-level await rejection surfaces as uncaughtException in ESM.
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)

async function fetchAll(table, columns, size = 1000) {
  const rows = []
  for (let from = 0; ; from += size) {
    const { data, error } = await db.from(table).select(columns).range(from, from + size - 1)
    if (error) throw new Error(`${table}: ${error.message}`)
    rows.push(...(data ?? []))
    if ((data ?? []).length < size) break
  }
  return rows
}

const products = await fetchAll('products', 'id,slug,stock')
const levels = await fetchAll('stock_levels', 'product_id,on_hand,reserved')

const ledger = new Map()
for (const level of levels) {
  const id = String(level.product_id)
  const current = ledger.get(id) ?? { onHand: 0, reserved: 0, warehouses: 0 }
  ledger.set(id, {
    onHand: current.onHand + Number(level.on_hand),
    reserved: current.reserved + Number(level.reserved),
    warehouses: current.warehouses + 1,
  })
}

const drift = []
let cacheTotal = 0
let ledgerTotal = 0
for (const product of products) {
  const level = ledger.get(String(product.id))
  const cached = Number(product.stock)
  const onHand = level?.onHand ?? 0
  const reserved = level?.reserved ?? 0
  const available = Math.max(0, Math.floor((onHand - reserved) * 1000) / 1000)
  const expected = Math.max(0, Math.floor(available))
  cacheTotal += cached
  ledgerTotal += available
  if (cached !== expected) {
    drift.push({ slug: product.slug, cached, onHand, reserved, available, expected, rows: level?.warehouses ?? 0 })
  }
}

console.log(`products: ${products.length}  stock_levels rows: ${levels.length}`)
console.log(`cache total: ${cacheTotal}  ledger available total: ${ledgerTotal}`)

if (drift.length === 0) {
  console.log('PASS cache matches the ledger for every product.')
  process.exit(0)
}

console.error(`\nFAIL ${drift.length} product(s) out of sync:\n`)
for (const row of drift) {
  console.error(
    `  ${row.slug}: cache=${row.cached} on_hand=${row.onHand} reserved=${row.reserved} ` +
      `available=${row.available} expected_cache=${row.expected} warehouses=${row.rows}`,
  )
}
console.error('\nRepair with an adjustment movement and a reason; never edit products.stock.')
process.exit(1)
