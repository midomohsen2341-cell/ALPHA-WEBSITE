/**
 * Functional flows on the production build. Read-only: it never submits an
 * order, never signs in and never writes to the database.
 *
 *   node scripts/c9-flows.mjs --base http://localhost:4887
 *
 * Checks: guest wishlist survives a reload, the FAQ accordion opens with the
 * keyboard, WhatsApp links carry the business number, add-to-cart reaches the
 * checkout page, the language switch keeps the path, and the theme choice
 * persists across a reload without a flash.
 */
import fs from 'node:fs'
import { chromium } from 'playwright'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const BASE = arg('base', 'http://localhost:4887').replace(/\/+$/, '')
const OUT = 'assets-source/generated/c9'
const WHATSAPP = '201203361381'

let browser
try {
  browser = await chromium.launch()
} catch {
  browser = await chromium.launch({ channel: 'msedge' })
}
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
const consoleErrors = []
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})

const results = {}
const record = (name, ok, detail) => {
  results[name] = { ok, detail }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`)
}

// 1. Guest wishlist survives a reload.
await page.goto(`${BASE}/en/products/ip-bullet-camera-8mp`, { waitUntil: 'networkidle' })
const saveButton = page.locator('button[aria-label*="wishlist" i]').first()
if (await saveButton.count()) {
  await saveButton.click()
  await page.waitForTimeout(400)
  await page.reload({ waitUntil: 'networkidle' })
  const stored = await page.evaluate(() => localStorage.getItem('alpha-eg.wishlist.v1') ?? '')
  record('wishlist.guest.persist', stored.includes('ip-bullet-camera-8mp'), `localStorage entry: ${stored.slice(0, 60)}`)
} else {
  record('wishlist.guest.persist', false, 'no wishlist button found on the product page')
}

// 2. FAQ accordion opens from the keyboard.
await page.goto(`${BASE}/en/support`, { waitUntil: 'networkidle' })
const faqTrigger = page.locator('button[aria-expanded]').first()
if (await faqTrigger.count()) {
  await faqTrigger.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  const expanded = await faqTrigger.getAttribute('aria-expanded')
  record('faq.keyboard', expanded === 'true', `aria-expanded=${expanded}`)
} else {
  record('faq.keyboard', false, 'no accordion trigger with aria-expanded on /en/support')
}

// 3. WhatsApp links carry the business number.
await page.goto(`${BASE}/en`, { waitUntil: 'networkidle' })
const whatsappLinks = await page.locator('a[href*="wa.me"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
const allNumbered = whatsappLinks.length > 0 && whatsappLinks.every((href) => href.includes(WHATSAPP))
record('whatsapp.number', allNumbered, `${whatsappLinks.length} link(s), first: ${whatsappLinks[0] ?? 'none'}`)

// 4. Add to cart reaches checkout (no order is placed).
await page.goto(`${BASE}/en/products/gigabit-switch-24-port`, { waitUntil: 'networkidle' })
const addToCart = page.locator('button').filter({ hasText: /add to cart|added/i }).first()
if (await addToCart.count()) {
  await addToCart.click()
  await page.waitForTimeout(600)
  await page.goto(`${BASE}/en/cart`, { waitUntil: 'networkidle' })
  const cartHasItem = (await page.textContent('body'))?.includes('24-Port Gigabit Switch')
  await page.goto(`${BASE}/en/checkout`, { waitUntil: 'networkidle' })
  const checkoutLoaded = page.url().endsWith('/en/checkout') && ((await page.textContent('body')) ?? '').length > 400
  record('cart.add', Boolean(cartHasItem), `cart page shows the product: ${Boolean(cartHasItem)}`)
  record('checkout.load', checkoutLoaded, `url=${page.url()}`)
} else {
  record('cart.add', false, 'no add-to-cart button on the product page')
  record('checkout.load', false, 'skipped: nothing in the cart')
}

// 5. Language switch keeps the path.
await page.goto(`${BASE}/en/products?category=networks`, { waitUntil: 'networkidle' })
const toArabic = page.locator('a[hreflang="ar"], a[href*="/ar/products"]').first()
if (await toArabic.count()) {
  await toArabic.click()
  await page.waitForLoadState('networkidle')
  record('locale.switch', page.url().includes('/ar/products'), `url=${page.url()}`)
} else {
  record('locale.switch', false, 'no Arabic switch link found')
}

// 6. Theme persists without a flash: set dark, reload, check the attribute
// before the first paint of the hydrated tree.
await page.goto(`${BASE}/en`, { waitUntil: 'networkidle' })
await page.evaluate(() => localStorage.setItem('alpha-theme', 'dark'))
await page.reload({ waitUntil: 'domcontentloaded' })
const themeState = await page.evaluate(() => ({
  attr: document.documentElement.getAttribute('data-theme'),
  bodyBg: getComputedStyle(document.body).backgroundColor,
}))
record('theme.persist', themeState.attr === 'dark', `data-theme=${themeState.attr} bg=${themeState.bodyBg}`)

record('console.errors', consoleErrors.length === 0, `${consoleErrors.length} error(s)${consoleErrors[0] ? `: ${consoleErrors[0]}` : ''}`)

await browser.close()
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(`${OUT}/flows.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2))
console.log(`\nreport: ${OUT}/flows.json`)
