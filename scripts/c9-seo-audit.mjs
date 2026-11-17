/**
 * SEO audit: crawl the sitemap and check every URL's head.
 *
 *   node scripts/c9-seo-audit.mjs --base http://localhost:4887
 *
 * Reports: duplicate titles, missing/duplicate descriptions, canonical
 * mismatches, missing hreflang (en/ar/x-default), missing Open Graph/Twitter,
 * and JSON-LD that fails JSON.parse or lacks an @type.
 * Writes assets-source/generated/c9/seo-audit.json.
 */
import fs from 'node:fs'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const BASE = arg('base', 'http://localhost:4887').replace(/\/+$/, '')
const OUT = 'assets-source/generated/c9'

const decode = (value) =>
  value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')

const pick = (html, re) => {
  const match = html.match(re)
  return match ? decode(match[1].trim()) : null
}

const sitemapXml = await (await fetch(`${BASE}/sitemap.xml`)).text()
const urls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])

const rows = []
for (const url of urls) {
  const path = url.replace(/^https?:\/\/[^/]+/, '')
  const response = await fetch(`${BASE}${path}`, { redirect: 'follow' })
  const html = await response.text()

  const title = pick(html, /<title>([^<]*)<\/title>/)
  const description = pick(html, /<meta name="description" content="([^"]*)"/)
  const canonical = pick(html, /<link rel="canonical" href="([^"]*)"/)
  // Next emits `hrefLang` (camelCase); match the attribute case-insensitively.
  const hreflang = Object.fromEntries(
    [...html.matchAll(/<link[^>]*rel="alternate"[^>]*hreflang="([^"]+)"[^>]*href="([^"]+)"/gi)].map((m) => [m[1], m[2]]),
  )
  const og = {
    title: pick(html, /<meta property="og:title" content="([^"]*)"/),
    description: pick(html, /<meta property="og:description" content="([^"]*)"/),
    image: pick(html, /<meta property="og:image" content="([^"]*)"/),
    url: pick(html, /<meta property="og:url" content="([^"]*)"/),
  }
  const twitter = {
    card: pick(html, /<meta name="twitter:card" content="([^"]*)"/),
    title: pick(html, /<meta name="twitter:title" content="([^"]*)"/),
    image: pick(html, /<meta name="twitter:image" content="([^"]*)"/),
  }

  const blocks = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1])
  const structured = []
  const jsonLdErrors = []
  for (const raw of blocks) {
    try {
      const parsed = JSON.parse(raw)
      const items = Array.isArray(parsed) ? parsed : [parsed]
      for (const item of items) structured.push(item['@type'] ?? '(no @type)')
    } catch (error) {
      jsonLdErrors.push(String(error.message).slice(0, 80))
    }
  }

  rows.push({
    path,
    status: response.status,
    title,
    description,
    canonical,
    canonicalPath: canonical ? canonical.replace(/^https?:\/\/[^/]+/, '') : null,
    hreflang,
    og,
    twitter,
    structured,
    jsonLdErrors,
  })
}

const countBy = (list) => list.reduce((acc, value) => ({ ...acc, [value]: (acc[value] ?? 0) + 1 }), {})
const titleCounts = countBy(rows.map((row) => row.title ?? '(none)'))
const descriptionCounts = countBy(rows.map((row) => row.description ?? '(none)'))

const duplicates = Object.entries(titleCounts).filter(([, n]) => n > 1)
const duplicateDescriptions = Object.entries(descriptionCounts).filter(([, n]) => n > 1)
// The social card must describe the page, not the whole site: a page that
// declares only a title used to inherit the layout's card, so fourteen pages
// per locale shared one og:title. Both signals are reported now.
const ogTitleCounts = countBy(rows.map((row) => row.og.title ?? '(none)'))
const duplicateOgTitles = Object.entries(ogTitleCounts).filter(([, n]) => n > 1)
const problems = []
for (const row of rows) {
  if (row.status !== 200) problems.push(`${row.path}: HTTP ${row.status}`)
  if (!row.title) problems.push(`${row.path}: missing title`)
  if (!row.description) problems.push(`${row.path}: missing description`)
  if (row.canonicalPath !== row.path) problems.push(`${row.path}: canonical is ${row.canonicalPath}`)
  for (const lang of ['en', 'ar', 'x-default']) {
    if (!row.hreflang[lang]) problems.push(`${row.path}: missing hreflang ${lang}`)
  }
  if (!row.og.image) problems.push(`${row.path}: missing og:image`)
  if (!row.twitter.card) problems.push(`${row.path}: missing twitter:card`)
  // `title` carries the layout template suffix, so the card title is a prefix.
  if (row.og.title && row.title && !row.title.startsWith(row.og.title)) {
    problems.push(`${row.path}: og:title "${row.og.title}" does not match the page title`)
  }
  if (row.og.title && row.og.title !== row.title && ogTitleCounts[row.og.title] > 1) {
    problems.push(`${row.path}: og:title shared with ${ogTitleCounts[row.og.title] - 1} other page(s)`)
  }
  if (row.jsonLdErrors.length) problems.push(`${row.path}: JSON-LD parse error ${row.jsonLdErrors[0]}`)
}

fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(`${OUT}/seo-audit.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), rows, problems }, null, 2))

console.log(`sitemap URLs: ${urls.length}`)
console.log(`per-locale: ${JSON.stringify({ en: rows.filter((r) => r.path.startsWith('/en')).length, ar: rows.filter((r) => r.path.startsWith('/ar')).length })}`)
console.log(`duplicate titles: ${duplicates.length ? JSON.stringify(duplicates) : 'none'}`)
console.log(`duplicate descriptions: ${duplicateDescriptions.length ? JSON.stringify(duplicateDescriptions) : 'none'}`)
console.log(`duplicate og:titles: ${duplicateOgTitles.length ? JSON.stringify(duplicateOgTitles) : 'none'}`)
console.log(`structured data types seen: ${JSON.stringify(countBy(rows.flatMap((r) => r.structured)))}`)
console.log(`problems (${problems.length}):`)
for (const problem of problems.slice(0, 25)) console.log('  -', problem)
console.log(`report: ${OUT}/seo-audit.json`)
