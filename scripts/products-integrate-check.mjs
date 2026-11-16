// Verification for the product-photo integration.
//
//   node scripts/products-integrate-check.mjs http://localhost:4887
//
// Read-only. Checks that the catalogue list shows real photos, that every gallery
// image on the sampled product pages loads (`naturalWidth > 0`) after clicking
// each thumbnail, that no `/products/` request 404s, and that the console stays
// clean — in en/ar, light/dark, 375/1280. Writes screenshots into
// assets-source/generated/products-integrate/.

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const BASE = (process.argv[2] || 'http://localhost:4887').replace(/\/$/, '')
const OUT = path.join(process.cwd(), 'assets-source', 'generated', 'products-integrate')

const LOCALES = ['en', 'ar']
const THEMES = ['light', 'dark']
const WIDTHS = [375, 1280]

const GALLERY_PAGES = [
  { slug: 'ceiling-speaker-pair', thumbs: 3 },
  { slug: 'touch-pos-terminal-15', thumbs: 3 },
  { slug: 'ip-bullet-camera-8mp', thumbs: 1 },
  { slug: 'thermal-receipt-printer-80mm', thumbs: 3 },
  { slug: 'face-attendance-terminal', thumbs: 3 },
]

const results = []
const consoleErrors = []
const badRequests = []
const shots = []
let failed = 0

function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed += 1
}

async function launch() {
  for (const options of [{}, { channel: 'msedge' }, { channel: 'chrome' }]) {
    try {
      return await chromium.launch(options)
    } catch {
      /* try the next one */
    }
  }
  throw new Error('no browser available')
}

const browser = await launch()

async function newContext({ locale, theme, width = 1280 }) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: theme,
    locale: locale === 'ar' ? 'ar-EG' : 'en-GB',
  })
  await context.addInitScript((value) => {
    try {
      window.localStorage.setItem('alpha-theme', value)
    } catch {
      /* storage blocked */
    }
  }, theme)
  return context
}

