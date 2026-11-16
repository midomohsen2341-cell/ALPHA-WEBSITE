#!/usr/bin/env node
/**
 * Captures the eight header crops used to judge the logo size at 100%:
 * /en and /ar, light and dark, 1280px and 375px.
 *
 * The crop is a viewport screenshot clipped to the header, so the pixels are
 * exactly 1:1 — nothing is scaled down.
 *
 * Usage: node scripts/capture-header-crops.mjs   (dev server on :4886)
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.AUDIT_BASE || 'http://localhost:4886'
const OUT = path.join(process.cwd(), 'assets-source', 'generated', 'shots')
fs.mkdirSync(OUT, { recursive: true })

const targets = [
  { locale: 'en', theme: 'light', width: 1280, height: 104 },
  { locale: 'en', theme: 'dark', width: 1280, height: 104 },
  { locale: 'ar', theme: 'light', width: 1280, height: 104 },
  { locale: 'ar', theme: 'dark', width: 1280, height: 104 },
  { locale: 'en', theme: 'light', width: 375, height: 84 },
  { locale: 'en', theme: 'dark', width: 375, height: 84 },
  { locale: 'ar', theme: 'light', width: 375, height: 84 },
  { locale: 'ar', theme: 'dark', width: 375, height: 84 },
]

const browser = await chromium.launch({ executablePath: chromium.executablePath() })

for (const target of targets) {
  const context = await browser.newContext({
    viewport: { width: target.width, height: 900 },
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
  })
  await context.addInitScript((theme) => {
    try {
      window.localStorage.setItem('alpha-theme', theme)
    } catch {
      /* ignore */
    }
  }, target.theme)
  const page = await context.newPage()
  page.setDefaultNavigationTimeout(180000)

  await page.goto(`${BASE}/${target.locale}`, { waitUntil: 'load' })
  await page.waitForTimeout(800)

  const meta = await page.evaluate(() => {
    const bar = document.querySelector('header')?.firstElementChild?.getBoundingClientRect()
    const visible = [...(document.querySelector('header a[aria-label]')?.querySelectorAll('img') ?? [])]
      .filter((img) => img.getBoundingClientRect().height > 0)
      .map((img) => img.getBoundingClientRect())[0]
    return {
      headers: document.querySelectorAll('header').length,
      mains: document.querySelectorAll('main').length,
      theme: document.documentElement.dataset.theme,
      barH: Math.round(bar?.height ?? 0),
      logoH: Math.round(visible?.height ?? 0),
      logoW: Math.round(visible?.width ?? 0),
    }
  })

  const name = `header-${target.locale}-${target.theme}-${target.width}.png`
  await page.screenshot({
    path: path.join(OUT, name),
    clip: { x: 0, y: 0, width: target.width, height: target.height },
  })
  console.log(name, JSON.stringify(meta), fs.statSync(path.join(OUT, name)).size + ' B')
  await context.close()
}

await browser.close()
