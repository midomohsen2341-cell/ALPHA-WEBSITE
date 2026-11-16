// C6 verification for the five legal pages.
//
//   node scripts/c6-legal-check.mjs http://localhost:4887
//
// Read-only. Checks both locales of /privacy-policy, /terms-of-service,
// /shipping-policy, /refund-policy and /warranty-terms: status, RTL, a single
// h1, table-of-contents anchors, placeholder text, last-updated date, canonical
// and hreflang, the About page without its stats section, footer links, console
// errors, axe-core (serious/critical), screenshots at 375/1280 in light and
// dark, and refreshes assets-source/generated/phase-c-contact-sheet.html.

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const BASE = (process.argv[2] || 'http://localhost:4887').replace(/\/$/, '')
const GENERATED = path.join(process.cwd(), 'assets-source', 'generated')
const OUT = path.join(GENERATED, 'phase-c')
const SHEET = path.join(GENERATED, 'phase-c-contact-sheet.html')
const WIDTHS = [375, 1280]
const LOCALES = ['en', 'ar']

const PAGES = [
  { label: 'privacy', route: 'privacy-policy' },
  { label: 'terms', route: 'terms-of-service' },
  { label: 'shipping', route: 'shipping-policy' },
  { label: 'refund', route: 'refund-policy' },
  { label: 'warranty', route: 'warranty-terms' },
]

const PLACEHOLDER_RE = /seed placeholder|placeholder:|lorem ipsum|\bTODO\b|نص مؤقت|محتوى تجريبي/i
const ABOUT_STATS_RE = /systems installed|brand partners|alpha solutions at a glance|نظام تم تركيبه|علامة تجارية|ألفا سوليوشنز في نظرة/i

const results = []
const consoleErrors = []
const axeFindings = []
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

async function newContext(locale, theme) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    colorScheme: theme,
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
    if (message.type() === 'error') consoleErrors.push(`${label}: ${message.text().slice(0, 180)}`)
  })
  page.on('pageerror', (error) => consoleErrors.push(`${label}: pageerror ${error.message.slice(0, 180)}`))
}

const browser = await launch()

