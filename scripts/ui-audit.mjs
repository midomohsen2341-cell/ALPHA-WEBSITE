/**
 * Storefront UI audit — shared by every UI phase.
 *
 *   node scripts/ui-audit.mjs --base http://localhost:4887 \
 *        --out assets-source/generated/ui-phase-1 --label before
 *
 * For each page x locale x theme x width it records: console errors,
 * hydration warnings, failed requests, horizontal overflow, undersized tap
 * targets at 375 and axe-core serious/critical violations, and saves a
 * full-page screenshot. Exit code 1 when anything fails.
 */
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import fs from 'node:fs'
import path from 'node:path'

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}

const BASE = arg('base', 'http://localhost:4887')
const OUT = arg('out', 'assets-source/generated/ui-audit')
const LABEL = arg('label', 'run')
// Git Bash rewrites arguments that start with "/" into Windows paths, so pages
// are given as plain words ("home,products") and prefixed here.
const PAGES = arg('pages', 'home,products')
  .split(',')
  .filter(Boolean)
  .map((slug) => (slug === 'home' || slug === '/' ? '/' : `/${slug.replace(/^\/+/, '')}`))
const LOCALES = ['en', 'ar']
const THEMES = ['light', 'dark']
const WIDTHS = [375, 768, 1280]
const TAP_MIN = 44

fs.mkdirSync(OUT, { recursive: true })

let browser
try {
  browser = await chromium.launch()
} catch {
  browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }))
}

const results = []
let failures = 0

function fail(where, kind, detail) {
  failures += 1
  console.log(`FAIL  ${where} — ${kind}: ${detail}`)
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    for (const locale of LOCALES) {
      for (const pagePath of PAGES) {
        const context = await browser.newContext({
          viewport: { width, height: width === 375 ? 812 : 900 },
          deviceScaleFactor: 1,
          locale: locale === 'ar' ? 'ar-EG' : 'en-US',
        })
        await context.addInitScript((mode) => {
          try {
            window.localStorage.setItem('alpha-theme', mode)
          } catch {
            /* ignore */
          }
        }, theme)
        const page = await context.newPage()
        const consoleErrors = []
        const hydration = []
        const failedRequests = []
        page.on('console', (message) => {
          if (message.type() !== 'error') return
          const text = message.text()
          if (/hydrat|did not match|server rendered/i.test(text)) hydration.push(text)
          else consoleErrors.push(text)
        })
        page.on('pageerror', (error) => consoleErrors.push(String(error.message ?? error)))
        page.on('response', (response) => {
          if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`)
        })

        const url = `${BASE}/${locale}${pagePath}`
        const where = `${LABEL} ${pagePath} ${locale} ${theme} ${width}`
        await page.goto(url, { waitUntil: 'networkidle' }).catch((error) => fail(where, 'navigation', error.message))
        await page.waitForTimeout(250)

        // Walk the page so lazy images (product tiles, categories, brand strip)
        // are requested before the full-page screenshot is taken.
        await page.evaluate(async () => {
          const doc = document.documentElement
          const previous = doc.style.scrollBehavior
          doc.style.scrollBehavior = 'auto'
          for (let y = 0; y <= doc.scrollHeight; y += 500) {
            window.scrollTo(0, y)
            await new Promise((resolve) => setTimeout(resolve, 60))
          }
          window.scrollTo(0, 0)
          doc.style.scrollBehavior = previous
        })
        await page.waitForTimeout(500)

        const themeApplied = await page.evaluate(() => document.documentElement.dataset.theme)
        if (themeApplied !== theme) fail(where, 'theme', `data-theme=${themeApplied}`)

        const overflow = await page.evaluate(() => {
          const doc = document.documentElement
          return { scroll: doc.scrollWidth, client: doc.clientWidth }
        })
        if (overflow.scroll > overflow.client + 1) fail(where, 'horizontal-scroll', `${overflow.scroll} > ${overflow.client}`)

        if (width === 375) {
          const small = await page.evaluate((min) => {
            const nodes = Array.from(
              document.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [role="tab"]'),
            )
            return nodes
              .filter((node) => {
                const style = window.getComputedStyle(node)
                const rect = node.getBoundingClientRect()
                if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
                // Skip 1x1 / sr-only helpers: they are focusable by design
                // (skip link, icon labels) but are not touch controls.
                if (rect.width <= 2 || rect.height <= 2) return false
                if (node.className && typeof node.className === 'string' && node.className.includes('sr-only')) return false
                if (node.getAttribute('aria-hidden') === 'true') return false
                // Inline links inside a paragraph are text, not controls.
                const inline = style.display === 'inline' && node.closest('p, li, span') !== null
                if (inline) return false
                return rect.width < min || rect.height < min
              })
              .map((node) => ({
                tag: node.tagName.toLowerCase(),
                label: (node.getAttribute('aria-label') || node.textContent || '').trim().slice(0, 40),
                size: `${Math.round(node.getBoundingClientRect().width)}x${Math.round(node.getBoundingClientRect().height)}`,
              }))
          }, TAP_MIN)
          if (small.length) {
            fail(where, 'tap-targets', `${small.length} under ${TAP_MIN}px: ${small.slice(0, 5).map((s) => `${s.tag}[${s.size}]`).join(' ')}`)
            results.push({ where, small })
          }
        }

        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
          .catch((error) => ({ violations: [{ id: 'axe-error', impact: 'serious', help: error.message, nodes: [] }] }))
        const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        if (serious.length) {
          fail(
            where,
            'axe',
            serious.map((v) => `${v.id}(${v.nodes.length})`).join(', '),
          )
          results.push({ where, axe: serious.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target) })) })
        }

        if (consoleErrors.length) fail(where, 'console', consoleErrors.slice(0, 2).join(' | '))
        if (hydration.length) fail(where, 'hydration', hydration.slice(0, 2).join(' | '))
        if (failedRequests.length) fail(where, 'http', failedRequests.slice(0, 3).join(' | '))

        const name = `${LABEL}${pagePath.replace(/\//g, '-') || '-home'}-${locale}-${theme}-${width}.png`
        await page.screenshot({ path: path.join(OUT, name), fullPage: true })
        await context.close()
      }
    }
  }
}

await browser.close()

const total = THEMES.length * WIDTHS.length * LOCALES.length * PAGES.length
console.log(`\n${total - failures >= 0 ? '' : ''}runs: ${total} | failures: ${failures}`)
console.log(`screenshots: ${OUT}`)
fs.writeFileSync(path.join(OUT, `report-${LABEL}.json`), JSON.stringify({ label: LABEL, base: BASE, runs: total, failures, results }, null, 2))
process.exit(failures ? 1 : 0)
