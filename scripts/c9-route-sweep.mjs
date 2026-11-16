/**
 * Route sweep against a running production build.
 *
 *   node scripts/c9-route-sweep.mjs --base http://localhost:4887
 *
 * Requests every sitemap URL (both locales), the private routes that must exist
 * but stay out of search, and unknown slugs that must 404. Records the status
 * and any redirect chain, so an unexpected hop shows up instead of being
 * silently followed. Read-only; writes assets-source/generated/c9/routes.json.
 */
import fs from 'node:fs'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const BASE = arg('base', 'http://localhost:4887').replace(/\/+$/, '')
const OUT = 'assets-source/generated/c9'

const privateRoutes = [
  '/en/cart', '/ar/cart',
  '/en/checkout', '/ar/checkout',
  '/en/account', '/ar/account',
  '/en/account/orders', '/ar/account/orders',
  '/en/wishlist', '/ar/wishlist',
  '/en/login', '/ar/login',
  '/en/signup', '/ar/signup',
  '/en/forgot-password', '/ar/forgot-password',
  '/en/admin', '/ar/admin',
  '/en/_design', '/ar/_design',
  '/en/policies/privacy', '/ar/policies/terms',
]

const expect404 = [
  '/en/products/does-not-exist',
  '/ar/products/does-not-exist',
  '/en/blog/does-not-exist',
  '/ar/blog/does-not-exist',
  '/en/nope', '/ar/nope',
  '/en/products/wifi-dome-camera-4mp',
  '/ar/products/wifi-dome-camera-4mp',
]

const sitemapXml = await (await fetch(`${BASE}/sitemap.xml`)).text()
const publicRoutes = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/^https?:\/\/[^/]+/, ''))

/** Follows redirects manually so the chain is recorded, capped at 5 hops. */
async function probe(path) {
  const chain = []
  let current = path
  for (let hop = 0; hop < 6; hop += 1) {
    const response = await fetch(`${BASE}${current}`, { redirect: 'manual' })
    chain.push(`${response.status} ${current}`)
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      current = location.replace(/^https?:\/\/[^/]+/, '')
      continue
    }
    return { path, status: response.status, final: current, chain, contentType: response.headers.get('content-type') }
  }
  return { path, status: 999, final: current, chain, contentType: null, note: 'redirect loop' }
}

const results = []
for (const path of publicRoutes) results.push(await probe(path))
for (const path of privateRoutes) results.push(await probe(path))
for (const path of expect404) results.push(await probe(path))

const failures = results.filter((row) => {
  const isPrivate = privateRoutes.includes(row.path)
  const must404 = expect404.includes(row.path)
  if (must404) return row.status !== 404
  if (isPrivate) return row.status >= 500 // these may legitimately redirect (e.g. auth)
  return row.status !== 200
})
const chains = results.filter((row) => row.chain.length > 1)

fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(`${OUT}/routes.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2))

console.log(`routes checked: ${results.length} (public ${publicRoutes.length}, private ${privateRoutes.length}, expected-404 ${expect404.length})`)
console.log(`failures: ${failures.length}`)
for (const row of failures) console.log(`  FAIL ${row.status} ${row.path} -> ${row.final}`)
console.log(`redirect chains: ${chains.length}`)
for (const row of chains) console.log(`  ${row.chain.join(' -> ')}`)
const privateStatuses = results.filter((row) => privateRoutes.includes(row.path)).map((row) => `${row.path}=${row.status}`)
console.log('private route statuses:', privateStatuses.join(' '))
console.log(`report: ${OUT}/routes.json`)
