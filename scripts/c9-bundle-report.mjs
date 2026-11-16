/**
 * Client bundle report, measured the way the browser pays for it.
 *
 *   node scripts/c9-bundle-report.mjs --base http://localhost:4887
 *
 * Next 16 no longer lists per-route files in `build-manifest.json` (the app
 * router entry is empty), so this loads a few representative routes and sums the
 * JavaScript actually transferred, which is the number that affects users.
 * Writes assets-source/generated/c9/bundle.json.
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
  ['blog-post', '/en/blog'],
  ['checkout', '/en/checkout'],
]

let browser
try {
  browser = await chromium.launch()
} catch {
  browser = await chromium.launch({ channel: 'msedge' })
}
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const results = []

for (const [name, path] of routes) {
  const page = await context.newPage()
  const js = new Map()
  page.on('response', async (response) => {
    const url = response.url()
    if (!url.endsWith('.js')) return
    try {
      const buffer = await response.body()
      js.set(url, buffer.length)
    } catch {
      /* response body already discarded */
    }
  })
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
  const total = [...js.values()].reduce((sum, bytes) => sum + bytes, 0)
  const largest = [...js.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  results.push({
    name,
    path,
    jsFiles: js.size,
    jsKB: Number((total / 1024).toFixed(1)),
    largest: largest.map(([url, bytes]) => ({ file: url.replace(BASE, ''), kb: Number((bytes / 1024).toFixed(1)) })),
  })
  await page.close()
}

await browser.close()

fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(`${OUT}/bundle.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2))

console.log('route       files   JS transferred   largest chunk')
for (const row of results) {
  console.log(
    `${row.name.padEnd(11)} ${String(row.jsFiles).padStart(5)}   ${String(row.jsKB).padStart(10)} KB   ${row.largest[0]?.file ?? '-'} (${row.largest[0]?.kb ?? 0} KB)`,
  )
}
console.log('\nheaviest individual chunks across those routes:')
const seen = new Map()
for (const row of results) for (const chunk of row.largest) seen.set(chunk.file, chunk.kb)
for (const [file, kb] of [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
  console.log(`  ${file.padEnd(52)} ${kb} KB`)
}
console.log(`\nreport: ${OUT}/bundle.json`)
