#!/usr/bin/env node
/**
 * Part 4 audit: screenshots, header crops, axe and the contact sheet.
 *
 * Requires the dev server on http://localhost:4886 (npm run dev -- -p 4886).
 * Writes PNGs to assets-source/generated/shots and the sheet to
 * assets-source/generated/contact-sheet.html.
 *
 * Usage: node scripts/audit-shots.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.AUDIT_BASE || 'http://localhost:4886'
const ROOT = process.cwd()
const OUT = path.join(ROOT, 'assets-source', 'generated', 'shots')
const GEN = path.join(ROOT, 'assets-source', 'generated')
fs.mkdirSync(OUT, { recursive: true })

const AXE_SOURCE = fs.readFileSync(path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8')

const results = { headers: [], pages: [], layout: [], axe: [], errors: [] }

const headerTargets = [
  { locale: 'en', theme: 'light', width: 1280, clipH: 104 },
  { locale: 'en', theme: 'dark', width: 1280, clipH: 104 },
  { locale: 'ar', theme: 'light', width: 1280, clipH: 104 },
  { locale: 'ar', theme: 'dark', width: 1280, clipH: 104 },
  { locale: 'en', theme: 'light', width: 375, clipH: 84 },
  { locale: 'en', theme: 'dark', width: 375, clipH: 84 },
  { locale: 'ar', theme: 'light', width: 375, clipH: 84 },
  { locale: 'ar', theme: 'dark', width: 375, clipH: 84 },
]

async function newContext(browser, { theme, width, height = 900 }) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
  })
  await context.addInitScript((value) => {
    try {
      window.localStorage.setItem('alpha-theme', value)
    } catch {
      /* ignore */
    }
  }, theme)
  return context
}

async function settle(page) {
  await page.waitForLoadState('load').catch(() => {})
  await page.waitForTimeout(700)
}

async function runAxe(page, label) {
  try {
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
    results.axe.push({ page: label, violations: report.violations })
  } catch (error) {
    results.errors.push(`axe ${label}: ${error.message}`)
  }
}

async function measureHeader(page, label) {
  const data = await page.evaluate(() => {
    const header = document.querySelector('header')
    const row = header?.firstElementChild
    const logoLink = row?.querySelector('a[aria-label]')
    const logoImg = logoLink?.querySelector('img')
    const nav = header?.querySelector('nav')
    const actions = row?.lastElementChild
    const rect = (el) => (el ? el.getBoundingClientRect().toJSON() : null)
    return {
      row: rect(row),
      rowScrollWidth: row?.scrollWidth ?? null,
      rowClientWidth: row?.clientWidth ?? null,
      nav: rect(nav),
      actions: rect(actions),
      logo: rect(logoImg),
      logoAttr: logoImg ? { w: logoImg.getAttribute('width'), h: logoImg.getAttribute('height') } : null,
      themeButtons: document.querySelectorAll('[aria-label="Toggle light and dark"], [aria-label="تبديل المظهر الفاتح والداكن"]').length,
      theme: document.documentElement.dataset.theme,
      storage: (() => {
        try {
          return window.localStorage.getItem('alpha-theme')
        } catch {
          return 'blocked'
        }
      })(),
    }
  })
  results.layout.push({ label, ...data })
}

