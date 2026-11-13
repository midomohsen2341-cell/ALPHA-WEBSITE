// Temporary verification harness: exercises the header cart drawer in both
// locales, at three viewports, against a dev and a production server.
import { chromium } from 'playwright'
import fs from 'node:fs'

const en = JSON.parse(fs.readFileSync('messages/en.json', 'utf8'))
const ar = JSON.parse(fs.readFileSync('messages/ar.json', 'utf8'))
const M = { en, ar }

const BASES = [
  { name: 'dev', url: 'http://localhost:4886' },
  { name: 'prod', url: 'http://localhost:6177' },
]
const VIEWPORTS = [
  { w: 375, h: 812 },
  { w: 768, h: 900 },
  { w: 1280, h: 900 },
]

const CART_BUTTON = 'header button:has(svg.lucide-shopping-bag)'
const DIALOG = '[role="dialog"][aria-modal="true"]'

const results = []
function check(scope, name, ok, detail = '') {
  results.push({ scope, name, ok, detail })
  if (!ok) console.log(`  FAIL [${scope}] ${name}${detail ? ` — ${detail}` : ''}`)
}

const SEED = [
  { slug: 'verify-cam', name: { en: 'Verify Camera', ar: 'كاميرا تحقق' }, price: 1200, quantity: 1, stock: 10 },
  { slug: 'verify-sw', name: { en: 'Verify Switch', ar: 'سويتش تحقق' }, price: 800, quantity: 2, stock: 8 },
]

async function openDrawer(page) {
  await page.locator(CART_BUTTON).first().click()
  const dialog = page.locator(DIALOG)
  await dialog.waitFor({ state: 'visible', timeout: 5000 })
  return dialog
}

async function closeViaEscape(page) {
  await page.keyboard.press('Escape')
  await page.locator(DIALOG).waitFor({ state: 'detached', timeout: 5000 })
}

const browser = await chromium.launch()

