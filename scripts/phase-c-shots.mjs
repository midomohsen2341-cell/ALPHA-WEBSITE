// Phase C visual verification for the storefront.
//
//   node scripts/phase-c-shots.mjs http://localhost:4887 [group]
//
// Captures every route in ROUTES at 375 / 768 / 1280 px, in /en and /ar, light
// and dark, records console errors and hydration warnings, and writes a contact
// sheet at assets-source/generated/phase-c-contact-sheet.html.
//
// The theme is set before first paint through the same storage key the site uses
// (`alpha-theme`), so the blocking theme script applies it without a flash.

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const BASE = (process.argv[2] || 'http://localhost:4887').replace(/\/$/, '')
const GROUP = process.argv[3] || 'c1'
const OUT_DIR = path.join(process.cwd(), 'assets-source', 'generated', 'phase-c')
const SHEET = path.join(process.cwd(), 'assets-source', 'generated', 'phase-c-contact-sheet.html')
const WIDTHS = [375, 768, 1280]

/** Pages captured for this run: label -> locale-agnostic path. */
const ROUTES = {
  c1: [
    { label: 'product-ip-bullet', path: '/products/ip-bullet-camera-8mp' },
    { label: 'product-nvr', path: '/products/nvr-8-channel-2tb' },
    { label: 'product-placeholder', path: '/products/thermal-receipt-printer-80mm' },
  ],
  c2: [
    { label: 'wishlist-empty', path: '/wishlist' },
    { label: 'products-with-hearts', path: '/products' },
    { label: 'product-heart', path: '/products/nvr-8-channel-2tb' },
  ],
  'c2-saved': [
    { label: 'wishlist-saved', path: '/wishlist' },
    { label: 'products-hearts-saved', path: '/products' },
  ],
  c3: [{ label: 'offers', path: '/offers' }],
  // Every public page type, for the C9 final sweep and contact sheet.
  all: [
    { label: 'home', path: '/' },
    { label: 'products', path: '/products' },
    { label: 'product', path: '/products/ups-1500va' },
    { label: 'categories', path: '/categories' },
    { label: 'blog', path: '/blog' },
    { label: 'post', path: '/blog/poe-or-wifi-cameras' },
    { label: 'offers', path: '/offers' },
    { label: 'downloads', path: '/downloads' },
    { label: 'about', path: '/about' },
    { label: 'support', path: '/support' },
    { label: 'contact', path: '/contact' },
    { label: 'wishlist', path: '/wishlist' },
    { label: 'cart', path: '/cart' },
    { label: 'checkout', path: '/checkout' },
    { label: 'legal-privacy', path: '/privacy-policy' },
  ],
}

/** Saved products injected before first paint, for the populated wishlist shots. */
const SEED = {
  'c2-saved': [
    {
      slug: 'nvr-8-channel-2tb',
      name: { en: '8-Channel NVR with 2TB', ar: 'مسجل NVR ثماني القنوات بسعة 2 تيرا' },
      price: 6750,
      image: '/public/products/nvr-8-channel-2tb/1.jpg',
      stock: 4,
    },
    {
      slug: 'ip-bullet-camera-8mp',
      name: { en: 'IP Bullet Camera 8MP', ar: 'كاميرا IP خارجية 8 ميجابكسل' },
      price: 3200,
      image: '/public/products/ip-bullet-camera-8mp/1.webp',
      stock: 0,
    },
  ],
}

const routes = ROUTES[GROUP] || ROUTES.c1
const problems = []
const shots = []

async function launch() {
  const attempts = [{}, { channel: 'msedge' }, { channel: 'chrome' }]
  let lastError
  for (const options of attempts) {
    try {
      return await chromium.launch(options)
    } catch (error) {
      lastError = error
      console.log(`launch failed (${options.channel ?? 'bundled'}): ${error.message.split('\n')[0]}`)
    }
  }
  throw lastError
}

const browser = await launch()
fs.mkdirSync(OUT_DIR, { recursive: true })

