// Logo + theme verification: screenshots of the home page in light and dark,
// for /en and /ar, plus a console/hydration error report.
//
// Usage: node scripts/logo-verify.mjs [baseUrl]
// Writes PNGs to assets-source/generated/logo-verify/ and a contact sheet next
// to them. Read-only: nothing is submitted, no data is written.

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'

const base = process.argv[2] || 'http://localhost:4887'
const outDir = path.join(process.cwd(), 'assets-source', 'generated', 'logo-verify')
const THEME_KEY = 'alpha-theme'

const shots = [
  { name: 'en-light', locale: 'en', theme: 'light' },
  { name: 'en-dark', locale: 'en', theme: 'dark' },
  { name: 'ar-light', locale: 'ar', theme: 'light' },
  { name: 'ar-dark', locale: 'ar', theme: 'dark' },
]

const problems = []

await mkdir(outDir, { recursive: true })

// This machine may not have Playwright's own browser build. Fall back to an
// installed Chrome/Edge channel so the check still runs without a download.
async function launch () {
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
try {
  for (const shot of shots) {
    // `reducedMotion` stops the marquee and other in-view animations so the
    // capture is stable and comparable between themes.
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    })
    // The app reads this key before first paint; seeding it here means the very
    // first frame is already in the requested theme.
    await context.addInitScript(
      ([key, theme]) => {
        try {
          window.localStorage.setItem(key, theme)
        } catch {
          /* storage blocked */
        }
      },
      [THEME_KEY, shot.theme],
    )
    const page = await context.newPage()
    page.on('console', (message) => {
      if (message.type() === 'error' || /hydrat/i.test(message.text())) {
        problems.push(`${shot.name} console.${message.type()}: ${message.text()}`)
      }
    })
    page.on('pageerror', (error) => problems.push(`${shot.name} pageerror: ${error.message}`))
    page.on('requestfailed', (request) => {
      const url = request.url()
      if (/\/_next\/image|\/brands\/|\/logo/.test(url)) {
        problems.push(`${shot.name} failed request: ${url} (${request.failure()?.errorText})`)
      }
    })
    page.on('response', (response) => {
      const url = response.url()
      if (response.status() >= 400 && /\/_next\/image|\/brands\/|\/logo/.test(url)) {
        problems.push(`${shot.name} HTTP ${response.status()}: ${url}`)
      }
    })

    const response = await page.goto(`${base}/${shot.locale}`, { waitUntil: 'networkidle', timeout: 90000 })
    if (!response || !response.ok()) problems.push(`${shot.name} HTTP ${response ? response.status() : 'no response'}`)

    // Give the theme script + hydration a beat, then assert the applied theme.
    await page.waitForTimeout(600)

    // Scroll through the page and decode every image so lazy loading cannot
    // leave empty tiles in the screenshot.
    await page.evaluate(async () => {
      for (const img of Array.from(document.images)) {
        img.loading = 'eager'
        img.src = img.src
      }
      const step = Math.round(window.innerHeight * 0.8)
      for (let y = 0; y < document.body.scrollHeight; y += step) {
        window.scrollTo(0, y)
        await new Promise((resolve) => setTimeout(resolve, 120))
      }
      window.scrollTo(0, 0)
      await Promise.all(
        Array.from(document.images).map((img) => img.decode().catch(() => undefined)),
      )
    })
    await page.waitForTimeout(700)

    const brokenImages = await page.evaluate(() =>
      Array.from(document.images)
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.currentSrc || img.src),
    )
    if (brokenImages.length) problems.push(`${shot.name} broken images: ${brokenImages.join(', ')}`)
    const brandImages = await page.evaluate(() =>
      Array.from(document.images)
        .filter((img) => /brands/.test(img.currentSrc || img.src))
        .map((img) => `${img.alt || '(no alt)'}:${img.naturalWidth}x${img.naturalHeight}`),
    )
    console.log(`  brand images loaded: ${brandImages.length}${brandImages.length ? ' -> ' + brandImages.join(', ') : ''}`)
    const state = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      colorScheme: document.documentElement.style.colorScheme,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      dir: document.documentElement.dir,
      lang: document.documentElement.lang,
    }))
    if (state.theme !== shot.theme) problems.push(`${shot.name} data-theme=${state.theme} (expected ${shot.theme})`)
    if (state.dir !== (shot.locale === 'ar' ? 'rtl' : 'ltr')) problems.push(`${shot.name} dir=${state.dir}`)
    console.log(
      `${shot.name}: theme=${state.theme} colorScheme=${state.colorScheme} bodyBg=${state.bodyBg} dir=${state.dir} lang=${state.lang}`,
    )

    const file = path.join(outDir, `${shot.name}.png`)
    await page.screenshot({ path: file, fullPage: true })
    console.log(`  saved ${file}`)
    await context.close()
  }
} finally {
  await browser.close()
}

const rows = shots
  .map(
    (shot) =>
      `<figure><img src="./${shot.name}.png" alt="${shot.name}" loading="lazy" /><figcaption>${shot.name}</figcaption></figure>`,
  )
  .join('\n')
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>Logo &amp; theme verification</title>
<style>
  body{font-family:system-ui,sans-serif;margin:24px;background:#111;color:#eee}
  h1{font-size:18px} p{color:#aaa;font-size:13px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
  figure{margin:0;background:#1b1b1b;border:1px solid #333;border-radius:10px;overflow:hidden}
  img{display:block;width:100%;height:auto}
  figcaption{padding:8px 10px;font-size:12px;color:#bbb}
  ul{font-size:13px;color:#ff9b9b}
</style></head>
<body>
  <h1>Logo &amp; theme verification — 1280 px, full page</h1>
  <p>Generated by scripts/logo-verify.mjs at ${new Date().toISOString()}</p>
  <div class="grid">${rows}</div>
  <h2>Console / network problems</h2>
  <ul>${problems.length ? problems.map((p) => `<li>${p.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'))}</li>`).join('') : '<li>none</li>'}</ul>
</body></html>`
const sheet = path.join(outDir, 'index.html')
await writeFile(sheet, html, 'utf8')

console.log(`\ncontact sheet: ${sheet}`)
if (problems.length) {
  console.log(`\nPROBLEMS (${problems.length}):`)
  for (const problem of problems) console.log(' - ' + problem)
  process.exitCode = 1
} else {
  console.log('\nNo console errors, page errors or failed logo requests detected.')
}
