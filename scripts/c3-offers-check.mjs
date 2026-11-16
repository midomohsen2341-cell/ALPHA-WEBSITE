// C3 checks for the offers page.
//
//   node scripts/c3-offers-check.mjs http://localhost:4887
//
// Verifies, in a real browser against the running production build:
//   - the page answers in both locales and is RTL in Arabic
//   - the marked-down section renders the catalogue's discounted product with
//     its old price, its discount badge and a working product link
//   - the coupon section renders either real codes or its empty state (never
//     an invented code)
//   - no console errors / hydration warnings on either locale
//
// Read-only: it never submits a coupon, adds to a cart or writes to the database.

import { chromium } from 'playwright'

const BASE = (process.argv[2] || 'http://localhost:4887').replace(/\/$/, '')
const results = []
let failed = 0

function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed += 1
}

async function launch() {
  const attempts = [{}, { channel: 'msedge' }, { channel: 'chrome' }]
  let lastError
  for (const options of attempts) {
    try {
      return await chromium.launch(options)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

const browser = await launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const consoleErrors = []

page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => consoleErrors.push(error.message))

// English
const response = await page.goto(`${BASE}/en/offers`, { waitUntil: 'networkidle' })
check('page answers 200', response?.status() === 200, String(response?.status()))

const discountedHeading = await page.locator('#offers-discounted').innerText().catch(() => '')
check('discounted section renders', discountedHeading.trim() === 'Marked-down products', discountedHeading.trim())

const cards = page.locator('section[aria-labelledby="offers-discounted"] article')
const cardCount = await cards.count()
check('discounted grid has at least one product', cardCount >= 1, `${cardCount} card(s)`)

if (cardCount > 0) {
  const first = cards.first()
  const text = (await first.innerText()).replace(/\s+/g, ' ')
  check('discounted card shows a percentage badge', /-\d+%/.test(text), text.slice(0, 90))
  const struck = await first.locator('.line-through').count()
  check('discounted card shows the original price crossed out', struck === 1)
  const link = await first.locator('a[href*="/products/"]').first().getAttribute('href')
  check('card links to the product page', Boolean(link && link.includes('/products/')), link || 'no link')
  const price = await first.locator('.text-brand').first().innerText()
  check('card shows a price', /EGP/.test(price), price)
}

// Coupons: real codes or the empty state, never placeholder data.
const couponSection = page.locator('section[aria-labelledby="offers-coupons"]')
const couponCards = couponSection.locator('article')
const couponCount = await couponCards.count()
const couplingText = (await couponSection.innerText()).replace(/\s+/g, ' ')
if (couponCount === 0) {
  check(
    'coupon section shows the empty state when no code is public',
    /No coupon code is public right now/.test(couplingText),
    couplingText.slice(0, 90),
  )
} else {
  const firstCoupon = await couponCards.first().innerText()
  check('coupon card shows a copy button', /Copy code/.test(firstCoupon), firstCoupon.replace(/\s+/g, ' ').slice(0, 80))
}

check('english page is not RTL', (await page.getAttribute('html', 'dir')) !== 'rtl')

// Arabic
const arResponse = await page.goto(`${BASE}/ar/offers`, { waitUntil: 'networkidle' })
check('arabic page answers 200', arResponse?.status() === 200, String(arResponse?.status()))
const arHeading = await page.locator('#offers-discounted').innerText().catch(() => '')
check('arabic heading renders', arHeading.trim() === 'منتجات بسعر مخفّض', arHeading.trim())
check('arabic page is RTL', (await page.getAttribute('html', 'dir')) === 'rtl')

check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '))

await browser.close()

console.log(results.join('\n'))
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed === 0 ? 0 : 1)