for (const locale of ['en', 'ar']) {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      locale: locale === 'ar' ? 'ar-EG' : 'en-GB',
    })
    await context.addInitScript(
      ({ value, seed }) => {
        try {
          window.localStorage.setItem('alpha-theme', value)
          if (seed) window.localStorage.setItem('alpha-eg.wishlist.v1', JSON.stringify(seed))
        } catch {
          /* storage blocked: the page falls back to light */
        }
      },
      { value: theme, seed: SEED[GROUP] ?? null },
    )

    for (const route of routes) {
      for (const width of WIDTHS) {
        const page = await context.newPage()
        await page.setViewportSize({ width, height: 900 })
        const label = `${route.label}-${locale}-${theme}-${width}`

        page.on('console', (message) => {
          if (message.type() !== 'error') return
          const text = message.text()
          predictable.push({ label, text })
        })
        page.on('pageerror', (error) => predictable.push({ label, text: `pageerror: ${error.message}` }))

        const predictable = []
        // `networkidle` waits for total silence; a page with one long-lived
        // request (or a slow font) never reports it and the sweep dies after 30s.
        // `load` plus a short settle is enough for a screenshot, and a failing
        // page is recorded and skipped instead of aborting the whole run.
        let response = null
        try {
          response = await page.goto(`${BASE}/${locale}${route.path}`, { waitUntil: 'load', timeout: 20000 })
          await page.waitForTimeout(700)
        } catch (error) {
          problems.push(`${label}: navigation — ${String(error.message ?? error).split('\n')[0]}`)
          await page.close()
          continue
        }
        const status = response?.status() ?? 0
        if (status !== 200) problems.push(`${label}: HTTP ${status}`)

        const applied = await page.evaluate(() => ({
          theme: document.documentElement.getAttribute('data-theme'),
          dir: document.documentElement.getAttribute('dir'),
        }))
        if (applied.theme !== theme) problems.push(`${label}: theme=${applied.theme} expected ${theme}`)
        if (applied.dir !== (locale === 'ar' ? 'rtl' : 'ltr')) problems.push(`${label}: dir=${applied.dir}`)

        for (const entry of predictable) {
          if (/hydrat|did not match/i.test(entry.text)) problems.push(`${label}: hydration — ${entry.text.slice(0, 160)}`)
          else problems.push(`${label}: console — ${entry.text.slice(0, 160)}`)
        }

        const file = `${label}.png`
        await page.screenshot({ path: path.join(OUT_DIR, file) })
        shots.push({ label, file, locale, theme, width, path: route.path })
        await page.close()
      }
    }
    await context.close()
  }
}

await browser.close()

const rows = shots
  .map(
    (shot) => `      <figure class="shot">
        <img src="phase-c/${shot.file}" alt="${shot.label}" loading="lazy" />
        <figcaption>${shot.label} · ${shot.width}px · <span class="badge">${shot.theme}</span></figcaption>
      </figure>`,
  )
  .join('\n')

const sheet = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Phase C — storefront contact sheet</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 28px; font: 14px/1.5 system-ui, sans-serif; background: #f5f5f7; color: #111; }
  h1 { margin: 0 0 6px; font-size: 20px; }
  p.meta { margin: 0 0 20px; color: #555; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
  .shot { margin: 0; background: #fff; border: 1px solid #e6e4ef; border-radius: 12px; overflow: hidden; }
  .shot img { display: block; width: 100%; height: auto; }
  figcaption { padding: 8px 10px; font-size: 12px; color: #444; }
  .badge { background: #ede9fe; color: #4c1d95; padding: 1px 6px; border-radius: 999px; }
  .problems { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; padding: 12px 16px; border-radius: 12px; margin-bottom: 20px; }
  .problems ul { margin: 6px 0 0; padding-left: 18px; }
</style>
</head>
<body>
  <h1>Phase C — storefront contact sheet</h1>
  <p class="meta">${shots.length} captures · group: ${GROUP} · base: ${BASE}</p>
  ${problems.length ? `<div class="problems"><strong>${problems.length} problem(s)</strong><ul>${problems.map((p) => `<li>${p}</li>`).join('')}</ul></div>` : '<p class="meta">No console errors, hydration mismatches or non-200 responses.</p>'}
  <div class="grid">
${rows}
  </div>
</body>
</html>
`

fs.writeFileSync(SHEET, sheet)

console.log(`captured ${shots.length} screenshots -> ${OUT_DIR}`)
console.log(`contact sheet: ${SHEET}`)
if (problems.length) {
  console.log(`PROBLEMS (${problems.length}):`)
  for (const problem of problems) console.log(` - ${problem}`)
  process.exit(1)
}
console.log('No console errors, hydration mismatches or non-200 responses.')
