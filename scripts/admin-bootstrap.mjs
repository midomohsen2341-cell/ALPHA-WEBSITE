#!/usr/bin/env node
/**
 * Admin bootstrap helper.
 *
 *   npm run admin:status               # what is applied and who has a staff role
 *   npm run admin:promote -- you@x.com # confirm + grant admin to an EXISTING account
 *
 * Uses the service-role key from .env.local (server-side only, never printed).
 * It never creates accounts: sign up on the storefront first, then promote.
 */
import fs from 'node:fs'
import path from 'node:path'

function loadEnv() {
  const file = path.resolve('.env.local')
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (!match) continue
      const value = match[2].replace(/^["']|["']$/g, '')
      if (!process.env[match[1]]) process.env[match[1]] = value
    }
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env.local.')
    process.exitCode = 1
    return null
  }
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL.trim(),
    key: process.env.SUPABASE_SERVICE_ROLE_KEY.trim(),
  }
}

const env = loadEnv()

function headers(extra = {}) {
  return { apikey: env.key, authorization: `Bearer ${env.key}`, 'content-type': 'application/json', ...extra }
}

/** True when the table is reachable (i.e. the migration has been applied). */
async function tableExists(table) {
  const res = await fetch(`${env.url}/rest/v1/${table}?select=id&limit=1`, { headers: headers() })
  if (res.ok) return true
  const body = await res.text()
  return !/PGRST205|does not exist|Could not find the table/i.test(body)
}

async function listAuthUsers() {
  const users = []
  for (let page = 1; page <= 20; page += 1) {
    const res = await fetch(`${env.url}/auth/v1/admin/users?page=${page}&per_page=100`, { headers: headers() })
    if (!res.ok) return []
    const body = await res.json()
    const batch = body.users ?? []
    users.push(...batch)
    if (batch.length < 100) break
  }
  return users
}

async function getProfiles() {
  const res = await fetch(`${env.url}/rest/v1/profiles?select=id,role,full_name,created_at`, { headers: headers() })
  if (!res.ok) return []
  return (await res.json()) ?? []
}

async function status() {
  const audit = await tableExists('admin_audit_log')
  const profiles = await getProfiles()
  const users = await listAuthUsers()
  const staff = profiles.filter((member) => ['admin', 'editor', 'support'].includes(member.role))

  console.log('\nAlpha Solutions — admin readiness\n')
  console.log(`  audit table (admin_audit_log): ${audit ? 'present' : 'MISSING — apply migration 20260501000006'}`)
  console.log(`  auth accounts: ${users.length}`)
  console.log(`  profile rows: ${profiles.length}`)
  console.log(`  staff profiles: ${staff.length}`)
  for (const member of staff) console.log(`    - ${member.role}: ${member.full_name || member.id}`)

  if (users.length === 0) {
    console.log('\n  Next: sign up at http://localhost:4886/en/signup, then run:')
    console.log('        npm run admin:promote -- <that email>')
  } else if (!staff.some((member) => member.role === 'admin')) {
    console.log('\n  Next: npm run admin:promote -- <email of the account you signed up with>')
  } else {
    console.log('\n  Ready: open http://localhost:4886/en/admin and sign in.')
  }
  if (!audit) console.log('  Audit trail stays off until the migration is applied (staff actions still work).')
  console.log('')
}

async function promote(email) {
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('Usage: npm run admin:promote -- you@example.com')
    process.exitCode = 1
    return
  }

  const users = await listAuthUsers()
  const user = users.find((candidate) => (candidate.email ?? '').toLowerCase() === email.toLowerCase())
  if (!user) {
    console.error(`No account found for ${email}. Sign up on the storefront first, then run this again.`)
    process.exitCode = 1
    return
  }

  const existing = await fetch(`${env.url}/rest/v1/profiles?select=id,role&id=eq.${user.id}`, { headers: headers() })
  const rows = existing.ok ? await existing.json() : []
  const before = rows[0]?.role ?? null

  // Pre-confirm the address: this project requires email confirmation, and the
  // built-in mailer may not deliver. No email is sent by this step.
  const confirm = await fetch(`${env.url}/auth/v1/admin/users/${user.id}`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ email_confirm: true }),
  })
  if (!confirm.ok) console.warn(`  (could not pre-confirm the email: ${confirm.status} — use the confirmation link instead)`)

  const res = await fetch(`${env.url}/rest/v1/profiles?on_conflict=id`, {
    method: 'POST',
    headers: headers({ prefer: 'resolution=merge-duplicates,return=representation' }),
    body: JSON.stringify([
      { id: user.id, role: 'admin', full_name: user.user_metadata?.full_name ?? null },
    ]),
  })
  if (!res.ok) {
    console.error('Could not grant the role:', res.status, (await res.text()).slice(0, 300))
    process.exitCode = 1
    return
  }

  console.log(`\n  ${email}: ${before ?? 'no profile'} -> admin`)
  console.log('  Open http://localhost:4886/en/admin and sign in with that account.')
  if (!(await tableExists('admin_audit_log'))) {
    console.log('  Note: audit log is still off until migration 20260501000006 is applied.')
  }
  console.log('')
}

const [command, arg] = process.argv.slice(2)
if (env) {
  if (command === 'promote') await promote(arg)
  else if (command === 'status' || command === undefined) await status()
  else {
    console.error('Usage: node scripts/admin-bootstrap.mjs [status|promote <email>]')
    process.exitCode = 1
  }
}
