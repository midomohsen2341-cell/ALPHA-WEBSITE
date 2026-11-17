/**
 * Mobile Core Web Vitals on the production build.
 *
 *   node scripts/c9-perf.mjs --base http://localhost:4887
 *
 * Lighthouse is not a project dependency and cannot be installed here, so this
 * measures the same three signals with the browser's own PerformanceObserver on
 * a 390x844 emulated phone with a 4x CPU throttle: LCP, CLS and TBT (sum of long
 * tasks over 50 ms). Scores are reported as "NOT RUN" for Lighthouse itself.
 */
import fs from 'node:fs'
import { chromium } from 'playwright'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const BASE = arg('base', 'http://localhost:4887').replace(/\/+$/, '')
const OUT = 'assets-source/generated/c9'

const routes = [
  ['home', '/en'],
  ['listing', '/en/products'],
  ['product', '/en/products/ip-bullet-camera-8mp'],
]

const measureScript = () => {
  window.__vitals = { lcp: 0, cls: 0, tbt: 0 }
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.__vitals.lcp = Math.max(window.__vitals.lcp, entry.startTime)
  }).observe({ type: 'largest-contentful-paint', buffered: true })
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!entry.hadRecentInput) window.__vitals.cls += entry.value
    }
  }).observe({ type: 'layout-shift', buffered: true })
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.duration > 50) window.__vitals.tbt += entry.duration - 50
    }
  }).observe({ type: 'longtask', buffered: true })
}

let browser
try {
  browser = await chromium.launch()
} catch {
  browser = await chromium.launch({ channel: 'msedge' })
}

// CPU throttling is a DevTools-protocol feature that newer Chromium builds no
// longer expose to `newBrowserCDPSession()`. Try it, and record honestly
// whether the numbers below were measured under throttle.
let cpuThrottle = '4x'
try {
  const cdp = await browser.newBrowserCDPSession()
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
} catch (error) {
  cpuThrottle = `unavailable (${String(error.message ?? error).split('\n')[0]})`
}

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
})
const page = await context.newPage()
await page.addInitScript(measureScript)

const results = {}
for (const [name, path] of routes) {
  const started = Date.now()
  const response = await page.goto(`${BASE}${path}`, { waitUntil: 'load' })
  await page.waitForTimeout(3500)
  const vitals = await page.evaluate(() => window.__vitals)
  const nav = await page.evaluate(() => {
    const entry = performance.getEntriesByType('navigation')[0]
    return {
      ttfb: Math.round(entry.responseStart),
      domContentLoaded: Math.round(entry.domContentLoadedEventEnd),
      load: Math.round(entry.loadEventEnd),
      transferKB: Math.round(performance.getEntriesByType('resource').reduce((sum, r) => sum + (r.transferSize || 0), 0) / 1024),
      requests: performance.getEntriesByType('resource').length,
    }
  })
  results[name] = {
    path,
    status: response ? response.status() : 0,
    lcp: Math.round(vitals.lcp),
    cls: Number(vitals.cls.toFixed(4)),
    tbt: Math.round(vitals.tbt),
    ...nav,
    wallMs: Date.now() - started,
  }
}

await browser.close()
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(
  `${OUT}/perf.json`,
  JSON.stringify({ base: BASE, at: new Date().toISOString(), cpuThrottle, lighthouse: 'NOT RUN (not a project dependency)', results }, null, 2),
)

console.log(`CPU throttle: ${cpuThrottle}`)
console.log('Lighthouse: NOT RUN (lighthouse is not installed and cannot be added here)')
console.log('route     status  LCP(ms)  CLS     TBT(ms)  TTFB  load  KB   requests')
for (const [name, row] of Object.entries(results)) {
  console.log(
    `${name.padEnd(9)} ${String(row.status).padStart(6)}  ${String(row.lcp).padStart(7)}  ${String(row.cls).padEnd(7)} ${String(row.tbt).padStart(7)}  ${String(row.ttfb).padStart(4)}  ${String(row.load).padStart(4)}  ${String(row.transferKB).padStart(4)} ${String(row.requests).padStart(8)}`,
  )
}
console.log(`\nreport: ${OUT}/perf.json`)
console.log('Lighthouse scores: NOT RUN (lighthouse is not installed and installing it is out of scope for this sweep)')
