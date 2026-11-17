/**
 * Empty-state verification for every list page (both locales).
 *
 *   node scripts/c9-empty-states.mjs --base http://localhost:4887
 *
 * Each case drives the page into a genuinely empty result (fresh storage, an
 * impossible filter) and asserts the designed empty copy is on screen — not a
 * blank area and not a spinner. Read-only; writes assets-source/generated/c9/
 * empty-states.json.
 */
import fs from 'node:fs'
import { chromium } from 'playwright'
import en from '../messages/en.json' with { type: 'json' }
import ar from '../messages/ar.json' with { type: 'json' }

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const BASE = arg('base', 'http://localhost:4887').replace(/\/+$/, '')
const OUT = 'assets-source/generated/c9'

const cases = [
  { name: 'wishlist', path: '/wishlist', expected: { en: en.wishlist.emptyTitle, ar: ar.wishlist.emptyTitle } },
  { name: 'cart', path: '/cart', expected: { en: en.cart.empty, ar: ar.cart.empty } },
  {
    name: 'products.no-results',
    path: '/products?category=ups&priceMin=9999999',
    expected: { en: en.products.noProducts, ar: ar.products.noProducts },
  },
  {
    name: 'products.unknown-brand',
    path: '/products?brand=this-brand-does-not-exist',
    expected: { en: en.products.noProducts, ar: ar.products.noProducts },
  },
  { name: 'offers', path: '/offers', expected: { en: en.offers.emptyDiscounted, ar: ar.offers.emptyDiscounted } },
]

let browser
try {
  browser = await chromium.launch()
} catch {
  browser = await chromium.launch({ channel: 'msedge' })
}

const results = []
for (const locale of ['en', 'ar']) {
  for (const item of cases) {
    // A fresh context per case: no cart/wishlist storage carried over.
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    const page = await context.newPage()
    const response = await page.goto(`${BASE}/${locale}${item.path}`, { waitUntil: 'networkidle' })
    const body = (await page.textContent('body')) ?? ''
    const expected = item.expected[locale]
    const found = body.includes(expected)
    // A spinner-only page would have neither the copy nor any list content.
    const spinnerOnly = !found && !/No |لا |empty/i.test(body)
    results.push({
      locale,
      case: item.name,
      status: response ? response.status() : 0,
      expected,
      found,
      spinnerOnly,
    })
    console.log(`${found ? 'PASS' : 'FAIL'}  ${locale} ${item.name.padEnd(24)} status=${response?.status()} expected="${expected.slice(0, 48)}"`)
    await context.close()
  }
}

await browser.close()
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(`${OUT}/empty-states.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2))
const failed = results.filter((row) => !row.found)
console.log(`\n${results.length - failed.length}/${results.length} empty states verified`)
console.log(`report: ${OUT}/empty-states.json`)
process.exit(failed.length ? 1 : 0)
