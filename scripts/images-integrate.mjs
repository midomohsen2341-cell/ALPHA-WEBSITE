// Integrate the owner's product photos from `assets-source/products-raw` into
// `public/products/<slug>/<N>.<ext>`.
//
//   node scripts/images-integrate.mjs                 # dry run: prints the plan
//   node scripts/images-integrate.mjs --apply         # copies only missing files
//   node scripts/images-integrate.mjs --quality       # image dimensions/size flags
//   node scripts/images-integrate.mjs --sync-data     # rewrite images arrays in src/data/products.ts
//
// Rules:
//  * raw files are only ever read (never moved or deleted);
//  * a destination that already exists is never overwritten;
//  * file names with spaces/Unicode (an en dash in the ceiling-speaker name) are
//    matched by a normalised key, so nothing is typed by hand.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RAW_DIR = path.join(ROOT, 'assets-source', 'products-raw')
const PUBLIC_PRODUCTS = path.join(ROOT, 'public', 'products')
const PRODUCTS_TS = path.join(ROOT, 'src', 'data', 'products.ts')

const APPLY = process.argv.includes('--apply')
const QUALITY = process.argv.includes('--quality')
const SYNC_DATA = process.argv.includes('--sync-data')

/**
 * The owner's file -> product mapping. `key` is the normalised raw stem
 * (lowercase, dash variants collapsed, whitespace squeezed) and is intentional:
 * the source names contain spaces and an en dash.
 */
const MAPPING = [
  { slug: 'ip-bullet-camera-8mp', key: 'hikvisioncam_out_ipds-2cd1083g0-i_4mm_8mmp_1', index: 1, ext: '.webp' },
  { slug: 'nvr-8-channel-2tb', key: 'nvr-8-channel-2tb', index: 1 },
  { slug: 'gigabit-switch-24-port', key: 'gigabit-switch-24-port', index: 1 },
  { slug: 'ceiling-access-point', key: 'ceiling-access-point', index: 1 },
  { slug: 'wireless-router-wifi6', key: 'wireless-router-wifi6', index: 1 },
  { slug: 'cat6-cable-box-305m', key: 'cat6-cable-box-305m 1.0', index: 1 },
  { slug: 'video-intercom-7-inch', key: 'video-intercom-7-inch hikvision', index: 1 },
  { slug: 'touch-pos-terminal-15', key: 'touch-pos-terminal', index: 1 },
  { slug: 'touch-pos-terminal-15', key: 'touch-pos-terminal 1.1', index: 2 },
  { slug: 'touch-pos-terminal-15', key: 'touch-pos-terminal 1.2', index: 3 },
  { slug: 'thermal-receipt-printer-80mm', key: 'thermal-receipt-printer-80mm rongta 1.0', index: 1 },
  { slug: 'thermal-receipt-printer-80mm', key: 'thermal-receipt-printer-80mm x-printer', index: 2 },
  { slug: 'thermal-receipt-printer-80mm', key: 'thermal-receipt-printer-80mm rp-326', index: 3 },
  { slug: 'handheld-barcode-scanner-2d', key: 'handheld-barcode-scanner-2d datalogic', index: 1 },
  { slug: 'handheld-barcode-scanner-2d', key: 'handheld-barcode-scanner-2d syble', index: 2 },
  { slug: 'handheld-barcode-scanner-2d', key: 'handheld-barcode-scanner-2d datalogic 1.1', index: 3 },
  { slug: 'cash-drawer-heavy-duty', key: 'cash-drawer-heavy-duty 1.0', index: 1 },
  { slug: 'cash-drawer-heavy-duty', key: 'cash-drawer-heavy-duty 1.1', index: 2 },
  { slug: 'face-attendance-terminal', key: 'face-attendance-terminal k14 zkteco', index: 1 },
  { slug: 'face-attendance-terminal', key: 'face-attendance-terminal k40 zk', index: 2 },
  { slug: 'face-attendance-terminal', key: 'face-attendance-terminal k14pro zkteco', index: 3 },
  { slug: 'fingerprint-attendance-terminal', key: 'fingerprint-attendance-terminal lx50 zk', index: 1 },
  { slug: 'time-card-pack-50', key: 'time-card-pack ic card', index: 1 },
  { slug: 'access-control-reader', key: 'access control hikvision k1t341cm', index: 1 },
  { slug: 'access-control-reader', key: 'access control hikvision k1t805mbfwx', index: 2 },
  { slug: 'ceiling-speaker-pair', key: '15w ceiling speaker silver 100v sr ce815', index: 1 },
  { slug: 'ceiling-speaker-pair', key: '6w ceiling speaker silver sr cv66 - 100v', index: 2 },
  { slug: 'ceiling-speaker-pair', key: 'silver z348 12w ceiling speaker', index: 3 },
  { slug: 'paging-amplifier-60w', key: 'paging-amplifier-60w z60h', index: 1 },
  { slug: 'paging-amplifier-60w', key: 'paging-amplifier-100w sliver z50a', index: 2 },
  { slug: 'pbx-extension-module', key: 'lan pabx hybrid 32 extension telephone', index: 1 },
  { slug: 'pbx-extension-module', key: 'pabx 4 line 16 extension telephone system', index: 2 },
  { slug: 'ups-1500va', key: 'apc by schneider electric, ups-apc-sc-1500va', index: 1 },
  { slug: 'ups-6kva-online', key: 'apc easy ups on-line srv 6000va 230v', index: 1 },
  { slug: 'power-supply-24v-5a', key: 'power supply 24v-5a (120w)', index: 1 },
]

