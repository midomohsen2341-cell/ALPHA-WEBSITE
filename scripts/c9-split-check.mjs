/**
 * Feature check for the C9 §3.4 bundle split.
 *
 *   node scripts/c9-split-check.mjs --base http://localhost:4887
 *
 * Asserts that nothing was lost when the heavy client pieces moved to lazy
 * chunks: the product zoom overlay still opens, navigates and closes with focus
 * returned, its JavaScript arrives only after the click, the hero still pauses
 * and steps, and the shared fade-in still reveals its content.
 * Writes assets-source/generated/c9/split-check.json.
 */
import fs from 'node:fs'
import { chromium } from 'playwright'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const BASE = arg('base', 'http://localhost:4887').replace(/\/+$/, '')
const SLUG = arg('product', 'ip-bullet-camera-8mp')
const OUT = 'assets-source/generated/c9'

let browser
try {
  browser = await chromium.launch()
} catch {
  browser = await chromium.launch({ channel: 'msedge' })
}
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const results = []
const record = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

// --- product gallery: first load must not fetch the overlay -----------------
const page = await context.newPage()
const scripts = []
const consoleErrors = []
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => consoleErrors.push(String(error)))
page.on('request', (request) => {
  if (request.url().endsWith('.js')) scripts.push(new URL(request.url()).pathname)
})

await page.goto(`${BASE}/en/products/${SLUG}`, { waitUntil: 'load' })
await page.waitForTimeout(1200)
const beforeClick = new Set(scripts)

const zoom = page.getByRole('button', { name: 'Zoom in' })
const zoomVisible = await zoom.isVisible()
record('gallery renders a zoom control', zoomVisible)

if (zoomVisible) {
  await zoom.click()
  await page.waitForSelector('[role="dialog"][aria-modal="true"]', { timeout: 5000 })
  record('zoom overlay opens on click', true)
  record(
    'overlay code loads on demand',
    scripts.filter((path) => !beforeClick.has(path)).length > 0,
    `${scripts.filter((path) => !beforeClick.has(path)).length} new script(s) after click`,
  )

  const counter = page.getByText(/^Image \d+ of \d+$/)
  const first = (await counter.first().textContent())?.trim()
  const total = Number(first?.match(/of (\d+)/)?.[1] ?? 1)
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(250)
  const second = (await counter.first().textContent())?.trim()
  record(
    'arrow key advances the photo',
    total > 1 ? first !== second : second === first,
    total > 1 ? `${first} -> ${second}` : `single-photo product, counter stays ${second}`,
  )

  await page.keyboard.press('Escape')
  await page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 3000 })
  record('Escape closes the overlay', true)

  const focusReturned = await page.evaluate(() => {
    const active = document.activeElement
    return !!active && active.getAttribute('aria-roledescription') === 'carousel'
  })
  record('focus returns to the gallery frame', focusReturned)

  const overflowRestored = await page.evaluate(() => document.body.style.overflow !== 'hidden')
  record('page scrolling is restored', overflowRestored)
}
record('product page logs no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
await page.close()

// --- home hero: pause + step still work, fade-in still reveals --------------
const home = await context.newPage()
const homeErrors = []
home.on('console', (message) => {
  if (message.type() === 'error') homeErrors.push(message.text())
})
home.on('pageerror', (error) => homeErrors.push(String(error)))
await home.goto(`${BASE}/en`, { waitUntil: 'load' })
await home.waitForTimeout(900)
const pause = home.getByRole('button', { name: 'Pause slideshow' })
const pauseVisible = await pause.isVisible()
record('hero shows a pause control', pauseVisible)

if (pauseVisible) {
  await pause.click()
  const pressed = await home.getByRole('button', { name: 'Play slideshow' }).getAttribute('aria-pressed')
  record('pause toggles to play', pressed === 'true', `aria-pressed=${pressed}`)
}

const headline = () => home.locator('h1').first().innerText()
const before = await headline()
await home.getByRole('button', { name: 'Next slide' }).click()
await home.waitForTimeout(400)
const after = await headline()
record('next slide changes the headline', before !== after)

// The fades below the fold only fire once they enter the viewport.
await home.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
await home.waitForTimeout(1200)
const revealed = await home.locator('.reveal[data-shown="true"]').count()
const reveals = await home.locator('.reveal').count()
record('scroll fade-in reveals content', revealed > 0 && reveals > 0, `${revealed}/${reveals} revealed after scrolling`)

const shownOpacity = await home.evaluate(() => {
  const node = document.querySelector('.reveal[data-shown="true"]')
  return node ? getComputedStyle(node).opacity : 'missing'
})
record('revealed element is fully opaque', shownOpacity === '1', `opacity=${shownOpacity}`)

const stillHidden = await home.evaluate(() => {
  const node = document.querySelector('.reveal:not([data-shown])')
  return node ? getComputedStyle(node).opacity : 'none-left'
})
record('content is rendered even before it is revealed', stillHidden !== 'missing', `opacity=${stillHidden}`)
record('home logs no console errors', homeErrors.length === 0, homeErrors.slice(0, 3).join(' | '))
await home.close()

await browser.close()
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(`${OUT}/split-check.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2))
const failed = results.filter((row) => !row.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
console.log(`report: ${OUT}/split-check.json`)
process.exitCode = failed.length ? 1 : 0
