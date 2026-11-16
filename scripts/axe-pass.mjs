#!/usr/bin/env node
/**
 * Focused re-run of the Part 4 evidence after a runner restart: 8 header crops
 * (already on disk are reused), 6 header-fit measurements and a 15-page
 * axe + screenshot pass. Writes assets-source/generated/audit-results.json in
 * the same shape the contact-sheet builder expects.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.AUDIT_BASE || 'http://localhost:4886'
const ROOT = process.cwd()
const OUT = path.join(ROOT, 'assets-source', 'generated', 'shots')
const GEN = path.join(ROOT, 'assets-source', 'generated')
const AXE_SOURCE = fs.readFileSync(path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8')

const headerNames = [
  ['en', 'light', 1280], ['en', 'dark', 1280], ['ar', 'light', 1280], ['ar', 'dark', 1280],
  ['en', 'light', 375], ['en', 'dark', 375], ['ar', 'light', 375], ['ar', 'dark', 375],
]

const results = {
  headers: headerNames
    .map(([locale, theme, width]) => ({ name: `header-${locale}-${theme}-${width}.png`, locale, theme, width }))
    .filter((h) => fs.existsSync(path.join(OUT, h.name))),
  pages: [],
  layout: [],
  axe: [],
  errors: [],
}

const routes = [
  ['home', '/en', 'dark'],
  ['products', '/en/products', 'dark'],
  ['product-detail', '/en/products/ups-1500va', 'dark'],
  ['cart', '/en/cart', 'dark'],
  ['checkout', '/en/checkout', 'dark'],
  ['login', '/en/login', 'dark'],
  ['about', '/en/about', 'dark'],
  ['contact', '/en/contact', 'dark'],
  ['downloads', '/en/downloads', 'dark'],
  ['account', '/en/account', 'dark'],
  ['not-found', '/en/this-page-does-not-exist', 'dark'],
  ['ar-home', '/ar', 'dark'],
  ['ar-products', '/ar/products', 'dark'],
  ['home', '/en', 'light'],
  ['login', '/en/login', 'light'],
  ['ar-home', '/ar', 'light'],
]

const ctxFor = (browser, theme, width) =>
  browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
  }).then(async (ctx) => {
    await ctx.addInitScript((value) => {
      try {
        window.localStorage.setItem('alpha-theme', value)
      } catch {
        /* ignore */
      }
    }, theme)
    return ctx
  })

async function main() {
  const browser = await chromium.launch({ executablePath: chromium.executablePath() })

  // header fit at the three widths the brief names, both locales
  for (const width of [1024, 1280, 1536]) {
    for (const locale of ['en', 'ar']) {
      const ctx = await ctxFor(browser, 'light', width)
      const page = await ctx.newPage()
      page.setDefaultNavigationTimeout(180000)
      try {
        await page.goto(`${BASE}/${locale}/products`, { waitUntil: 'load' })
        await page.waitForTimeout(700)
        const data = await page.evaluate(() => {
          const row = document.querySelector('header')?.firstElementChild
          const imgs = [...(document.querySelector('header a[aria-label]')?.querySelectorAll('img') ?? [])]
            .filter((i) => i.getBoundingClientRect().height > 0)
          const logo = imgs[0]
          const nav = document.querySelector('header nav')
          const actions = row?.lastElementChild
          const r = (el) => (el ? el.getBoundingClientRect().toJSON() : null)
          return {
            row: r(row),
            rowScrollWidth: row?.scrollWidth ?? null,
            rowClientWidth: row?.clientWidth ?? null,
            nav: r(nav),
            actions: r(actions),
            logo: r(logo),
            logoAttr: logo ? { w: logo.getAttribute('width'), h: logo.getAttribute('height') } : null,
            themeButtons: document.querySelectorAll('[aria-label="Toggle light and dark"], [aria-label="تبديل المظهر الفاتح والداكن"]').length,
            theme: document.documentElement.dataset.theme,
            headers: document.querySelectorAll('header').length,
            mains: document.querySelectorAll('main').length,
          }
        })
        results.layout.push({ label: `products-${locale}-${width}`, ...data })
        await page.screenshot({ path: path.join(OUT, `layout-${locale}-${width}.png`), clip: { x: 0, y: 0, width, height: 140 } })
      } catch (error) {
        results.errors.push(`layout ${locale} ${width}: ${error.message}`)
      }
      await ctx.close()
    }
  }

  // pages: screenshot + axe
  for (const [name, url, theme] of routes) {
    const ctx = await ctxFor(browser, theme, 1280)
    const page = await ctx.newPage()
    page.setDefaultNavigationTimeout(180000)
    const file = `page-${name}-${theme}-1280.png`
    try {
      const response = await page.goto(`${BASE}${url}`, { waitUntil: 'load' })
      await page.waitForTimeout(700)
      await page.screenshot({ path: path.join(OUT, file), fullPage: true })
      results.pages.push({ name, theme, url, status: response?.status() ?? null, finalUrl: page.url(), file })

      await page.addScriptTag({ content: AXE_SOURCE })
      const report = await page.evaluate(async () => {
        const r = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        })
        return {
          violations: r.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.length,
            help: v.help,
            target: v.nodes[0]?.target?.join(' '),
          })),
        }
      })
      results.axe.push({ page: `${name}-${theme}`, violations: report.violations })
    } catch (error) {
      results.errors.push(`page ${name} ${theme}: ${error.message}`)
    }
    await ctx.close()
  }

  await browser.close()
  fs.writeFileSync(path.join(GEN, 'audit-results.json'), JSON.stringify(results, null, 2))
  console.log(JSON.stringify({ headers: results.headers.length, pages: results.pages.length, layout: results.layout.length, axe: results.axe.length, errors: results.errors }, null, 2))
}

main().catch((error) => {
  console.error('axe pass failed:', error.message)
  process.exit(1)
})