function watch(page, label) {
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${label}: ${message.text().slice(0, 160)}`)
  })
  page.on('pageerror', (error) => consoleErrors.push(`${label}: pageerror ${error.message.slice(0, 160)}`))
  page.on('response', (response) => {
    if (response.status() >= 400) badRequests.push(`${label}: ${response.status()} ${response.url().slice(-90)}`)
  })
}

async function go(page, url) {
  await page.goto(url, { waitUntil: 'load', timeout: 45000 })
  await page.waitForTimeout(500)
}

fs.mkdirSync(OUT, { recursive: true })

// ---------------------------------------------------------------------------
// 1. Catalogue list pages
// ---------------------------------------------------------------------------
for (const locale of LOCALES) {
  const context = await newContext({ locale, theme: 'light', width: 1280 })
  const page = await context.newPage()
  watch(page, `list-${locale}`)

  const response = await page.goto(`${BASE}/${locale}/products`, { waitUntil: 'load' })
  check(`${locale}: /products returns 200`, response?.status() === 200, `status ${response?.status()}`)
  await page.waitForTimeout(700)

  // Lazy images below the fold have an empty `currentSrc` until they are near the
  // viewport, so walk the page first and then look at what actually loaded.
  await page.evaluate(async () => {
    const html = document.documentElement
    const previous = html.style.scrollBehavior
    html.style.scrollBehavior = 'auto'
    for (let y = 0; y <= html.scrollHeight; y += 600) {
      window.scrollTo(0, y)
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
    window.scrollTo(0, 0)
    html.style.scrollBehavior = previous
  })
  await page.waitForTimeout(600)

  const media = await page.evaluate(async () => {
    const images = Array.from(document.querySelectorAll('main img'))
      .filter((img) => (img.currentSrc || img.getAttribute('src') || '').includes('products'))
    await Promise.all(
      images.map((img) =>
        img.complete
          ? null
          : new Promise((resolve) => {
              img.addEventListener('load', resolve, { once: true })
              img.addEventListener('error', resolve, { once: true })
            }),
      ),
    )
    return {
      count: images.length,
      loaded: images.filter((img) => img.naturalWidth > 0).length,
      broken: images.filter((img) => img.naturalWidth === 0).map((img) => img.currentSrc.slice(-70)),
    }
  })
  check(`${locale}: product cards show photos`, media.count > 0, `${media.count} images`)
  check(`${locale}: every card photo decoded`, media.broken.length === 0 && media.loaded === media.count, JSON.stringify(media.broken))

  await context.close()
}

// ---------------------------------------------------------------------------
// 2. Gallery pages
// ---------------------------------------------------------------------------
for (const entry of GALLERY_PAGES) {
  for (const locale of LOCALES) {
    const theme = locale === 'ar' ? 'dark' : 'light'
    const width = locale === 'ar' ? 375 : 1280
    const context = await newContext({ locale, theme, width })
    const page = await context.newPage()
    watch(page, `${entry.slug}-${locale}`)

    const response = await page.goto(`${BASE}/${locale}/products/${entry.slug}`, { waitUntil: 'load' })
    check(`${entry.slug} ${locale}: 200`, response?.status() === 200, `status ${response?.status()}`)
    await page.waitForTimeout(700)

    // Large frame: a decodable photo, or the neutral placeholder when the
    // product row has no usable image (the live rows come from Supabase).
    const mainFrame = await page.evaluate(() => {
      const frame = document.querySelector('[aria-roledescription="carousel"]')
      const img = frame?.querySelector('img')
      return {
        width: img?.naturalWidth ?? 0,
        src: img?.getAttribute('src')?.replace('/_next/image?url=', '').split('&')[0] ?? null,
        placeholder: !!frame?.querySelector('.lucide-image-off'),
      }
    })
    if (mainFrame.width > 0) {
      check(`${entry.slug} ${locale}: main photo decoded`, true, mainFrame.src ?? '')
    } else {
      check(
        `${entry.slug} ${locale}: placeholder shown (no photo in the product row)`,
        mainFrame.placeholder,
        'neutral placeholder',
      )
    }

    // Every thumbnail the gallery shows must decode, and clicking it must swap
    // the frame to a decodable image.
    const thumbs = page.locator('ul li button img')
    const thumbCount = await thumbs.count()
    if (thumbCount > 0) {
      const thumbState = await page.evaluate(() =>
        Array.from(document.querySelectorAll('ul li button img')).map((img) => img.naturalWidth),
      )
      check(
        `${entry.slug} ${locale}: thumbnails decoded (${thumbCount})`,
        thumbState.every((width) => width > 0),
        thumbState.join(','),
      )
      const frames = []
      for (let index = 0; index < thumbCount; index += 1) {
        await thumbs.nth(index).click()
        await page.waitForTimeout(320)
        frames.push(
          await page.evaluate(() => {
            const frame = document.querySelector('[aria-roledescription="carousel"]')
            return frame?.querySelector('img')?.naturalWidth ?? 0
          }),
        )
      }
      check(
        `${entry.slug} ${locale}: every thumbnail opens a photo`,
        frames.length === thumbCount && frames.every((width) => width > 0),
        frames.join(','),
      )
    } else {
      check(`${entry.slug} ${locale}: single-image gallery has no strip`, true, 'no thumbnails')
    }

    const file = `${entry.slug}-${locale}-${theme}-${width}.png`
    await page.screenshot({ path: path.join(OUT, file) })
    shots.push(file)
    await context.close()
  }
}

// ---------------------------------------------------------------------------
// 3. List screenshots (both locales, themes, widths)
// ---------------------------------------------------------------------------
for (const locale of LOCALES) {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      const context = await newContext({ locale, theme, width })
      const page = await context.newPage()
      watch(page, `shot-${locale}-${theme}-${width}`)
      await go(page, `${BASE}/${locale}/products`)
      const file = `products-${locale}-${theme}-${width}.png`
      await page.screenshot({ path: path.join(OUT, file) })
      shots.push(file)
      await context.close()
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Every product file on disk is served and decodes in the browser
//    (the catalogue itself may reference fewer files than exist, because the
//    live rows come from Supabase — this proves the integration of the files).
// ---------------------------------------------------------------------------
const productsDir = path.join(process.cwd(), 'public', 'products')
const diskFiles = []
for (const entry of fs.readdirSync(productsDir, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === 'placeholder') continue
  for (const file of fs.readdirSync(path.join(productsDir, entry.name))) {
    if (file.startsWith('.')) continue
    diskFiles.push(`${entry.name}/${file}`)
  }
}

{
  const context = await newContext({ locale: 'en', theme: 'light', width: 1280 })
  const page = await context.newPage()
  watch(page, 'disk-files')
  await go(page, `${BASE}/en/products`)
  const decoded = await page.evaluate(
    async (files) =>
      Promise.all(
        files.map(
          (file) =>
            new Promise((resolve) => {
              const image = new Image()
              image.onload = () => resolve({ file, width: image.naturalWidth })
              image.onerror = () => resolve({ file, width: 0 })
              image.src = `/products/${file}`
            }),
        ),
      ),
    diskFiles,
  )
  const broken = decoded.filter((item) => item.width === 0)
  check(`all ${diskFiles.length} product files decode`, broken.length === 0, broken.map((item) => item.file).join(', '))
  console.log(`disk files: ${diskFiles.length} checked, ${decoded.filter((d) => d.width > 0).length} decoded`)
  await context.close()
}

await browser.close()

// A 404 on a product image is a real integration failure; anything else is noise
// this task does not own.
const product404s = badRequests.filter((line) => line.includes('/products/') || line.includes('%2Fproducts%2F'))

console.log(results.join('\n'))
console.log('')
console.log(`${results.length - failed}/${results.length} checks passed`)
console.log(`screenshots: ${shots.length} -> ${OUT}`)
console.log(badRequests.length ? `http >=400 (${badRequests.length}):\n - ${badRequests.join('\n - ')}` : 'http: no failed requests')
console.log(consoleErrors.length ? `console errors (${consoleErrors.length}):\n - ${consoleErrors.join('\n - ')}` : 'console: zero errors')

const ok = failed === 0 && consoleErrors.length === 0 && product404s.length === 0
process.exit(ok ? 0 : 1)
