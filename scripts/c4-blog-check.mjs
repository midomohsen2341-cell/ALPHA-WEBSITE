// C4 checks for the blog.
//
//   node scripts/c4-blog-check.mjs http://localhost:4887
//
// Read-only. Verifies the index (both locales, RTL), pagination past the end,
// a 404 for an unknown slug, Open Graph metadata, a real post page (rendered
// body + BlogPosting JSON-LD), captures the blog screenshots and rebuilds the
// contact sheet from everything under assets-source/generated.

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const BASE = (process.argv[2] || 'http://localhost:4887').replace(/\/$/, '')
const OUT = path.join(process.cwd(), 'assets-source', 'generated')
const SHEET = path.join(OUT, 'phase-c-contact-sheet.html')
const WIDTHS = [375, 768, 1280]

const results = []
const consoleErrors = []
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
const shots = []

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
    if (message.type() !== 'error') return
    // The deliberate 404 check navigates to a missing slug; the browser logs the
    // 404 response itself, which is the expected result of that check.
    if (page.url().includes('fake-slug-xyz')) return
    consoleErrors.push(`${label}: ${message.text().slice(0, 160)}`)
  })
  page.on('pageerror', (error) => consoleErrors.push(`${label}: pageerror ${error.message.slice(0, 160)}`))
}

fs.mkdirSync(OUT, { recursive: true })

// --- Functional checks on one plain page -------------------------------
const context = await newContext('en', 'light')
const page = await context.newPage()
watch(page, 'checks')

const enIndex = await page.goto(`${BASE}/en/blog`, { waitUntil: 'networkidle' })
check('GET /en/blog', enIndex?.status() === 200, String(enIndex?.status()))

const ogTitle = await page.locator('meta[property="og:title"]').count()
const ogDescription = await page.locator('meta[property="og:description"]').count()
check('Open Graph tags on /en/blog', ogTitle >= 1 && ogDescription >= 1, `og:title=${ogTitle}, og:description=${ogDescription}`)

const cardCount = await page.locator('article').count()
check('index renders post cards', cardCount > 0, `${cardCount} card(s)`)

const firstPostHref = await page.locator('article a[href*="/blog/"]').first().getAttribute('href').catch(() => null)

const arIndex = await page.goto(`${BASE}/ar/blog`, { waitUntil: 'networkidle' })
check('GET /ar/blog', arIndex?.status() === 200, String(arIndex?.status()))
check('arabic index is RTL', (await page.getAttribute('html', 'dir')) === 'rtl')

const arCards = await page.locator('article').count()
check('arabic index renders post cards', arCards > 0, `${arCards} card(s)`)

const deepPage = await page.goto(`${BASE}/en/blog?page=999`, { waitUntil: 'networkidle' })
const deepBody = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
check('GET /en/blog?page=999 answers 200', deepPage?.status() === 200, String(deepPage?.status()))
check(
  'page past the end shows the empty state, not a 404/500',
  /No articles are published yet/.test(deepBody) && deepPage?.status() === 200,
)

const missing = await page.goto(`${BASE}/en/blog/fake-slug-xyz`, { waitUntil: 'networkidle' })
check('unknown slug returns 404', missing?.status() === 404, String(missing?.status()))

// Home page section is wired to the same data.
await page.goto(`${BASE}/en`, { waitUntil: 'networkidle' })
const homeCards = await page.locator('section[aria-label="Latest articles"] article').count()
check('home page renders the latest-posts section', homeCards > 0, `${homeCards} card(s)`)
check('home section shows at most three posts', homeCards <= 3, `${homeCards} card(s)`)
await page.goto(`${BASE}/ar`, { waitUntil: 'networkidle' })
const arHomeCards = await page.locator('section[aria-label="أحدث المقالات"] article').count()
check('arabic home page renders the latest-posts section', arHomeCards > 0, `${arHomeCards} card(s)`)

// --- A real post -------------------------------------------------------
if (firstPostHref) {
  const post = await page.goto(`${BASE}${firstPostHref}`, { waitUntil: 'networkidle' })
  check('a real post answers 200', post?.status() === 200, String(post?.status()))

  const ld = await page.locator('script[type="application/ld+json"]').allInnerTexts()
  const blogPosting = ld.find((entry) => entry.includes('"BlogPosting"'))
  check('post has BlogPosting JSON-LD', Boolean(blogPosting))
  if (blogPosting) {
    const parsed = JSON.parse(blogPosting)
    check('JSON-LD carries headline and datePublished', Boolean(parsed.headline && parsed.datePublished))
    check('JSON-LD author is a name-only Person', parsed.author?.name && !parsed.author?.image)
  }

  const paragraphs = await page.locator('article p').count()
  check('post body renders paragraphs', paragraphs >= 2, `${paragraphs} paragraphs`)

  const shareButtons = await page.getByRole('button', { name: /Copy link/i }).count()
  check('post shows the copy-link control', shareButtons === 1)
} else {
  check('a real post answers 200', false, 'no post link on /en/blog')
}

await context.close()

// --- Screenshots -------------------------------------------------------
for (const locale of ['en', 'ar']) {
  for (const theme of ['light', 'dark']) {
    const shotContext = await newContext(locale, theme)
    for (const width of WIDTHS) {
      const shotPage = await shotContext.newPage()
      await shotPage.setViewportSize({ width, height: 900 })
      watch(shotPage, `blog-${locale}-${theme}-${width}`)
      const response = await shotPage.goto(`${BASE}/${locale}/blog`, { waitUntil: 'networkidle' })
      const file = `blog-${locale}-${theme}-${width}.png`
      if (response?.status() !== 200) consoleErrors.push(`${file}: HTTP ${response?.status()}`)
      await shotPage.screenshot({ path: path.join(OUT, file) })
      shots.push({ file, note: `blog · ${locale} · ${theme} · ${width}px` })
      await shotPage.close()
    }

    const postPage = await shotContext.newPage()
    watch(postPage, `post-${locale}-${theme}`)
    await postPage.goto(`${BASE}/${locale}/blog`, { waitUntil: 'networkidle' })
    const href = await postPage.locator('article a[href*="/blog/"]').first().getAttribute('href')
    if (href) {
      await postPage.setViewportSize({ width: locale === 'ar' ? 375 : 1280, height: 900 })
      await postPage.goto(`${BASE}${href}`, { waitUntil: 'networkidle' })
      const file = `blog-post-${locale}-${theme}-${locale === 'ar' ? 375 : 1280}.png`
      await postPage.screenshot({ path: path.join(OUT, file) })
      shots.push({ file, note: `post · ${locale} · ${theme}` })
    }
    await postPage.close()
    await shotContext.close()
  }
}

check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))

await browser.close()

// --- Contact sheet over every generated capture ------------------------
const captured = [
  ...fs
    .readdirSync(path.join(OUT, 'phase-c'))
    .filter((file) => file.endsWith('.png'))
    .map((file) => ({ src: `phase-c/${file}`, note: file.replace(/\.png$/, '') })),
  ...fs
    .readdirSync(OUT)
    .filter((file) => file.startsWith('blog-') && file.endsWith('.png'))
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
  <p class="meta">${captured.length} captures · blog (C4) refreshed · base: ${BASE}</p>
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
