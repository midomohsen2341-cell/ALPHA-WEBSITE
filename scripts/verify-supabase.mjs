#!/usr/bin/env node
/**
 * Verifies Supabase env + migrations + seed by checking row counts.
 * Usage: node --env-file=.env.local scripts/verify-supabase.mjs
 *   or: npm run db:verify
 */
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
const missing = []
if (!url) missing.push('NEXT_PUBLIC_SUPABASE_URL')
if (!service) missing.push('SUPABASE_SERVICE_ROLE_KEY')
if (missing.length) {
  console.error('FAIL: missing env vars:', missing.join(', '))
  console.error('Create .env.local from .env.example and fill Supabase keys (see SUPABASE_SETUP.md).')
  process.exit(1)
}

const supabase = createClient(url, service, { auth: { persistSession: false } })

const checks = [
  ['brands', 1],
  ['categories', 1],
  ['products', 1],
  ['hero_slides', 1],
  ['blog_posts', 1],
  ['faqs', 0], // may be 0 depending on seed, but table must exist
  ['shipping_rates', 1],
  ['coupons', 0],
  ['orders', 0],
  ['order_items', 0],
  ['payment_events', 0],
  ['order_status_history', 0],
  ['profiles', 0],
  ['newsletter_subscribers', 0],
  ['contact_messages', 0],
  ['settings', 0],
  ['rate_limits', 0],
]

let failed = false
console.log('Verifying Supabase project:', url)
for (const [table, min] of checks) {
  const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true })
  if (error) {
    failed = true
    console.error(`FAIL  ${table}: ${error.message} (migration missing or RLS/config issue)`)
  } else {
    const n = count ?? 0
    const ok = n >= min
    if (!ok) failed = true
    console.log(`${ok ? 'OK' : 'WARN'}   ${table}: ${n} rows${min > 0 ? ` (expected >= ${min})` : ''}`)
  }
}

// Function presence checks (best-effort via RPC error shape)
for (const [fn, args] of [
  ['commit_order_stock', { p_order_id: '00000000-0000-0000-0000-000000000000' }],
  ['consume_coupon', { p_coupon_id: '00000000-0000-0000-0000-000000000000', p_order_id: '00000000-0000-0000-0000-000000000000', p_user_id: null, p_subtotal: 0 }],
  ['check_rate_limit', { p_key: '__verify__', p_limit: 1, p_window_seconds: 60 }],
]) {
  const { error } = await supabase.rpc(fn, args)
  if (error && /function .* does not exist|schema cache/i.test(error.message)) {
    failed = true
    console.error(`FAIL  function ${fn}: ${error.message}`)
  } else {
    console.log(`OK    function ${fn}: present`)
  }
}

// Anon must NOT be able to execute the SECURITY DEFINER RPCs (000005).
// Uses the anon key (not service_role) and expects a permission-denied error.
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
if (!anonKey) {
  failed = true
  console.error('FAIL  anon EXECUTE check: NEXT_PUBLIC_SUPABASE_ANON_KEY missing')
} else {
  const anon = createClient(url, anonKey, { auth: { persistSession: false } })
  for (const [fn, args] of [
    ['commit_order_stock', { p_order_id: '00000000-0000-0000-0000-000000000000' }],
    ['consume_coupon', { p_coupon_id: '00000000-0000-0000-0000-000000000000', p_order_id: '00000000-0000-0000-0000-000000000000', p_user_id: null, p_subtotal: 0 }],
    ['check_rate_limit', { p_key: '__verify_anon__', p_limit: 1, p_window_seconds: 60 }],
  ]) {
    const { error } = await anon.rpc(fn, args)
    const denied = error && /permission denied|not authorized|42501|PGRST/i.test(error.message + ' ' + (error.code || ''))
    if (denied) {
      console.log(`OK    anon cannot execute ${fn}: ${error.message}`)
    } else if (!error) {
      failed = true
      console.error(`FAIL  anon CAN execute ${fn} (expected permission denied — apply 000005)`)
    } else {
      // Some other error (e.g. function missing) — treat as not-executable but flag if schema-cache
      if (/does not exist|schema cache/i.test(error.message)) {
        failed = true
        console.error(`FAIL  function ${fn}: ${error.message}`)
      } else {
        console.log(`OK    anon cannot execute ${fn} (${error.message})`)
      }
    }
  }
}

if (failed) {
  console.error('\nVerification FAILED. Apply migrations 000000-000005 in order and run `npm run db:seed` (see SUPABASE_SETUP.md).')
  process.exit(1)
}
console.log('\nVerification PASSED (tables/functions reachable).')
