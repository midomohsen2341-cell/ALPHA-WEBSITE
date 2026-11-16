#!/usr/bin/env node
/**
 * Builds assets-source/generated/contact-sheet.html from the shots + axe results
 * produced by scripts/audit-shots.mjs.
 *
 * Header crops are embedded at their natural pixel size (100%, never scaled) so
 * the logo can be judged without zooming.
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const GEN = path.join(ROOT, 'assets-source', 'generated')
const SHOTS = path.join(GEN, 'shots')
const resultsPath = path.join(GEN, 'audit-results.json')

/**
 * Fallback when the axe pass did not finish: rebuild the sheet from the PNGs
 * that are on disk instead of failing. Header crops and thumbnails are the part
 * of this page that must always be present.
 */
function fromShots() {
  const shots = fs.existsSync(SHOTS) ? fs.readdirSync(SHOTS) : []
  const headerRe = /^header-(en|ar)-(light|dark)-(\d+)\.png$/
  const pageRe = /^page-(.+)-(light|dark)-1280\.png$/
  return {
    headers: shots
      .map((file) => file.match(headerRe))
      .filter(Boolean)
      .map((m) => ({ name: m[0], locale: m[1], theme: m[2], width: Number(m[3]) }))
      .sort((a, b) => (a.locale === b.locale ? a.width - b.width || a.theme.localeCompare(b.theme) : a.locale.localeCompare(b.locale))),
    pages: shots
      .map((file) => file.match(pageRe))
      .filter(Boolean)
      .map((m) => ({ name: m[1], theme: m[2], url: '', finalUrl: '', status: null, file: m[0] })),
    layout: [],
    axe: [],
    errors: ['audit-results.json missing: header-fit and axe tables are empty for this build of the sheet, thumbnails come straight from the PNGs.'],
  }
}

const results = fs.existsSync(resultsPath)
  ? JSON.parse(fs.readFileSync(resultsPath, 'utf8'))
  : fromShots()

const esc = (value) => String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const headerOrder = [
  ['en', 'light', 1280], ['en', 'dark', 1280], ['ar', 'light', 1280], ['ar', 'dark', 1280],
  ['en', 'light', 375], ['en', 'dark', 375], ['ar', 'light', 375], ['ar', 'dark', 375],
]

const headerBlocks = headerOrder
  .map(([locale, theme, width]) => {
    const file = `header-${locale}-${theme}-${width}.png`
    if (!fs.existsSync(path.join(SHOTS, file))) return ''
    return `<figure class="crop">
  <figcaption>/${locale} · ${theme} · ${width}px viewport · crop 1:1 (no scaling)</figcaption>
  <div class="cropbox"><img src="shots/${file}" width="${width}" alt="Header ${locale} ${theme} ${width}"></div>
</figure>`
  })
  .join('\n')

const pageBlocks = results.pages
  .map((page) => {
    const exists = fs.existsSync(path.join(SHOTS, page.file))
    return `<figure class="shot">
  <figcaption><strong>${esc(page.name)}</strong> · ${esc(page.theme)} · ${esc(page.status)} · ${esc(page.url)}${
      page.finalUrl && page.finalUrl.replace('http://localhost:4886', '') !== page.url ? ` → ${esc(page.finalUrl.replace('http://localhost:4886', ''))}` : ''
    }</figcaption>
  ${exists ? `<img src="shots/${page.file}" alt="${esc(page.name)} ${esc(page.theme)}" loading="lazy">` : '<p class="missing">screenshot missing</p>'}
</figure>`
  })
  .join('\n')

const layoutRows = results.layout
  .map((row) => {
    const overflow = row.rowScrollWidth && row.rowClientWidth ? row.rowScrollWidth - row.rowClientWidth : 0
    return `<tr>
  <td>${esc(row.label)}</td>
  <td>${esc(row.theme)}</td>
  <td>${row.logo ? Math.round(row.logo.height) : '—'}</td>
  <td>${row.logo ? Math.round(row.logo.width) : '—'}</td>
  <td>${row.logoAttr ? esc(`${row.logoAttr.w}×${row.logoAttr.h}`) : '—'}</td>
  <td>${row.nav ? Math.round(row.nav.width) : '—'}</td>
  <td>${row.actions ? Math.round(row.actions.width) : '—'}</td>
  <td class="${overflow > 1 ? 'bad' : 'good'}">${overflow > 1 ? `overflows by ${overflow}px` : 'fits'}</td>
  <td>${esc(row.themeButtons)}</td>
</tr>`
  })
  .join('\n')