// --- Functional and axe pass ------------------------------------------------
for (const locale of LOCALES) {
  const context = await newContext(locale, 'light')
  const page = await context.newPage()
  watch(page, `checks-${locale}`)

  for (const entry of PAGES) {
    const url = `${BASE}/${locale}/${entry.route}`
    const name = `${entry.label}-${locale}`
    const response = await page.goto(url, { waitUntil: 'networkidle' })
    check(`GET /${locale}/${entry.route}`, response?.status() === 200, String(response?.status()))

    const page_ = await page.evaluate(() => {
      const html = document.documentElement
      const tocLinks = Array.from(document.querySelectorAll('nav a[href^="#"]'))
      return {
        lang: html.getAttribute('lang'),
        dir: html.getAttribute('dir'),
        h1: Array.from(document.querySelectorAll('h1')).map((node) => node.textContent?.trim() || ''),
        text: document.body.innerText,
        time: document.querySelector('time[datetime]')?.getAttribute('datetime') || '',
        timeText: document.querySelector('time[datetime]')?.textContent?.trim() || '',
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
        hreflang: Array.from(document.querySelectorAll('link[rel="alternate"][hreflang]')).map((node) => ({
          lang: node.getAttribute('hreflang'),
          href: node.getAttribute('href') || '',
        })),
        toc: tocLinks.map((link) => ({
          href: link.getAttribute('href') || '',
          text: link.textContent?.trim() || '',
          resolves: Boolean(document.getElementById((link.getAttribute('href') || '').slice(1))),
        })),
        figuresCard: /current terms at a glance|الشروط الحالية في لمحة/i.test(document.body.innerText),
        printRule: Array.from(document.styleSheets).some((sheet) => {
          try {
            return Array.from(sheet.cssRules).some((rule) => rule.cssText.includes('@media print'))
          } catch {
            return false
          }
        }),
      }
    })

    check(`${name}: lang/dir`, page_.lang === locale && page_.dir === (locale === 'ar' ? 'rtl' : 'ltr'), `${page_.lang}/${page_.dir}`)
    check(`${name}: one h1`, page_.h1.length === 1 && page_.h1[0].length > 0, `${page_.h1.length} h1`)
    check(
      `${name}: no placeholder/TODO/Lorem`,
      !PLACEHOLDER_RE.test(page_.text),
      (page_.text.match(PLACEHOLDER_RE) || [''])[0],
    )
    const updatedPrefix = locale === 'ar' ? 'آخر تحديث' : 'Last updated'
    check(
      `${name}: last-updated from row`,
      Boolean(page_.time) && page_.timeText.includes(updatedPrefix),
      `${page_.time} · ${page_.timeText.slice(0, 40)}`,
    )
    check(
      `${name}: canonical`,
      page_.canonical.endsWith(`/${locale}/${entry.route}`),
      page_.canonical,
    )
    const langs = page_.hreflang.map((item) => item.lang)
    check(
      `${name}: hreflang en+ar`,
      langs.includes('en') && langs.includes('ar') &&
        page_.hreflang.find((item) => item.lang === 'en')?.href.endsWith(`/en/${entry.route}`) &&
        page_.hreflang.find((item) => item.lang === 'ar')?.href.endsWith(`/ar/${entry.route}`),
      langs.join(','),
    )
    check(`${name}: TOC rendered`, page_.toc.length >= 3, `${page_.toc.length} links`)
    const brokenToc = page_.toc.filter((item) => !item.resolves)
    check(`${name}: every TOC anchor resolves`, brokenToc.length === 0, brokenToc.map((item) => item.href).join(' '))
    check(`${name}: print stylesheet`, page_.printRule, '')
    if (entry.label === 'privacy' || entry.label === 'terms') {
      check(`${name}: no unrelated figures card`, !page_.figuresCard, '')
    }

    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    for (const violation of axe.violations) {
      if (violation.impact !== 'serious' && violation.impact !== 'critical') continue
      axeFindings.push({
        page: name,
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        selectors: violation.nodes.map((node) => node.target.join(' ')),
      })
    }
  }

  // About: the seed statistics section must be hidden while no real numbers exist.
  const aboutResponse = await page.goto(`${BASE}/${locale}/about`, { waitUntil: 'networkidle' })
  check(`GET /${locale}/about`, aboutResponse?.status() === 200, String(aboutResponse?.status()))
  const aboutText = await page.evaluate(() => document.body.innerText)
  check(`about-${locale}: no stats section`, !ABOUT_STATS_RE.test(aboutText), (aboutText.match(ABOUT_STATS_RE) || [''])[0])

  // Footer links between the five policies must all resolve.
  await page.goto(`${BASE}/${locale}`, { waitUntil: 'domcontentloaded' })
  const legalHrefs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('footer a[href]'))
      .map((link) => link.getAttribute('href') || '')
      .filter((href) => /(privacy-policy|terms-of-service|shipping-policy|refund-policy|warranty-terms)$/.test(href)),
  )
  check(`footer-${locale}: five policy links`, new Set(legalHrefs.map((href) => href.split('/').pop())).size === 5, `${new Set(legalHrefs).size} distinct`)
  for (const href of new Set(legalHrefs)) {
    const target = href.startsWith('http') ? href : `${BASE}${href}`
    const res = await page.request.get(target)
    check(`footer-${locale}: ${new URL(target).pathname}`, res.status() === 200, String(res.status()))
  }

  await context.close()
}

// --- Screenshots ------------------------------------------------------------
fs.mkdirSync(OUT, { recursive: true })

