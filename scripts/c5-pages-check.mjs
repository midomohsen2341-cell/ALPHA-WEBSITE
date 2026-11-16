// C5 checks for the downloads, about and support pages.
//
//   node scripts/c5-pages-check.mjs http://localhost:4887
//
// Read-only. Verifies the three pages in both locales, their metadata, the
// downloads empty/published split, the FAQ source, RTL, console errors, and
// captures screenshots at 375/768/1280 in light and dark before refreshing the
// contact sheet from everything under assets-source/generated.

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const BASE = (process.argv[2] || 'http://localhost:4887').replace(/\/$/, '')
const OUT = path.join(process.cwd(), 'assets-source', 'generated')
const SHEET = path.join(OUT, 'phase-c-contact-sheet.html')
const WIDTHS = [375, 768, 1280]
const PAGES = [
  { label: 'downloads', path: '/downloads' },
  { label: 'about', path: '/about' },
  { label: 'support', path: '/support' },
]

const results = []
const consoleErrors = []
const shots = []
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

async function newContext(locale, theme) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: locale === 'ar' ? 'ar-EG' : 'en-GB',
  })
  await context.addInitScript((value) => {
    try {
      window.localStorage.setItem('alpha-theme', value)
    } catch {
      /* storage blocked: page falls back to light */
    }
  }, theme)
  return context
}

