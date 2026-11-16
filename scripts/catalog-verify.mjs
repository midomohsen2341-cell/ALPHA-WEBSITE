/**
 * Catalogue verification: hidden products + per-category membership and order.
 *
 *   node scripts/catalog-verify.mjs --base http://localhost:4887 --label before
 *
 * Writes assets-source/generated/catalog-check/<label>.json and prints a table.
 * Read-only: it only requests public pages.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}

const BASE = arg('base', 'http://localhost:4887')
const LABEL = arg('label', 'run')
const OUT = 'assets-source/generated/catalog-check'

const HIDDEN = ['wifi-dome-camera-4mp', 'rfid-door-access-kit', 'two-way-radio-8ch', 'electric-lock-magnetic']
const CATEGORIES = [
  'surveillance',
  'networks',
  'intercoms',
  'pos',
  'attendance',
  'access-control',
  'sound',
  'communication',
  'ups',
  'accessories',
]

let browser
try {
  browser = await chromium.launch()
} catch {
  browser = await chromium.launch({ channel: 'msedge' }).catch(() => browser && browser.close())
}

const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
const consoleErrors = []
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => consoleErrors.push(String(error.message ?? error)))

/** Product slugs in on-screen order, read from the card links. */
async function listingOrder(url) {
  await page.goto(url, { waitUntil: 'networkidle' })
  const data = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('main a[href*="/products/"]'))
      .map((a) => a.getAttribute('href') || '')
      .map((href) => {
        const match = href.match(/\/products\/([a-z0-9-]+)/)
        return match ? match[1] : null
      })
      .filter(Boolean)
    // The toolbar says "1–21 of 21" (en) / Arabic wording in ar, so the card
    // list itself is the reliable count when the whole result fits one page.
    const slugs = [...new Set(links)]
    return { slugs, total: slugs.length, hiddenHits: [] }
  })
  return data
}

const report = { label: LABEL, base: BASE, at: new Date().toISOString(), locales: {} }

for (const locale of ['en', 'ar']) {
  // Each locale is measured on its own pages; the deliberate 404 probes of the
  // previous locale must not leak into this one's console tally.
  consoleErrors.length = 0
  const result = { all: null, categories: {}, hidden: {}, direct: {}, sitemap: null, surfaces: {} }
  result.all = await listingOrder(`${BASE}/${locale}/products?pageSize=48`)

  for (const category of CATEGORIES) {
    const listing = await listingOrder(`${BASE}/${locale}/products?category=${category}&pageSize=48`)
    const html = await page.content()
    result.categories[category] = {
      total: listing.total,
      slugs: listing.slugs,
      hiddenHits: HIDDEN.filter((slug) => html.includes(slug)),
    }
  }

  // Surfaces that must never mention a hidden product.
  const surfaces = {
    home: `/${locale}`,
    offers: `/${locale}/offers`,
    wishlist: `/${locale}/wishlist`,
    search: `/${locale}/products?q=camera`,
  }
  for (const [name, url] of Object.entries(surfaces)) {
    await page.goto(`${BASE}${url}`, { waitUntil: 'networkidle' })
    const html = await page.content()
    result.surfaces[name] = HIDDEN.filter((slug) => html.includes(slug))
  }

  // Filter spot-checks: subcategory and brand filters must return exactly the
  // products that belong to them.
  result.filters = {}
  for (const [name, query] of Object.entries({
    'sub:switches': 'category=networks&subcategory=switches',
    'sub:face': 'category=attendance&subcategory=face',
    'sub:touch-terminals': 'category=pos&subcategory=touch-terminals',
    'brand:hikvision': 'brand=hikvision',
    'brand:apc': 'brand=apc',
  })) {
    const listing = await listingOrder(`${BASE}/${locale}/products?${query}&pageSize=48`)
    result.filters[name] = listing.slugs
  }
  // Console errors captured before the deliberate 404 navigations below.
  result.consoleErrors = [...consoleErrors]

  // Direct URLs must 404.
  for (const slug of HIDDEN) {
    const response = await page.goto(`${BASE}/${locale}/products/${slug}`, { waitUntil: 'domcontentloaded' })
    result.direct[slug] = response ? response.status() : 0
  }

  const sitemap = await context.request.get(`${BASE}/sitemap.xml`)
  const sitemapText = await sitemap.text()
  result.sitemap = HIDDEN.filter((slug) => sitemapText.includes(slug))

  report.locales[locale] = result
}

await browser.close()

fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, `${LABEL}.json`), JSON.stringify({ ...report, consoleErrors }, null, 2))

console.log(`\n== ${LABEL} (${BASE}) ==`)
for (const [locale, data] of Object.entries(report.locales)) {
  console.log(`\n[${locale}] all products: total=${data.all.total} cards=${data.all.slugs.length}`)
  console.log('category            total  order')
  for (const [category, info] of Object.entries(data.categories)) {
    console.log(
      `${category.padEnd(18)} ${String(info.total).padStart(5)}  ${info.slugs.join(', ')}${info.hiddenHits.length ? '  <<< HIDDEN FOUND: ' + info.hiddenHits.join(',') : ''}`,
    )
  }
  console.log('filters:', JSON.stringify(data.filters))
  console.log('surfaces mentioning hidden:', JSON.stringify(data.surfaces))
  console.log('direct status:', JSON.stringify(data.direct))
  console.log('sitemap hidden:', JSON.stringify(data.sitemap))
}
console.log('\nconsole errors:', consoleErrors.length ? consoleErrors.slice(0, 3) : 'none')
console.log(`report: ${OUT}/${LABEL}.json`)