/** Lowercase, collapse dash variants (en/em/minus) to "-", squeeze whitespace. */
function normalize(value) {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

function stem(fileName) {
  return normalize(fileName).replace(/\.[a-z0-9]+$/, '')
}

function listRaw() {
  return fs
    .readdirSync(RAW_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const full = path.join(RAW_DIR, entry.name)
      const stat = fs.statSync(full)
      return { name: entry.name, full, size: stat.size, key: stem(entry.name), ext: path.extname(entry.name).toLowerCase() }
    })
}

function listDest(slug) {
  const dir = path.join(PUBLIC_PRODUCTS, slug)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((name) => !name.startsWith('.'))
    .sort((a, b) => Number(a.split('.')[0]) - Number(b.split('.')[0]))
}

const raw = listRaw()
const byKey = new Map(raw.map((file) => [file.key, file]))

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------
const rows = MAPPING.map((entry) => {
  const source = byKey.get(normalize(entry.key))
  const ext = entry.ext ?? source?.ext ?? '.jpg'
  const destName = `${entry.index}${ext}`
  const destPath = path.join(PUBLIC_PRODUCTS, entry.slug, destName)
  let status
  if (!source) status = 'MISSING RAW'
  else if (fs.existsSync(destPath)) status = 'ALREADY THERE'
  else status = APPLY ? 'COPIED' : 'WOULD COPY'
  return { ...entry, source, destName, destPath, status }
})

if (APPLY) {
  for (const row of rows) {
    if (row.status !== 'WOULD COPY' && row.status !== 'COPIED') continue
    const dir = path.dirname(row.destPath)
    fs.mkdirSync(dir, { recursive: true })
    if (fs.existsSync(row.destPath)) {
      row.status = 'ALREADY THERE'
      continue
    }
    fs.copyFileSync(row.source.full, row.destPath, fs.constants.COPYFILE_EXCL)
    row.status = 'COPIED'
  }
}

const usedKeys = new Set(rows.filter((row) => row.source).map((row) => row.source.key))
const unmapped = raw.filter((file) => !usedKeys.has(file.key))

const width = Math.max(...rows.map((row) => row.slug.length), 10)
console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} — ${rows.length} mapping rows, ${raw.length} raw files\n`)
for (const row of rows) {
  const source = row.source ? row.source.name : '(not found)'
  console.log(`${row.status.padEnd(13)} ${row.slug.padEnd(width)}  ${row.destName.padEnd(9)} <- ${source}`)
}

console.log(`\nSummary: ${rows.filter((r) => r.status === 'COPIED').length} copied, ${rows.filter((r) => r.status === 'ALREADY THERE').length} already there, ${rows.filter((r) => r.status === 'MISSING RAW').length} missing raw`)
if (unmapped.length) {
  console.log(`\nUnmapped raw files (${unmapped.length}) — left untouched:`)
  for (const file of unmapped) console.log(`  ${(file.size / 1024).toFixed(0).padStart(5)} KB  ${file.name}`)
}

// ---------------------------------------------------------------------------
// Data sync: make each `images` array match what is on disk
// ---------------------------------------------------------------------------
if (SYNC_DATA) {
  const slugs = fs
    .readdirSync(PUBLIC_PRODUCTS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'placeholder')
    .map((entry) => entry.name)

  let source = fs.readFileSync(PRODUCTS_TS, 'utf8')
  const changed = []
  for (const slug of slugs) {
    const files = listDest(slug)
    const array = `[${files.map((file) => `'/public/products/${slug}/${file}'`).join(', ')}]`
    const line = `images: ${array},`
    const blockRe = new RegExp(`(slug: '${slug}',[\\s\\S]*?\\n    )images: \\[[^\\]]*\\],`)
    const match = source.match(blockRe)
    if (!match) {
      console.log(`SYNC-DATA: no block found for ${slug}`)
      continue
    }
    const current = match[0].slice(match[0].lastIndexOf('\n    ') + 5)
    if (current === line) continue
    changed.push({ slug, from: current.trim(), to: line })
    source = source.replace(blockRe, `$1${line}`)
  }
  if (changed.length) {
    fs.writeFileSync(PRODUCTS_TS, source)
    console.log(`\nSYNC-DATA: rewrote ${changed.length} images array(s)`)
    for (const item of changed) console.log(`  ${item.slug}\n    was: ${item.from}\n    now: ${item.to}`)
  } else {
    console.log('\nSYNC-DATA: every images array already matches the disk')
  }
}

// ---------------------------------------------------------------------------
// Quality report
// ---------------------------------------------------------------------------
if (QUALITY) {
  const sharp = (await import('sharp')).default
  console.log('\nQuality check (no files are altered)\n')
  console.log(`${'destination'.padEnd(52)} ${'px'.padEnd(12)} ${'KB'.padEnd(6)} ratio  flags`)
  for (const row of rows) {
    if (!fs.existsSync(row.destPath)) continue
    const file = row.destPath
    const meta = await sharp(file).metadata()
    const size = fs.statSync(file).size
    const { width: w, height: h } = meta
    const short = Math.min(w, h)
    const ratio = h ? w / h : 0
    const flags = []
    if (short < 600) flags.push('SMALL')
    if (size > 1.5 * 1024 * 1024) flags.push('LARGE')
    if (Math.abs(ratio - 1) > 0.02) flags.push(`NON-SQUARE ${ratio.toFixed(2)}`)
    const relative = path.relative(PUBLIC_PRODUCTS, file).replace(/\\/g, '/')
    console.log(
      `${relative.padEnd(52)} ${`${w}x${h}`.padEnd(12)} ${(size / 1024).toFixed(0).padEnd(6)} ${ratio.toFixed(2)}   ${flags.join(' ') || 'ok'}`,
    )
  }
}