async function main() {
  // The downloaded package ships the full chromium build, but not the separate
  // headless shell, so point the launch at the browser that is actually there.
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM || chromium.executablePath()
  const browser = await chromium.launch({ executablePath })

  // ---------- header crops at 100% ----------
  for (const target of headerTargets) {
    const context = await newContext(browser, { theme: target.theme, width: target.width })
    const page = await context.newPage()
    page.setDefaultNavigationTimeout(180000)
    const name = `header-${target.locale}-${target.theme}-${target.width}.png`
    try {
      await page.goto(`${BASE}/${target.locale}`, { waitUntil: 'load' })
      await settle(page)
      await page.screenshot({
        path: path.join(OUT, name),
        clip: { x: 0, y: 0, width: target.width, height: target.clipH },
      })
      results.headers.push({ name, ...target })
      await measureHeader(page, `${target.locale}-${target.theme}-${target.width}`)
    } catch (error) {
      results.errors.push(`header ${name}: ${error.message}`)
    }
    await context.close()
  }

  // ---------- layout checks at 1024 / 1280 / 1536 ----------
  for (const width of [1024, 1280, 1536]) {
    for (const locale of ['en', 'ar']) {
      const context = await newContext(browser, { theme: 'light', width })
      const page = await context.newPage()
      page.setDefaultNavigationTimeout(180000)
      try {
        await page.goto(`${BASE}/${locale}/products`, { waitUntil: 'load' })
        await settle(page)
        await measureHeader(page, `products-${locale}-${width}`)
        await page.screenshot({
          path: path.join(OUT, `layout-${locale}-${width}.png`),
          clip: { x: 0, y: 0, width, height: 140 },
        })
      } catch (error) {
        results.errors.push(`layout ${locale} ${width}: ${error.message}`)
      }
      await context.close()
    }
  }

  // ---------- route shots + axe (dark) ----------
  const discover = async () => {
    const context = await newContext(browser, { theme: 'dark', width: 1280, height: 900 })
    const page = await context.newPage()
    page.setDefaultNavigationTimeout(180000)
    const slugs = {}
    try {
      await page.goto(`${BASE}/en/products`, { waitUntil: 'load' })
      await settle(page)
      slugs.product = await page.evaluate(() => {
        const a = [...document.querySelectorAll('a[href*="/products/"]')].map((el) => el.getAttribute('href'))
        return a.find((href) => href && href.split('/products/')[1]?.length > 1) || null
      })
      await page.goto(`${BASE}/en/blog`, { waitUntil: 'load' })
      await settle(page)
      slugs.blog = await page.evaluate(() => {
        const a = [...document.querySelectorAll('a[href*="/blog/"]')].map((el) => el.getAttribute('href'))
        return a.find((href) => href && href.split('/blog/')[1]?.length > 1) || null
      })
      await page.goto(`${BASE}/en`, { waitUntil: 'load' })
    } catch (error) {
      results.errors.push(`discover: ${error.message}`)
    }
    await context.close()
    return slugs
  }

  const slugs = await discover()

  const routes = [
    ['home', '/en'],
    ['products', '/en/products'],
    ['product-detail', slugs.product || '/en/products'],
    ['category-redirect', '/en/categories/surveillance'],
    ['offers', '/en/offers'],
    ['blog', '/en/blog'],
    ['blog-post', slugs.blog || '/en/blog'],
    ['cart', '/en/cart'],
    ['checkout', '/en/checkout'],
    ['login', '/en/login'],
    ['signup', '/en/signup'],
    ['forgot-password', '/en/forgot-password'],
    ['reset-password', '/en/reset-password'],
    ['about', '/en/about'],
    ['contact', '/en/contact'],
    ['support', '/en/support'],
    ['downloads', '/en/downloads'],
    ['policies', '/en/policies/privacy'],
    ['account', '/en/account'],
    ['not-found', '/en/this-page-does-not-exist'],
    ['ar-home', '/ar'],
    ['ar-products', '/ar/products'],
    ['ar-cart', '/ar/cart'],
  ]

  for (const theme of ['dark', 'light']) {
    const context = await newContext(browser, { theme, width: 1280, height: 900 })
    const page = await context.newPage()
    page.setDefaultNavigationTimeout(180000)
    for (const [name, url] of routes) {
      if (theme === 'light' && !['home', 'products', 'login', 'ar-home'].includes(name)) continue
      const file = `page-${name}-${theme}-1280.png`
      try {
        const response = await page.goto(`${BASE}${url}`, { waitUntil: 'load' })
        await settle(page)
        await page.screenshot({ path: path.join(OUT, file), fullPage: true })
        results.pages.push({
          name,
          theme,
          url,
          status: response?.status() ?? null,
          finalUrl: page.url(),
          file,
        })
        await runAxe(page, `${name}-${theme}`)
      } catch (error) {
        results.errors.push(`page ${name} ${theme}: ${error.message}`)
      }
    }
    await context.close()
  }

  await browser.close()
  fs.writeFileSync(path.join(GEN, 'audit-results.json'), JSON.stringify(results, null, 2))
  console.log(JSON.stringify({
    headers: results.headers.length,
    pages: results.pages.length,
    layout: results.layout.length,
    axe: results.axe.length,
    errors: results.errors,
  }, null, 2))
}

main().catch((error) => {
  console.error('audit failed:', error.message)
  process.exit(1)
})
