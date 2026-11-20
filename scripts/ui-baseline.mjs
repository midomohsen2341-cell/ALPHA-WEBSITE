/**
 * Before-redesign baseline.
 *
 *   node scripts/ui-baseline.mjs --base http://localhost:4887
 *
 * Captures the regions the redesign phases will be measured against — home
 * header / hero / footer, and one product page — in both locales and both
 * themes. Writes PNGs plus a manifest to assets-source/generated/ui-baseline/.
 *
 * Determinism: motion is left on (what a visitor actually sees), but the brand
 * marquee is frozen with `animation-play-state: paused` and the page is given
 * time to settle before each shot. The hero is captured on slide 1, well inside
 * its 7s autoplay interval.
 *
 * Note: `reducedMotion: 'reduce'` is deliberately NOT used. On this build the
 * reduced-motion override for `.marquee-track` cancels its transform while
 * `w-max` still sets the width, so a 1740px track stays in flow; in RTL that
 * shifts the document's scroll origin and the Arabic home paints blank. The
 * baseline must show what the shop looks like, and it must be reproducible, so
 * motion stays enabled. See the report note about the bug.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const BASE = arg('base', 'http://localhost:4887').replace(/\/+$/, '')
const OUT = arg('out', 'assets-source/generated/ui-baseline')
const LABEL = arg('label', 'before')
const SLUG = arg('slug', 'ups-1500va')

const DESKTOP = { width: 1440, height: 900 }
const MOBILE = { width: 390, height: 844 }

/** Regions on the home page, in capture order (header first: it is sticky). */
const HOME_REGIONS = [
  { key: 'header', selector: 'header' },
  { key: 'hero', selector: 'section[aria-roledescription="carousel"]' },
  { key: 'footer', selector: 'footer' },
]

const files = []
const problems = []

let browser
try {
  browser = await chromium.launch()
} catch {
  try {
    browser = await chromium.launch({ channel: 'msedge' })
  } catch {
    browser = await chromium.launch({ channel: 'chrome' })
  }
}

fs.mkdirSync(OUT, { recursive: true })

const buildId = (() => {
  try {
    return fs.readFileSync('.next/BUILD_ID', 'utf8').trim()
  } catch {
    return 'unknown'
  }
})()

async function capture(page, { file, region, url, locale, theme, viewport }) {
  const target = path.join(OUT, file)
  if (region === 'full') {
    // `next/image` below the fold is lazy: walk the page once so those images
    // request and decode before the tall screenshot, then return to the top.
    await page.evaluate(async () => {
      const step = Math.round(window.innerHeight * 0.8)
      for (let y = 0; y < document.body.scrollHeight; y += step) {
        window.scrollTo(0, y)
        await new Promise((resolve) => setTimeout(resolve, 120))
      }
      window.scrollTo(0, 0)
    })
    // A visitor scrolling this page would have revealed every fade-in by the
    // bottom; do it outright so a fast scroll cannot leave a section at opacity 0.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('.reveal')) el.dataset.shown = 'true'
    })
    await page.waitForTimeout(800)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(300)
    await page.screenshot({ path: target, fullPage: true })
  } else {
    const locator = page.locator(region).first()
    if (!(await locator.count())) {
      problems.push(`${file}: selector ${region} not found`)
      return
    }
    // Scroll first and let the Reveal transitions finish, otherwise a crop of a
    // below-the-fold section can catch it mid-fade.
    await locator.scrollIntoViewIfNeeded()
    await page.waitForTimeout(650)
    // A footer shot is scrolled past the sticky header and the floating
    // WhatsApp button, which would otherwise sit on top of it. `visibility`
    // keeps their layout box, so nothing reflows.
    const overlays = region === 'footer'
    if (overlays) {
      await page.evaluate(() => {
        window.__baselineHidden = []
        for (const el of document.body.querySelectorAll('*')) {
          if (el.closest('footer')) continue
          const position = getComputedStyle(el).position
          if (position !== 'fixed' && position !== 'sticky') continue
          el.style.setProperty('visibility', 'hidden', 'important')
          window.__baselineHidden.push(el)
        }
      })
    }
    await locator.screenshot({ path: target })
    if (overlays) {
      await page.evaluate(() => {
        for (const el of window.__baselineHidden ?? []) el.style.removeProperty('visibility')
        window.__baselineHidden = []
      })
    }
  }
  const meta = await sharp(target).metadata()
  const bytes = fs.statSync(target).size
  if (bytes < 4096) problems.push(`${file}: only ${bytes} bytes, looks blank`)
  files.push({
    file,
    url,
    locale,
    theme,
    viewport: `${viewport.width}x${viewport.height}`,
    region,
    width: meta.width,
    height: meta.height,
    bytes,
  })
  console.log(`  ${file.padEnd(54)} ${meta.width}x${meta.height}  ${(bytes / 1024).toFixed(0)} KB`)
}

