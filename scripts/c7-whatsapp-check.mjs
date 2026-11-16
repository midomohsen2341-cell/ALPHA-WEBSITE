// C7 verification: axe leftovers + the floating WhatsApp button.
//
//   node scripts/c7-whatsapp-check.mjs http://localhost:4887
//
// Read-only. Part 1 runs axe-core (serious/critical) on the storefront pages in
// en/ar, light/dark, at 375 and 1280. Part 2 audits the FAB: presence, href and
// encoded localized message, logical end-side placement in both directions,
// stacking above the cart drawer, reduced-motion behaviour, focus ring, safe-area
// class, absence on the invoice route, console errors. Writes screenshots
// c7-{en,ar}-{light,dark}-{375,1280}.png and refreshes
// assets-source/generated/phase-c-contact-sheet.html.

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const BASE = (process.argv[2] || 'http://localhost:4887').replace(/\/$/, '')
const GENERATED = path.join(process.cwd(), 'assets-source', 'generated')
const OUT = path.join(GENERATED, 'c7')
const SHEET = path.join(GENERATED, 'phase-c-contact-sheet.html')

const AXE_PAGES = [
  { label: 'home', path: '/' },
  { label: 'products', path: '/products' },
  { label: 'product', path: '/products/nvr-8-channel-2tb' },
  { label: 'offers', path: '/offers' },
  { label: 'blog', path: '/blog' },
  { label: 'about', path: '/about' },
  { label: 'support', path: '/support' },
  { label: 'legal', path: '/privacy-policy' },
  { label: 'wishlist', path: '/wishlist' },
]
const THEMES = ['light', 'dark']
const WIDTHS = [375, 1280]
const LOCALES = ['en', 'ar']

const results = []
const consoleErrors = []
const axeFindings = []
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

async function newContext({ locale, theme, width = 1280, reducedMotion = 'no-preference' }) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion,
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
    if (message.type() === 'error') consoleErrors.push(`${label}: ${message.text().slice(0, 180)}`)
  })
  page.on('pageerror', (error) => consoleErrors.push(`${label}: pageerror ${error.message.slice(0, 180)}`))
}

// ---------------------------------------------------------------------------
// PART 1 — axe
// ---------------------------------------------------------------------------
for (const locale of LOCALES) {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      const context = await newContext({ locale, theme, width })
      const page = await context.newPage()
      watch(page, `axe-${locale}-${theme}-${width}`)

      for (const entry of AXE_PAGES) {
        await page.goto(`${BASE}/${locale}${entry.path}`, { waitUntil: 'networkidle' })
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        for (const violation of axe.violations) {
          if (violation.impact !== 'serious' && violation.impact !== 'critical') continue
          const key = `${entry.label}|${violation.id}|${violation.impact}`
          const existing = axeFindings.find((item) => item.key === key)
          const node = violation.nodes[0]
          if (existing) {
            existing.count += 1
            for (const extra of violation.nodes) {
              if (existing.selectors.length < 6) existing.selectors.push(extra.target.join(' '))
            }
          } else {
            axeFindings.push({
              key,
              page: entry.label,
              id: violation.id,
              impact: violation.impact,
              help: violation.help,
              count: 1,
              selectors: violation.nodes.map((item) => item.target.join(' ')).slice(0, 6),
              raw: node?.html?.slice(0, 160) ?? '',
            })
          }
        }
      }
      await context.close()
    }
  }
}