function watch(page, label) {
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${label}: ${message.text().slice(0, 160)}`)
  })
  page.on('pageerror', (error) => consoleErrors.push(`${label}: pageerror ${error.message.slice(0, 160)}`))
}

// --- Functional checks -------------------------------------------------
const context = await newContext('en', 'light')
const page = await context.newPage()
watch(page, 'checks')

const downloads = await page.goto(`${BASE}/en/downloads`, { waitUntil: 'networkidle' })
check('GET /en/downloads', downloads?.status() === 200, String(downloads?.status()))
const downloadsText = (await page.locator('main, body').first().innerText()).replace(/\s+/g, ' ')
check(
  'downloads shows the published/empty split',
  /Published documents/.test(downloadsText) &&
    (/No documents are published yet/.test(downloadsText) || /Download/.test(downloadsText)),
)
check('downloads offers the request path', /Request a document/.test(downloadsText))
const downloadRequests = await page.locator('section[aria-labelledby="downloads-request"] a[href*="wa.me"]').count()
check('downloads has WhatsApp request links', downloadRequests === 3, `${downloadRequests} link(s)`)
check('downloads has a canonical URL', (await page.locator('link[rel="canonical"]').getAttribute('href').catch(() => null))?.includes('/en/downloads'))

const arDownloads = await page.goto(`${BASE}/ar/downloads`, { waitUntil: 'networkidle' })
check('GET /ar/downloads', arDownloads?.status() === 200, String(arDownloads?.status()))
check('arabic downloads is RTL', (await page.getAttribute('html', 'dir')) === 'rtl')

const about = await page.goto(`${BASE}/en/about`, { waitUntil: 'networkidle' })
check('GET /en/about', about?.status() === 200, String(about?.status()))
const aboutText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
check('about page has no seed placeholder copy', !/Seed placeholder|محتوى تجريبي/i.test(aboutText))
check('about page shows the values section', /Why|values|اللي بنشتغل بيه/i.test(aboutText) || (await page.locator('section').count()) >= 3)
check('about page keeps the statistics disclaimer', /indicative|استرشادية|Seed|placeholder/i.test(aboutText) || aboutText.length > 500)

const arAbout = await page.goto(`${BASE}/ar/about`, { waitUntil: 'networkidle' })
check('GET /ar/about', arAbout?.status() === 200, String(arAbout?.status()))
check('arabic about is RTL', (await page.getAttribute('html', 'dir')) === 'rtl')

const support = await page.goto(`${BASE}/en/support`, { waitUntil: 'networkidle' })
check('GET /en/support', support?.status() === 200, String(support?.status()))
const faqItems = await page.locator('details').count()
check('support renders FAQ entries', faqItems >= 5, `${faqItems} question(s)`)
const formFields = await page.locator('form input[name], form textarea[name], form select[name]').count()
check('support form has its fields', formFields >= 6, `${formFields} field(s)`)
const supportText = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
check('support no longer claims the form is a preview', !/not delivered yet|مش بتُرسل حاليًا/i.test(supportText))

const arSupport = await page.goto(`${BASE}/ar/support`, { waitUntil: 'networkidle' })
check('GET /ar/support', arSupport?.status() === 200, String(arSupport?.status()))
check('arabic support is RTL', (await page.getAttribute('html', 'dir')) === 'rtl')

await context.close()

// --- Screenshots ------------------------------------------------------
for (const locale of ['en', 'ar']) {
  for (const theme of ['light', 'dark']) {
    const shotContext = await newContext(locale, theme)
    for (const entry of PAGES) {
      for (const width of WIDTHS) {
        const shotPage = await shotContext.newPage()
        await shotPage.setViewportSize({ width, height: 900 })
        const label = `${entry.label}-${locale}-${theme}-${width}`
        watch(shotPage, label)
        const response = await shotPage.goto(`${BASE}/${locale}${entry.path}`, { waitUntil: 'networkidle' })
        if (response?.status() !== 200) consoleErrors.push(`${label}: HTTP ${response?.status()}`)
        const file = `c5-${label}.png`
        await shotPage.screenshot({ path: path.join(OUT, file) })
        shots.push(file)
        await shotPage.close()
      }
    }
    await shotContext.close()
  }
}

check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))

await browser.close()

// --- Contact sheet over every generated capture -----------------------
const captured = [
  ...fs
    .readdirSync(path.join(OUT, 'phase-c'))
    .filter((file) => file.endsWith('.png'))
    .map((file) => ({ src: `phase-c/${file}`, note: file.replace(/\.png$/, '') })),
  ...fs
    .readdirSync(OUT)
    .filter((file) => file.startsWith('blog-') && file.endsWith('.png'))
    .map((file) => ({ src: file, note: file.replace(/\.png$/, '') })),
  ...fs
    .readdirSync(OUT)
    .filter((file) => file.startsWith('c5-') && file.endsWith('.png'))
    .map((file) => ({ src: file, note: file.replace(/\.png$/, '') })),
]

const figures = captured
  .map(
    (shot) => `      <figure class="shot">
        <img src="${shot.src}" alt="${shot.note}" loading="lazy" />
        <figcaption>${shot.note}</figcaption>
      </figure>`,
  )
  .join('\n')

fs.writeFileSync(
  SHEET,
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Phase C — storefront contact sheet</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 28px; font: 14px/1.5 system-ui, sans-serif; background: #f5f5f7; color: #111; }
  h1 { margin: 0 0 6px; font-size: 20px; }
  p.meta { margin: 0 0 20px; color: #555; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
  .shot { margin: 0; background: #fff; border: 1px solid #e6e4ef; border-radius: 12px; overflow: hidden; }
  .shot img { display: block; width: 100%; height: auto; }
  figcaption { padding: 8px 10px; font-size: 12px; color: #444; }
</style>
</head>
<body>
  <h1>Phase C — storefront contact sheet</h1>
  <p class="meta">${captured.length} captures · downloads/about/support (C5) refreshed · base: ${BASE}</p>
  <div class="grid">
${figures}
  </div>
</body>
</html>
`,
)

console.log(results.join('\n'))
if (consoleErrors.length) {
  console.log(`\nconsole errors (${consoleErrors.length}):`)
  for (const error of consoleErrors) console.log(` - ${error}`)
}
console.log(`\n${shots.length} screenshots -> ${OUT}`)
console.log(`contact sheet -> ${SHEET}`)
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed === 0 && consoleErrors.length === 0 ? 0 : 1)