const axeRows = results.axe
  .map((row) => {
    if (!row.violations.length) return `<tr><td>${esc(row.page)}</td><td class="good">0</td><td>—</td></tr>`
    return row.violations
      .map(
        (v) => `<tr><td>${esc(row.page)}</td><td class="bad">${esc(v.impact)}</td><td><code>${esc(v.id)}</code> ×${v.nodes} — ${esc(v.help)}${
          v.target ? ` <span class="t">${esc(v.target)}</span>` : ''
        }</td></tr>`,
      )
      .join('\n')
  })
  .join('\n')

const totalViolations = results.axe.reduce((sum, row) => sum + row.violations.length, 0)

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Alpha Solutions — Part 4 contact sheet</title>
<style>
  :root { color-scheme: light; --ink:#0a0a0a; --soft:#555; --line:#e6e4ef; --brand:#1a00a8; }
  * { box-sizing: border-box; }
  body { margin:0; padding:32px; background:#f6f6f9; color:var(--ink); font:15px/1.55 -apple-system,'Segoe UI',Roboto,sans-serif; }
  h1 { font-size:24px; margin:0 0 4px; }
  h2 { font-size:18px; margin:36px 0 12px; padding-bottom:8px; border-bottom:2px solid var(--brand); }
  p.lead { color:var(--soft); margin:0 0 24px; }
  .crop { margin:0 0 18px; }
  .crop figcaption { font-size:12px; color:var(--soft); margin-bottom:6px; }
  .cropbox { overflow-x:auto; background:#fff; border:1px solid var(--line); border-radius:8px; padding:0; }
  .crop img { display:block; height:auto; image-rendering:auto; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(320px,1fr)); gap:18px; }
  .shot { margin:0; background:#fff; border:1px solid var(--line); border-radius:10px; overflow:hidden; }
  .shot figcaption { font-size:11px; color:var(--soft); padding:8px 10px; border-bottom:1px solid var(--line); }
  .shot img { display:block; width:100%; height:auto; }
  .missing { padding:16px; color:#b00; font-size:12px; }
  table { border-collapse:collapse; width:100%; background:#fff; border:1px solid var(--line); font-size:13px; }
  th,td { text-align:left; padding:7px 10px; border-bottom:1px solid var(--line); vertical-align:top; }
  th { background:#f0f0f5; font-size:12px; text-transform:uppercase; letter-spacing:.04em; }
  td.good { color:#0a7a34; font-weight:600; }
  td.bad { color:#b00020; font-weight:600; }
  code { font-size:12px; }
  .t { color:var(--soft); font-size:11px; }
  .note { background:#fff; border:1px solid var(--line); border-radius:10px; padding:14px 16px; font-size:13px; color:var(--soft); }
</style>
</head>
<body>
<h1>Alpha Solutions — Part 4 contact sheet</h1>
<p class="lead">Generated ${new Date().toISOString()} from ${esc(results.pages.length)} route screenshots, ${esc(results.headers.length)} header crops${results.axe.length ? ` and axe-core runs on ${esc(results.axe.length)} pages` : ''}.
Screenshots are 1× device scale; header crops are inserted at natural size, never downscaled.</p>

<h2>Header at 100% — /en and /ar, light and dark, 1280px and 375px</h2>
${headerBlocks || '<p class="note">No header crops found.</p>'}

<h2>Header fit — 1024 / 1280 / 1536 (both locales)</h2>
<table>
<thead><tr><th>Page / viewport</th><th>Resolved theme</th><th>Logo height</th><th>Logo width</th><th>width×height attrs</th><th>Nav width</th><th>Actions width</th><th>Row overflow</th><th>Theme buttons</th></tr></thead>
<tbody>
${layoutRows || '<tr><td colspan="9">no data</td></tr>'}
</tbody>
</table>

<h2>Pages</h2>
<div class="grid">
${pageBlocks}
</div>

<h2>axe-core (WCAG 2.0/2.1 A + AA) — ${totalViolations} violation type(s)</h2>
<table>
<thead><tr><th>Page</th><th>Impact</th><th>Rule and first target</th></tr></thead>
<tbody>
${axeRows || '<tr><td colspan="3">no data</td></tr>'}
</tbody>
</table>

<h2>Errors</h2>
${results.errors.length ? `<ul>${results.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : '<p class="note">None.</p>'}
</body>
</html>
`

fs.writeFileSync(path.join(GEN, 'contact-sheet.html'), html)
console.log('contact sheet:', path.relative(ROOT, path.join(GEN, 'contact-sheet.html')), fs.statSync(path.join(GEN, 'contact-sheet.html')).size, 'bytes')
