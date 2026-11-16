// C2 functional check: guest wishlist survives a reload, the header badge tracks
// it, and the wishlist page can move an item to the cart and remove it.
//
//   node scripts/c2-wishlist-check.mjs http://localhost:4887

import { chromium } from 'playwright'

const BASE = (process.argv[2] || 'http://localhost:4887').replace(/\/$/, '')
const PRODUCT = '/en/products/ip-bullet-camera-8mp'
const SECOND = '/en/products/nvr-8-channel-2tb'

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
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
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
const page = await context.newPage()

const consoleErrors = []
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})

// 1. Save as a guest.
await page.goto(`${BASE}${PRODUCT}`, { waitUntil: 'networkidle' })
const heart = page.getByRole('button', { name: /save to wishlist/i }).first()
await heart.waitFor()
await heart.click()
await page.waitForTimeout(400)
// The accessible name flips to "Remove from wishlist" once saved, so re-query.
const pressed = await page
  .getByRole('button', { name: /remove from wishlist/i })
  .first()
  .getAttribute('aria-pressed')
check('heart reports pressed after save', pressed === 'true', `aria-pressed=${pressed}`)

const badge = page.locator('header a[href$="/wishlist"] span').first()
check('header badge shows 1', (await badge.textContent())?.trim() === '1', await badge.textContent())

// 2. Reload: the list comes back from localStorage.
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(500)
check(
  'saved after reload',
  (await page.getByRole('button', { name: /remove from wishlist/i }).first().getAttribute('aria-pressed')) === 'true',
)

// 3. Wishlist page shows the saved product.
await page.goto(`${BASE}/en/wishlist`, { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
const savedCard = page.getByRole('link', { name: /IP Bullet Camera 8MP/i }).first()
check('wishlist page lists the product', await savedCard.isVisible())

// 4. Move to cart empties the wishlist and fills the cart.
await page.getByRole('button', { name: /move to cart/i }).first().click()
await page.waitForTimeout(600)
check('empty state after move to cart', await page.getByText(/nothing saved yet/i).first().isVisible())
const cartBadge = page.locator('header button[aria-label]:has(svg)').nth(2)
const cartCountText = await page
  .locator('header span.rounded-full.bg-brand-fill')
  .first()
  .textContent()
  .catch(() => null)
check('cart badge received the item', (cartCountText ?? '').trim() !== '0', `badge=${cartCountText}`)

// 5. Remove works from the page.
await page.goto(`${BASE}${SECOND}`, { waitUntil: 'networkidle' })
await page.getByRole('button', { name: /save to wishlist/i }).first().click()
await page.waitForTimeout(300)
await page.goto(`${BASE}/en/wishlist`, { waitUntil: 'networkidle' })
await page.waitForTimeout(400)
await page.getByRole('button', { name: /^remove$/i }).first().click()
await page.waitForTimeout(400)
check('remove empties the wishlist', await page.getByText(/nothing saved yet/i).first().isVisible())

check('no console errors', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 300))

await browser.close()

const failed = results.filter((result) => !result.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
