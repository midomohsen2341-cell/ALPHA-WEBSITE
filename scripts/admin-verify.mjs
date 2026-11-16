#!/usr/bin/env node
/**
 * Read-only check after a dashboard test pass:
 *   npm run admin:verify
 *
 * Prints audit entries, order status history and catalogue counters straight
 * from the database (service role, read-only). Nothing is written.
 */
import fs from 'node:fs'
import path from 'node:path'

const file = path.resolve('.env.local')
if (fs.existsSync(file)) {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (!match) continue
    const value = match[2].replace(/^["']|["']$/g, '')
    if (!process.env[match[1]]) process.env[match[1]] = value
  }
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
if (!url || !key) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env.local.')
  process.exitCode = 1
}

const headers = { apikey: key, authorization: `Bearer ${key}` }

async function get(pathname) {
  const res = await fetch(`${url}/rest/v1/${pathname}`, { headers })
  if (!res.ok) return { ok: false, status: res.status, body: await res.text() }
  return { ok: true, rows: await res.json() }
}

const short = (value) => String(value ?? '—').slice(0, 40)

if (url && key) {
  console.log('\nAlpha Solutions — dashboard data check\n')

  const audit = await get('admin_audit_log?select=actor_email,actor_role,action,target_table,summary,created_at&order=created_at.desc&limit=8')
  if (!audit.ok) {
    console.log(`  audit log: NOT PROVISIONED (HTTP ${audit.status}) — migration 20260501000006 pending`)
  } else if (audit.rows.length === 0) {
    console.log('  audit log: table present, 0 entries (no dashboard change has been made yet)')
  } else {
    console.log(`  audit log: ${audit.rows.length} latest entries`)
    for (const row of audit.rows) {
      console.log(`    ${short(row.created_at)}  ${short(row.actor_email)}  ${short(row.action)}  ${short(row.target_table)}  ${short(row.summary)}`)
    }
  }

  const history = await get('order_status_history?select=order_id,from_status,to_status,actor,created_at&order=created_at.desc&limit=6')
  if (history.ok) {
    console.log(`\n  order status history: ${history.rows.length} latest entries`)
    for (const row of history.rows) {
      console.log(`    ${short(row.created_at)}  ${short(row.from_status)} -> ${short(row.to_status)}  ${short(row.actor)}`)
    }
  }

  const orders = await get('orders?select=status,payment_status,total')
  if (orders.ok) {
    const byStatus = {}
    for (const row of orders.rows) byStatus[row.status] = (byStatus[row.status] ?? 0) + 1
    console.log(`\n  orders: ${orders.rows.length} total  ${JSON.stringify(byStatus)}`)
  }

  const products = await get('products?select=status,stock')
  if (products.ok) {
    const byStatus = {}
    let low = 0
    for (const row of products.rows) {
      byStatus[row.status] = (byStatus[row.status] ?? 0) + 1
      if (row.stock <= 5) low += 1
    }
    console.log(`  products: ${products.rows.length} total  ${JSON.stringify(byStatus)}  low stock: ${low}`)
  }

  const coupons = await get('coupons?select=code,is_active')
  if (coupons.ok) console.log(`  coupons: ${coupons.rows.length}`)
  console.log('')
}