for (const base of BASES) {
  for (const locale of ['en', 'ar']) {
    const scope = `${base.name}/${locale}`
    console.log(`\n=== ${scope} ===`)
    const msgs = M[locale]
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    const page = await context.newPage()
    const consoleErrors = []
    page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()))
    page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`))

    await page.goto(`${base.url}/${locale}`, { waitUntil: 'networkidle' })
    await page.locator(CART_BUTTON).first().waitFor({ state: 'visible' })

    if (locale === 'ar') {
      check(scope, 'document dir is rtl', (await page.evaluate(() => document.documentElement.dir)) === 'rtl')
    }
    check(scope, 'no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))

    // ---- Empty state -------------------------------------------------------
    let dialog = await openDrawer(page)
    check(scope, 'title localized', (await dialog.getAttribute('aria-label')) === msgs.cart.title, await dialog.getAttribute('aria-label'))
    const bodyText = await dialog.innerText()
    check(scope, 'empty copy shown', bodyText.includes(msgs.cart.empty), msgs.cart.empty)
    check(scope, 'empty note shown', bodyText.includes(msgs.cart.emptyNote))
    check(scope, 'empty state has no subtotal', !bodyText.includes(msgs.cart.subtotal))
    const overflowOpen = await page.evaluate(() => document.body.style.overflow)
    check(scope, 'scroll locked while open', overflowOpen === 'hidden', `overflow=${JSON.stringify(overflowOpen)}`)

    await closeViaEscape(page)
    check(scope, 'Escape closes', (await page.locator(DIALOG).count()) === 0)
    const overflowClosed = await page.evaluate(() => document.body.style.overflow)
    check(scope, 'scroll restored after close', overflowClosed === '', `overflow=${JSON.stringify(overflowClosed)}`)
    const focusAfterEscape = await page.evaluate(() => {
      const el = document.activeElement
      return { tag: el?.tagName ?? null, inHeader: Boolean(el?.closest?.('header')), hasBag: Boolean(el?.querySelector?.('svg.lucide-shopping-bag')) }
    })
    check(scope, 'focus returned to cart trigger after Escape', focusAfterEscape.tag === 'BUTTON' && focusAfterEscape.inHeader && focusAfterEscape.hasBag, JSON.stringify(focusAfterEscape))

    // ---- One item ----------------------------------------------------------
    await page.evaluate((items) => localStorage.setItem('alpha-eg.cart.v1', JSON.stringify([items[0]])), SEED)
    await page.reload({ waitUntil: 'networkidle' })
    dialog = await openDrawer(page)
    let rows = dialog.locator('li')
    check(scope, '1 item -> 1 row', (await rows.count()) === 1, `rows=${await rows.count()}`)
    check(scope, '1 item row shows localized name', (await rows.first().innerText()).includes(SEED[0].name[locale]))
    check(scope, '1 item subtotal shown', (await dialog.innerText()).includes(msgs.cart.subtotal))
    await closeViaEscape(page)
    check(scope, 'header badge shows 1', (await page.locator(CART_BUTTON).first().innerText()).trim() === '1')

    // ---- Two items + quantity + remove ------------------------------------
    await page.evaluate((items) => localStorage.setItem('alpha-eg.cart.v1', JSON.stringify(items)), SEED)
    await page.reload({ waitUntil: 'networkidle' })
    dialog = await openDrawer(page)
    rows = dialog.locator('li')
    check(scope, '2 items -> 2 rows', (await rows.count()) === 2, `rows=${await rows.count()}`)

    const secondRow = rows.nth(1)
    const qtySpan = secondRow.locator('span[aria-live="polite"]')
    check(scope, 'second row qty is 2', (await qtySpan.innerText()).trim() === '2', await qtySpan.innerText())
    await secondRow.locator('button').nth(2).click() // plus
    await page.waitForTimeout(120)
    check(scope, 'increase qty -> 3', (await qtySpan.innerText()).trim() === '3', await qtySpan.innerText())
    await secondRow.locator('button').nth(1).click() // minus
    await page.waitForTimeout(120)
    check(scope, 'decrease qty -> 2', (await qtySpan.innerText()).trim() === '2', await qtySpan.innerText())

    // Removing drops the row entirely and updates the header badge.
    await rows.first().locator('button').first().click()
    await page.waitForTimeout(150)
    check(scope, 'remove -> 1 row left', (await dialog.locator('li').count()) === 1, `rows=${await dialog.locator('li').count()}`)
    await closeViaEscape(page)
    check(scope, 'badge after remove is 2', (await page.locator(CART_BUTTON).first().innerText()).trim() === '2', await page.locator(CART_BUTTON).first().innerText())

    // ---- Backdrop click (wide viewport only: at 375 the panel is full width) ----
    await page.setViewportSize({ width: 1280, height: 900 })
    await openDrawer(page)
    await page.mouse.click(locale === 'ar' ? 1270 : 10, 300)
    await page.locator(DIALOG).waitFor({ state: 'detached', timeout: 5000 }).then(
      () => check(scope, 'backdrop click closes', true),
      () => check(scope, 'backdrop click closes', false, 'dialog still open'),
    )
    const focusAfterBackdrop = await page.evaluate(() => Boolean(document.activeElement?.querySelector?.('svg.lucide-shopping-bag')))
    check(scope, 'focus returned to cart trigger after backdrop close', focusAfterBackdrop)

    // ---- Viewports ---------------------------------------------------------
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.w, height: vp.h })
      dialog = await openDrawer(page)
      await page.waitForTimeout(320) // let the slide-in settle
      const box = await dialog.boundingBox()
      const expectedWidth = Math.min(vp.w, 420)
      check(scope, `${vp.w}px drawer width ${expectedWidth}`, Math.abs(box.width - expectedWidth) <= 1, `width=${box.width}`)
      check(scope, `${vp.w}px drawer full height`, Math.abs(box.height - vp.h) <= 1, `height=${box.height}`)
      const expectedX = locale === 'ar' ? 0 : vp.w - expectedWidth
      check(scope, `${vp.w}px drawer on ${locale === 'ar' ? 'left (rtl end)' : 'right'} edge`, Math.abs(box.x - expectedX) <= 1, `x=${box.x} expected=${expectedX}`)
      check(scope, `${vp.w}px no horizontal overflow with drawer open`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
      // Panel content must stay inside the panel.
      const clipped = await page.evaluate(() => {
        const el = document.querySelector('[role="dialog"][aria-modal="true"]')
        const r = el.getBoundingClientRect()
        return r.left >= -1 && r.right <= window.innerWidth + 1
      })
      check(scope, `${vp.w}px drawer within viewport`, clipped)
      await closeViaEscape(page)
    }

    // Console must stay clean while the drawer is used.
    check(scope, 'no console errors during run', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))

    await context.close()
  }
}

await browser.close()

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
if (failed.length) {
  console.log(`FAILED (${failed.length}):`)
  for (const f of failed) console.log(` - [${f.scope}] ${f.name} ${f.detail}`)
  process.exit(1)
}