for (const locale of LOCALES) {
  for (const theme of ['light', 'dark']) {
    for (const width of WIDTHS) {
      const context = await newContext(locale, theme)
      await context.setDefaultTimeout(45_000)
      const page = await context.newPage()
      await page.setViewportSize({ width, height: 900 })
      watch(page, `shot-${locale}-${theme}-${width}`)

      for (const entry of PAGES) {
        const response = await page.goto(`${BASE}/${locale}/${entry.route}`, { waitUntil: 'networkidle' })
        if (response?.status() !== 200) check(`shot ${entry.label}-${locale}-${theme}-${width}`, false, String(response?.status()))
        const applied = await page.evaluate(() => ({
          theme: document.documentElement.getAttribute('data-theme'),
          dir: document.documentElement.getAttribute('dir'),
        }))
        check(
          `theme/dir ${entry.label}-${locale}-${theme}-${width}`,
          applied.theme === theme && applied.dir === (locale === 'ar' ? 'rtl' : 'ltr'),
          `${applied.theme}/${applied.dir}`,
        )

        const file = `${entry.label}-${locale}-${theme}-${width}.png`
        await page.screenshot({ path: path.join(OUT, file) })
        shots.push({ file, label: entry.label, locale, theme, width })
      }
      await context.close()
    }
  }
}

await browser.close()

// --- Contact sheet ----------------------------------------------------------
const rows = shots
  .map(
    (shot) => `      <figure class="shot">
        <img src="phase-c/${shot.file}" alt="${shot.file}" loading="lazy" />
        <figcaption>${shot.label} · ${shot.locale} · ${shot.width}px · <span class="badge">${shot.theme}</span></figcaption>
      </figure>`,
  )
  .join('\n')

const axeRows = axeFindings.length
  ? axeFindings
      .map(
        (finding) =>
          `<tr><td>${finding.page}</td><td>${finding.id}</td><td>${finding.impact}</td><td>${finding.help}</td><td><code>${finding.selectors.join('<br>')}</code></td></tr>`,
      )
      .join('\n')
  : '<tr><td colspan="5">No serious or critical axe violations.</td></tr>'

const sheet = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Phase C — legal pages contact sheet (C6)</title>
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
  table { width: 100%; border-collapse: collapse; margin-top: 28px; background: #fff; font-size: 12px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e6e4ef; vertical-align: top; }
  code { font-size: 11px; }
</style>
</head>
<body>
  <h1>Phase C — legal pages contact sheet (C6)</h1>
  <p class="meta">${shots.length} captures · 5 policies × en/ar × light/dark × 375/1280 · base: ${BASE}</p>
  ${failed ? `<div class="problems"><strong>${failed} check(s) failed</strong><ul>${results.filter((line) => line.startsWith('FAIL')).map((line) => `<li>${line.replace(/^FAIL\s+/, '')}</li>`).join('')}</ul></div>` : '<p class="meta">All functional checks passed.</p>'}
  <div class="grid">
${rows}
  </div>
  <h2>axe-core (serious / critical)</h2>
  <table>
    <thead><tr><th>Page</th><th>Rule</th><th>Impact</th><th>Help</th><th>Selectors</th></tr></thead>
    <tbody>
${axeRows}
    </tbody>
  </table>
</body>
</html>
`

fs.writeFileSync(SHEET, sheet)

// --- Report -----------------------------------------------------------------
console.log(results.join('\n'))
console.log(`\n${results.length - failed}/${results.length} checks passed`)
console.log(`screenshots: ${shots.length} -> ${OUT}`)
console.log(`contact sheet: ${SHEET}`)

if (axeFindings.length) {
  console.log(`\naxe serious/critical (${axeFindings.length}):`)
  for (const finding of axeFindings) {
    console.log(` - [${finding.impact}] ${finding.page} ${finding.id}: ${finding.help}`)
    for (const selector of finding.selectors.slice(0, 6)) console.log(`     ${selector}`)
  }
} else {
  console.log('axe: no serious or critical violations')
}

if (consoleErrors.length) {
  console.log(`\nconsole errors (${consoleErrors.length}):`)
  for (const entry of [...new Set(consoleErrors)]) console.log(` - ${entry}`)
} else {
  console.log('console: zero errors')
}

process.exit(failed || consoleErrors.length ? 1 : 0)
