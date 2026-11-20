/**
 * Verifies the reduced-motion marquee: with `prefers-reduced-motion: reduce` the
 * Arabic home at 390px must lay out at the viewport width and paint content,
 * instead of the w-max track pushing the RTL scroll origin off-screen.
 *
 *   node scripts/reduced-motion-check.mjs [baseUrl]
 */
import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = process.argv[2] ?? 'http://localhost:4887'
const OUT = 'assets-source/generated/ui-baseline'
fs.mkdirSync(OUT, { recursive: true })

async function launch() {
  const attempts = [{}, { channel: 'msedge' }, { channel: 'chrome' }]
  let last
  for (const options of attempts) {
    try {
      return await chromium.launch(options)
    } catch (error) {
      last = error
    }
  }
  throw last
}

const browser = await launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  reducedMotion: 'reduce',
  locale: 'ar-EG',
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(`${BASE}/ar`, { waitUntil: 'networkidle' })
await page.waitForTimeout(400)

const metrics = await page.evaluate(() => {
  const doc = document.documentElement
  const track = document.querySelector('.marquee-track')
  const win = document.querySelector('.marquee-window')
  const clones = [...document.querySelectorAll('[data-marquee-clone]')]
  const visibleTiles = [...document.querySelectorAll('.marquee-track > li')].filter(
    (li) => getComputedStyle(li).display !== 'none',
  )
  const h1 = document.querySelector('h1')
  const r = (el) => (el ? el.getBoundingClientRect() : null)
  const cs = track ? getComputedStyle(track) : null
  return {
    dir: doc.getAttribute('dir'),
    clientWidth: doc.clientWidth,
    scrollWidth: doc.scrollWidth,
    overflowX: doc.scrollWidth - doc.clientWidth,
    trackWidth: track ? track.getBoundingClientRect().width : null,
    trackComputedWidth: cs?.width ?? null,
    trackFlexWrap: cs?.flexWrap ?? null,
    trackAnimation: cs?.animationName ?? null,
    trackTransform: cs?.transform ?? null,
    windowOverflow: win ? getComputedStyle(win).overflowX : null,
    cloneCount: clones.length,
    clonesHidden: clones.every((el) => getComputedStyle(el).display === 'none'),
    visibleTileCount: visibleTiles.length,
    visibleTileRows: new Set(visibleTiles.map((li) => Math.round(li.getBoundingClientRect().top))).size,
    firstTileLeft: visibleTiles[0]?.getBoundingClientRect().left ?? null,
    h1: h1 ? { text: h1.textContent?.slice(0, 40), top: h1.getBoundingClientRect().top, left: h1.getBoundingClientRect().left, width: h1.getBoundingClientRect().width } : null,
  }
})

const file = `${OUT}/after-reduced-motion--ar-390.png`
await page.screenshot({ path: file, fullPage: true })
const pageText = (await page.evaluate(() => document.body.innerText)).trim()

console.log(JSON.stringify({ url: page.url(), file, metrics, errors, textLength: pageText.length, firstLine: pageText.split('\n')[0] ?? '' }, null, 2))
await browser.close()

// The bug this guards: the w-max marquee track stayed in flow with motion off
// and pushed the RTL scroll origin off-screen, so the page painted blank.
const failures = []
if (metrics.dir !== 'rtl') failures.push(`document dir is ${metrics.dir}, expected rtl`)
if ((metrics.overflowX ?? 0) > 0) failures.push(`document overflows horizontally by ${metrics.overflowX}px`)
if (!metrics.h1 || metrics.h1.width <= 0) failures.push('no laid-out h1 on the Arabic home')
if (pageText.length === 0) failures.push('page paints no text')
if (errors.length) failures.push(`page error: ${errors[0]}`)
console.log(failures.length ? `\nFAIL (${failures.length}):\n  - ${failures.join('\n  - ')}` : '\nPASS reduced-motion marquee check')
process.exitCode = failures.length ? 1 : 0