// ---------------------------------------------------------------------------
// PART 2 — FAB
// ---------------------------------------------------------------------------
async function discoverBlogSlug(locale) {
  const context = await newContext({ locale, theme: 'light' })
  const page = await context.newPage()
  await page.goto(`${BASE}/${locale}/blog`, { waitUntil: 'networkidle' })
  const href = await page.evaluate(() => {
    const link = Array.from(document.querySelectorAll('a[href*="/blog/"]')).find((node) =>
      /\/blog\/[^/?#]+/.test(node.getAttribute('href') || ''),
    )
    return link?.getAttribute('href') || ''
  })
  await context.close()
  return href
}

const blogHref = (await discoverBlogSlug('en')) || '/blog'
const FAB_PAGES = [
  { label: 'home', path: '/' },
  { label: 'product', path: '/products/nvr-8-channel-2tb' },
  { label: 'blog-post', path: blogHref.replace(/^\/en/, '') },
  { label: 'support', path: '/support' },
]

for (const locale of LOCALES) {
  const context = await newContext({ locale, theme: 'light' })
  const page = await context.newPage()
  watch(page, `fab-${locale}`)

  for (const entry of FAB_PAGES) {
    const label = `${entry.label}-${locale}`
    const response = await page.goto(`${BASE}/${locale}${entry.path}`, { waitUntil: 'networkidle' })
    check(`${label}: page 200`, response?.status() === 200, String(response?.status()))

    const fab = page.locator('[data-whatsapp-fab]')
    check(`${label}: FAB present`, (await fab.count()) === 1)

    // The message is built after hydration (title + absolute URL are client-only).
    await page.waitForTimeout(700)
    const href = await fab.getAttribute('href')
    check(`${label}: href uses settings number`, Boolean(href?.startsWith('https://wa.me/201203361381')), href || 'none')
    check(`${label}: href carries an encoded message`, Boolean(href?.includes('?text=')))

    if (href?.includes('?text=')) {
      const decoded = decodeURIComponent(href.split('?text=')[1])
      const title = (await page.title()).replace(/\s+/g, ' ').trim()
      const probe = title.slice(0, 40)
      check(`${label}: message names the page`, decoded.includes(probe), probe)
      check(`${label}: message carries the absolute URL`, decoded.includes(`${BASE}/${locale}`))
      check(`${label}: no double encoding`, !/%25[0-9A-F]{2}/i.test(href.split('?text=')[1]))
    }

    const aria = await fab.getAttribute('aria-label')
    const visible = (await fab.innerText()).trim()
    if (locale === 'en') {
      check(`${label}: aria-label localized`, /WhatsApp/i.test(aria || ''), aria || '')
    } else {
      check(`${label}: aria-label localized`, /واتساب/.test(aria || ''), aria || '')
    }
    check(`${label}: name contains visible label`, visible ? (aria || '').includes(visible) : true, `${visible} ⊂ ${aria}`)

    const hrefAttrs = await fab.evaluate((node) => ({
      target: node.getAttribute('target'),
      rel: node.getAttribute('rel'),
      className: node.getAttribute('class') || '',
      animation: getComputedStyle(node).animationName,
      zIndex: getComputedStyle(node).zIndex,
    }))
    check(`${label}: opens in a new tab safely`, hrefAttrs.target === '_blank' && (hrefAttrs.rel || '').includes('noopener'), `${hrefAttrs.target}/${hrefAttrs.rel}`)
    check(`${label}: safe-area inset class`, hrefAttrs.className.includes('env(safe-area-inset-bottom)'))
    check(`${label}: pulse animation runs`, hrefAttrs.animation === 'whatsapp-pulse', hrefAttrs.animation)
    check(`${label}: z-index is the fab layer`, hrefAttrs.zIndex === '110', hrefAttrs.zIndex)
  }

  // Placement in both directions and widths.
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${BASE}/${locale}/`, { waitUntil: 'networkidle' })
    const box = await page.locator('[data-whatsapp-fab]').boundingBox()
    const gap = box ? (locale === 'en' ? width - (box.x + box.width) : box.x) : -1
    check(`${locale}-${width}: FAB on the end side`, gap >= 0 && gap <= 40, `gap=${Math.round(gap)}px`)
    check(`${locale}-${width}: FAB inside the viewport`, Boolean(box && box.x >= 0 && box.x + box.width <= width))
  }

  // Stacking: with the cart drawer open the FAB must stay on top.
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(`${BASE}/${locale}/products/nvr-8-channel-2tb`, { waitUntil: 'networkidle' })
  await page.locator('button[aria-label^="' + (locale === 'en' ? 'Cart' : 'السلة') + '"]').first().click()
  await page.waitForTimeout(500)
  const stack = await page.evaluate(() => {
    const fab = document.querySelector('[data-whatsapp-fab]')
    if (!fab) return null
    const box = fab.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    const drawer = Array.from(document.querySelectorAll('[role="dialog"]')).find(
      (node) => getComputedStyle(node).position === 'fixed' || node.closest('.fixed'),
    )
    const drawerLayer = document.querySelector('.fixed.inset-0')
    return {
      hitIsFab: Boolean(hit && (hit === fab || fab.contains(hit))),
      fabZ: Number(getComputedStyle(fab).zIndex),
      drawerZ: drawerLayer ? Number(getComputedStyle(drawerLayer).zIndex) : null,
      drawerOpen: Boolean(drawer || drawerLayer),
      tag: hit?.tagName || '',
    }
  })
  check(`${locale}: cart drawer opens`, Boolean(stack?.drawerOpen))
  check(`${locale}: FAB receives the hit above the drawer`, Boolean(stack?.hitIsFab), stack?.tag || '')
  check(`${locale}: FAB layer above drawer`, Boolean(stack && stack.drawerZ !== null && stack.fabZ > stack.drawerZ), `fab=${stack?.fabZ} drawer=${stack?.drawerZ}`)

  // Product page: the FAB must not sit on the add-to-cart control at 375.
  await page.setViewportSize({ width: 375, height: 900 })
  await page.goto(`${BASE}/${locale}/products/nvr-8-channel-2tb`, { waitUntil: 'networkidle' })
  const overlap = await page.evaluate((isEnglish) => {
    const fab = document.querySelector('[data-whatsapp-fab]')
    if (!fab) return { found: false }
    const labels = isEnglish ? ['add to cart', 'out of stock'] : ['أضف إلى السلة', 'غير متوفر']
    const button = Array.from(document.querySelectorAll('button')).find((node) =>
      labels.includes((node.textContent || '').trim().toLowerCase()),
    )
    if (!button) return { found: false }
    const a = fab.getBoundingClientRect()
    const b = button.getBoundingClientRect()
    const overlapX = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    const overlapY = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
    return { found: true, overlapArea: Math.round(overlapX * overlapY), buttonTop: Math.round(b.top) }
  }, locale === 'en')
  check(`${locale}-375: add-to-cart control located`, Boolean(overlap.found))
  check(`${locale}-375: FAB does not cover add-to-cart`, !overlap.found || overlap.overlapArea === 0, `overlap=${overlap.overlapArea}px²`)

  // Focus ring via keyboard navigation.
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(`${BASE}/${locale}/`, { waitUntil: 'networkidle' })
  let focused = false
  for (let i = 0; i < 140 && !focused; i += 1) {
    await page.keyboard.press('Tab')
    focused = await page.evaluate(() => Boolean(document.activeElement?.closest('[data-whatsapp-fab]')))
  }
  const outline = focused
    ? await page.evaluate(() => {
        const node = document.activeElement
        const style = getComputedStyle(node)
        return { width: style.outlineWidth, style: style.outlineStyle }
      })
    : null
  check(`${locale}: FAB reachable by keyboard`, focused)
  check(`${locale}: visible focus ring`, Boolean(outline && outline.width !== '0px' && outline.style !== 'none'), `${outline?.width}/${outline?.style}`)

  await context.close()
}

// Reduced motion: the pulse must be removed, not merely shortened.
for (const locale of LOCALES) {
  const context = await newContext({ locale, theme: 'light', reducedMotion: 'reduce' })
  const page = await context.newPage()
  watch(page, `reduced-${locale}`)
  await page.goto(`${BASE}/${locale}/`, { waitUntil: 'networkidle' })
  const animation = await page.locator('[data-whatsapp-fab]').evaluate((node) => ({
    name: getComputedStyle(node).animationName,
    duration: getComputedStyle(node).animationDuration,
  }))
  check(`reduced-motion-${locale}: animation disabled`, animation.name === 'none', `${animation.name}/${animation.duration}`)
  await context.close()
}

// Invoice: the printable page has no floating chrome.
{
  const context = await newContext({ locale: 'en', theme: 'light' })
  const page = await context.newPage()
  watch(page, 'invoice')
  const response = await page.goto(`${BASE}/en/invoice/00000000-0000-0000-0000-000000000000`, {
    waitUntil: 'networkidle',
  })
  check('invoice: FAB absent', (await page.locator('[data-whatsapp-fab]').count()) === 0, `status ${response?.status()}`)
  // The id is deliberately bogus, so a 404 for it is the expected outcome of
  // this probe, not a site error: drop those entries from the error list.
  for (let i = consoleErrors.length - 1; i >= 0; i -= 1) {
    const entry = consoleErrors[i]
    if (entry.startsWith('invoice:') && /404|Not Found/.test(entry)) consoleErrors.splice(i, 1)
  }
  await context.close()
}

// ---------------------------------------------------------------------------
// Screenshots
// ---------------------------------------------------------------------------
fs.mkdirSync(OUT, { recursive: true })
const shots = []
for (const locale of LOCALES) {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      const context = await newContext({ locale, theme, width })
      const page = await context.newPage()
      watch(page, `shot-${locale}-${theme}-${width}`)
      await page.goto(`${BASE}/${locale}/`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(500)
      const file = `c7-${locale}-${theme}-${width}.png`
      await page.screenshot({ path: path.join(OUT, file) })
      const applied = await page.evaluate(() => ({
        theme: document.documentElement.getAttribute('data-theme'),
        dir: document.documentElement.getAttribute('dir'),
      }))
      check(`shot ${file}`, applied.theme === theme && applied.dir === (locale === 'ar' ? 'rtl' : 'ltr'), `${applied.theme}/${applied.dir}`)
      shots.push({ file, locale, theme, width })
      await context.close()
    }
  }
}

await browser.close()

// ---------------------------------------------------------------------------
// Contact sheet
// ---------------------------------------------------------------------------
const rows = shots
  .map(
    (shot) => `      <figure class="shot">
        <img src="c7/${shot.file}" alt="${shot.file}" loading="lazy" />
        <figcaption>${shot.locale} · ${shot.width}px · <span class="badge">${shot.theme}</span> · ${shot.file}</figcaption>
      </figure>`,
  )
  .join('\n')

const axeRows = axeFindings.length
  ? axeFindings
      .map(
        (finding) =>
          `<tr><td>${finding.page}</td><td>${finding.id}</td><td>${finding.impact}</td><td>${finding.count}</td><td><code>${finding.selectors.join('<br>')}</code></td></tr>`,
      )
      .join('\n')
  : '<tr><td colspan="5">No serious or critical axe violations.</td></tr>'

const sheet = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Phase C — WhatsApp FAB (C7)</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 28px; font: 14px/1.5 system-ui, sans-serif; background: #f5f5f7; color: #111; }
  h1 { margin: 0 0 6px; font-size: 20px; }
  p.meta { margin: 0 0 20px; color: #555; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
  .shot { margin: 0; background: #fff; border: 1px solid #e6e4ef; border-radius: 12px; overflow: hidden; }
  .shot img { display: block; width: 100%; height: auto; }
  figcaption { padding: 8px 10px; font-size: 12px; color: #444; }
  .badge { background: #dcfce7; color: #14532d; padding: 1px 6px; border-radius: 999px; }
  .problems { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; padding: 12px 16px; border-radius: 12px; margin-bottom: 20px; }
  .problems ul { margin: 6px 0 0; padding-left: 18px; }
  table { width: 100%; border-collapse: collapse; margin-top: 28px; background: #fff; font-size: 12px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e6e4ef; vertical-align: top; }
  code { font-size: 11px; }
</style>
</head>
<body>
  <h1>Phase C — WhatsApp FAB contact sheet (C7)</h1>
  <p class="meta">${shots.length} captures · ${AXE_PAGES.length} pages × en/ar × light/dark × 375/1280 axe passes · base: ${BASE}</p>
  ${failed ? `<div class="problems"><strong>${failed} check(s) failed</strong><ul>${results.filter((line) => line.startsWith('FAIL')).map((line) => `<li>${line.replace(/^FAIL\s+/, '')}</li>`).join('')}</ul></div>` : '<p class="meta">All FAB and chrome checks passed.</p>'}
  <div class="grid">
${rows}
  </div>
  <h2>axe-core (serious / critical)</h2>
  <table>
    <thead><tr><th>Page</th><th>Rule</th><th>Impact</th><th>Page-loads</th><th>Selectors</th></tr></thead>
    <tbody>
${axeRows}
    </tbody>
  </table>
</body>
</html>
`

fs.writeFileSync(SHEET, sheet)

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
console.log(results.join('\n'))
console.log(`\n${results.length - failed}/${results.length} checks passed`)
console.log(`screenshots: ${shots.length} -> ${OUT}`)
console.log(`contact sheet: ${SHEET}`)

const totalAxe = axeFindings.reduce((sum, finding) => sum + finding.count, 0)
if (axeFindings.length) {
  console.log(`\naxe serious/critical: ${axeFindings.length} rule/page combinations, ${totalAxe} page-loads`)
  for (const finding of axeFindings) {
    console.log(` - [${finding.impact}] ${finding.id} on ${finding.page} (${finding.count} loads)`)
    for (const selector of finding.selectors.slice(0, 6)) console.log(`     ${selector}`)
  }
} else {
  console.log('axe: zero serious or critical violations')
}

if (consoleErrors.length) {
  console.log(`\nconsole errors (${consoleErrors.length}):`)
  for (const entry of [...new Set(consoleErrors)]) console.log(` - ${entry}`)
} else {
  console.log('console: zero errors')
}

process.exit(failed || consoleErrors.length || axeFindings.length ? 1 : 0)
