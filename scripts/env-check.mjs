#!/usr/bin/env node
/** 
 * Env check: reports PRESENT/MISSING for required vars only.
 * Required: NEXT_PUBLIC_SITE_URL, NEXT_PUBLIC_SUPABASE_URL,
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ORDER_TOKEN_SECRET.
 * Paymob/Resend are reported as OPTIONAL (PRESENT/MISSING), not failures.
 * Exits non-zero if any required variable is missing or invalid.
 *
 * Usage:
 *   npm run env:check            # reads .env.local (development)
 *   npm run env:check:host       # reads the host process environment (--host)
 *
 * Use --host on any machine that is about to publish: there the values come
 * from the platform (or from an exported shell), not from .env.local, so
 * validating the local file would pass while the deploy is broken.
 */
import fs from 'node:fs'
import path from 'node:path'

const useHostEnv = process.argv.includes('--host')
const envPath = path.resolve(process.env.NEXT_PUBLIC_ENV_FILE || '.env.local')
const env = {}

if (useHostEnv) {
  // Host values only. Nothing is printed from here beyond PRESENT/MISSING.
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') env[key] = value
  }
  console.log(`source: host process environment (NODE_ENV=${process.env.NODE_ENV ?? 'unset'})`)
} else {
  const raw = fs.readFileSync(envPath, 'utf8')
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.substring(0, eqIdx).trim()
    let val = trimmed.substring(eqIdx + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    env[key] = val
  }
  console.log(`source: ${envPath}`)
}

const required = [
  'NEXT_PUBLIC_SITE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'ORDER_TOKEN_SECRET',
]

const optional = [
  'PAYMOB_API_KEY',
  'PAYMOB_HMAC_SECRET',
  'PAYMOB_CARD_INTEGRATION_ID',
  'PAYMOB_MEEZA_INTEGRATION_ID',
  'PAYMOB_WALLET_INTEGRATION_ID',
  'PAYMOB_IFRAME_ID',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'ADMIN_ORDER_EMAIL',
]

function isPresent(k) { return k in env && env[k] !== '' }

function checkRequired() {
  let anyFail = false

  // A misspelled secret name (ORDER_TOKEN_SERCET, ...) silently disables the real
  // variable, so the value nobody reads must never be the only one present.
  const misspelled = Object.keys(env).filter((key) => /SERCET/i.test(key))
  if (misspelled.length > 0) {
    console.log(`INVALID key names (misspelled): ${misspelled.join(', ')}`)
    anyFail = true
  }
  for (const k of required) {
    const present = isPresent(k)
    // Print only PRESENT or MISSING
    console.log(`${k}: ${present ? 'PRESENT' : 'MISSING'}`)

    if (!present) { anyFail = true; continue }

    // Validation per variable
    if (k === 'NEXT_PUBLIC_SITE_URL') {
      // must be http:// or https://, no trailing slash
      try {
        const u = new URL(env[k])
        if (u.pathname !== '/') { console.log(`  -> INVALID: NEXT_PUBLIC_SITE_URL has trailing path`); anyFail = true }
        if (!['http:', 'https:'].includes(u.protocol)) { console.log(`  -> INVALID: protocol must be http: or https:`); anyFail = true }
      } catch (e) { console.log(`  -> INVALID: not a valid URL`); anyFail = true }
    }

    if (k === 'NEXT_PUBLIC_SUPABASE_URL') {
      if (!env[k].startsWith('https://')) { console.log('  -> INVALID: must start with https://'); anyFail = true }
      if (!env[k].endsWith('.supabase.co')) { console.log('  -> INVALID: must end with .supabase.co'); anyFail = true }
    }

    if (k === 'NEXT_PUBLIC_SUPABASE_ANON_KEY') {
      if (env[k].length < 20) { console.log('  -> INVALID: looks too short'); anyFail = true }
    }

    if (k === 'SUPABASE_SERVICE_ROLE_KEY') {
      // Must NOT be under NEXT_PUBLIC_ name
      const publicVersion = env[`NEXT_PUBLIC_${k}`]
      if (publicVersion) { console.log(`  -> INVALID: SUPABASE_SERVICE_ROLE_KEY defined under NEXT_PUBLIC_ name`); anyFail = true }
    }

    if (k === 'ORDER_TOKEN_SECRET') {
      const val = env[k]
      // Production signs real order links with this: a short or default value is
      // forgeable, so it fails instead of degrading.
      const production = (env.NODE_ENV ?? process.env.NODE_ENV) === 'production'
      const hint = production ? ' (production needs at least 32 random bytes: openssl rand -hex 32)' : ''
      // Must be at least 32 chars and not the dev placeholder
      if (val.length < 32) { console.log(`  -> INVALID: less than 32 characters${hint}`); anyFail = true }
      if (val === 'dev-change-me-32-chars-min-alpha-eg' || val.toLowerCase().includes('dev-change-me')) {
        console.log('  -> INVALID: is the old hardcoded dev placeholder')
        anyFail = true
      }
    }
  }
  return anyFail
}

function checkOptional() {
  for (const k of optional) {
    const present = isPresent(k)
    console.log(`${k}: ${present ? 'PRESENT' : 'MISSING'}`)
  }
}

const reqFail = checkRequired()
checkOptional()

if (reqFail) { process.exit(1) } else { process.exit(0) }