for (const locale of ['en', 'ar']) {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: DESKTOP,
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference',
      colorScheme: theme,
      locale: locale === 'ar' ? 'ar-EG' : 'en-GB',
    })
    // Same key and values the app reads (src/lib/theme.ts).
    await context.addInitScript((value) => {
      try {
        window.localStorage.setItem('alpha-theme', value)
      } catch {
        /* storage blocked: the page falls back to the system theme */
      }
    }, theme)

    for (const viewport of [DESKTOP, MOBILE]) {
      const page = await context.newPage()
      await page.setViewportSize(viewport)

      const homeUrl = `${BASE}/${locale}`
      const response = await page.goto(homeUrl, { waitUntil: 'load', timeout: 30000 })
      if ((response?.status() ?? 0) !== 200) problems.push(`${homeUrl}: HTTP ${response?.status()}`)
      await page.evaluate(() => document.fonts?.ready)
      // Freeze the one infinite animation so repeated runs match, without
      // cancelling it (cancelling would drop its transform - see the header note).
      await page.addStyleTag({ content: '.marquee-track{animation-play-state:paused !important;}' })
      await page.waitForTimeout(700)
      const applied = await page.evaluate(() => ({
        theme: document.documentElement.getAttribute('data-theme'),
        dir: document.documentElement.getAttribute('dir'),
      }))
      if (applied.theme !== theme) problems.push(`${homeUrl}: theme=${applied.theme} expected ${theme}`)
      if (applied.dir !== (locale === 'ar' ? 'rtl' : 'ltr')) problems.push(`${homeUrl}: dir=${applied.dir}`)

      for (const region of HOME_REGIONS) {
        await capture(page, {
          file: `${LABEL}--home-${locale}-${theme}--${region.key}-${viewport.width}.png`,
          region: region.selector,
          url: `/${locale}`,
          locale,
          theme,
          viewport,
        })
      }

      const productUrl = `${BASE}/${locale}/products/${SLUG}`
      const productResponse = await page.goto(productUrl, { waitUntil: 'load', timeout: 30000 })
      if ((productResponse?.status() ?? 0) !== 200) problems.push(`${productUrl}: HTTP ${productResponse?.status()}`)
      await page.evaluate(() => document.fonts?.ready)
      await page.addStyleTag({ content: '.marquee-track{animation-play-state:paused !important;}' })
      await page.waitForTimeout(700)
      await capture(page, {
        file: `${LABEL}--product-${locale}-${theme}--full-${viewport.width}.png`,
        region: 'full',
        url: `/${locale}/products/${SLUG}`,
        locale,
        theme,
        viewport,
      })

      await page.close()
    }

    await context.close()
  }
}

await browser.close()

const manifest = {
  base: BASE,
  label: LABEL,
  at: new Date().toISOString(),
  buildId,
  productSlug: SLUG,
  motions: 'allowed; brand marquee paused for determinism; hero on slide 1',
  files,
  problems,
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2))

console.log(`\n${files.length} images in ${OUT}`)
console.log(`build ${buildId}`)
console.log(problems.length ? `problems (${problems.length}):\n  - ${problems.join('\n  - ')}` : 'problems: none')
console.log(`manifest: ${path.join(OUT, 'manifest.json')}`)
process.exitCode = problems.length ? 1 : 0
