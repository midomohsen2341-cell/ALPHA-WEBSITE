/**
 * Read-only catalogue audit (anon key only, RLS applies).
 *
 *   node scripts/catalog-audit-db.mjs
 *
 * Compares the DATABASE rows with the bundled catalogue in src/data/products.ts
 * and prints membership / status / photo facts. Writes JSON to
 * assets-source/generated/catalog-check/db.json.
 *
 * Never prints key values: the env loader reports only which names exist.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

function loadEnv(file) {
  const out = {}
  if (!fs.existsSync(file)) return out
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq < 0) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    out[key] = value
  }
  return out
}

const env = { ...loadEnv('.env.local'), ...process.env }
const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim()
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()

console.log('env keys present:', {
  NEXT_PUBLIC_SUPABASE_URL: Boolean(url),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: Boolean(anonKey),
  SUPABASE_SERVICE_ROLE_KEY_used: false,
})
if (!url || !anonKey) {
  console.error('Missing public Supabase env; cannot audit the database.')
  process.exit(1)
}

/** Bundled catalogue facts, read from the TS source (no TS loader needed). */
function bundledProducts() {
  const source = fs.readFileSync('src/data/products.ts', 'utf8')
  // Stop at the `]` that closes the array: the comments after it talk ABOUT
  // `status: 'draft'` and used to be read as a fifth draft row.
  const start = source.indexOf('const catalogProducts')
  const arrayEnd = source.indexOf('\n]', start)
  const sliceEnd = arrayEnd > start ? arrayEnd : source.indexOf('export const products')
  const body = source
    .slice(start, sliceEnd)
    // Drop block comments so a documented `status: 'draft'` is never parsed as data.
    .replace(/\/\*[\s\S]*?\*\//g, '')
  const rows = []
  for (const block of body.split(/\n  \{\n/).slice(1)) {
    const slug = block.match(/slug:\s*'([^']+)'/)?.[1]
    if (!slug) continue
    rows.push({
      slug,
      status: block.match(/status:\s*'([^']+)'/)?.[1] ?? 'published',
      category: block.match(/category:\s*'([^']+)'/)?.[1] ?? null,
      subcategory: block.match(/subcategory:\s*'([^']+)'/)?.[1] ?? null,
      brand: block.match(/brand:\s*'([^']+)'/)?.[1] ?? null,
      isSample: /isSample:\s*true/.test(block),
    })
  }
  return rows
}

const bundled = bundledProducts()
const client = createClient(url, anonKey, { auth: { persistSession: false } })

const { data: products, error: productsError } = await client
  .from('products')
  .select(
    'slug,status,images,stock,price,is_featured,is_new,created_at,category:categories!products_category_id_fkey(slug,parent_id),subcategory:categories!products_subcategory_id_fkey(slug)',
  )
  .order('slug')

if (productsError) {
  console.error('products read failed:', productsError.message)
  process.exit(1)
}

const { data: categories, error: categoriesError } = await client
  .from('categories')
  .select('slug,parent_id,sort_order,is_active,name')
  .order('sort_order')

if (categoriesError) {
  console.error('categories read failed:', categoriesError.message)
  process.exit(1)
}

const rel = (value) => (Array.isArray(value) ? value[0] : value)?.slug ?? null
const dbRows = (products ?? []).map((row) => ({
  slug: row.slug,
  status: row.status,
  category: rel(row.category),
  subcategory: rel(row.subcategory),
  images: Array.isArray(row.images) ? row.images : [],
  stock: row.stock,
  price: Number(row.price),
  isFeatured: row.is_featured,
  isNew: row.is_new,
  createdAt: row.created_at,
}))
const dbBySlug = new Map(dbRows.map((row) => [row.slug, row]))
const bundledBySlug = new Map(bundled.map((row) => [row.slug, row]))

const mismatches = []
for (const code of bundled) {
  const db = dbBySlug.get(code.slug)
  if (!db) {
    mismatches.push({ slug: code.slug, kind: 'missing-in-db-read', code: { category: code.category, subcategory: code.subcategory } })
    continue
  }
  if (db.category !== code.category) {
    mismatches.push({ slug: code.slug, kind: 'category', code: code.category, db: db.category })
  }
  if (db.subcategory !== code.subcategory) {
    mismatches.push({ slug: code.slug, kind: 'subcategory', code: code.subcategory, db: db.subcategory })
  }
}
for (const db of dbRows) {
  if (!bundledBySlug.has(db.slug)) mismatches.push({ slug: db.slug, kind: 'extra-in-db', db: db.category })
}

const outDir = 'assets-source/generated/catalog-check'
fs.mkdirSync(outDir, { recursive: true })
const report = {
  at: new Date().toISOString(),
  counts: { bundled: bundled.length, dbVisibleToAnon: dbRows.length, categories: categories?.length ?? 0 },
  products: dbRows,
  categories: categories ?? [],
  bundled,
  mismatches,
}
fs.writeFileSync(path.join(outDir, 'db.json'), JSON.stringify(report, null, 2))

console.log(`\nbundled=${bundled.length}  db(anon-visible)=${dbRows.length}  categories=${categories?.length ?? 0}`)
console.log('\nslug                              db status   category/subcategory                      images stock  feat new')
for (const row of dbRows) {
  console.log(
    `${row.slug.padEnd(32)} ${(row.status ?? '').padEnd(10)} ${`${row.category ?? '-'} / ${row.subcategory ?? '-'}`.padEnd(40)} ${String(row.images.length).padStart(6)} ${String(row.stock).padStart(5)}  ${row.isFeatured ? 'Y' : '-'}    ${row.isNew ? 'Y' : '-'}`,
  )
}
const hiddenFromAnon = bundled.filter((row) => !dbBySlug.has(row.slug)).map((row) => `${row.slug} (${row.status})`)
console.log('\nnot readable through the anon key (RLS hides non-published rows):', hiddenFromAnon.length ? hiddenFromAnon.join(', ') : 'none')

console.log('\ncategory            parent  sort  active  db-count')
for (const cat of categories ?? []) {
  const count = dbRows.filter((row) => row.category === cat.slug).length
  console.log(
    `${cat.slug.padEnd(19)} ${String(cat.parent_id ?? 'main').padEnd(7)} ${String(cat.sort_order).padStart(4)}  ${String(cat.is_active).padStart(6)}  ${String(count).padStart(8)}`,
  )
}

const publishedImageLess = dbRows.filter((row) => row.status === 'published' && row.images.length === 0)
console.log('\npublished rows with an empty images array:', publishedImageLess.length ? publishedImageLess.map((r) => r.slug).join(', ') : 'none')
const placeholders = dbRows.filter((row) => row.images.some((img) => String(img).includes('placeholder')))
console.log('published rows holding the placeholder path:', placeholders.length ? placeholders.map((r) => r.slug).join(', ') : 'none')

console.log('\nmismatches (code vs database):', mismatches.length)
for (const m of mismatches) console.log(' ', JSON.stringify(m))
console.log(`\nreport: ${outDir}/db.json`)

// Drift that matters. A bundled row absent from the anon read is expected when
// the row is a draft, because RLS hides non-published rows; anything else means
// the code and the database have diverged, so `npm run verify` must fail.
const unexpected = mismatches.filter((m) =>
  m.kind === 'missing-in-db-read' ? bundledBySlug.get(m.slug)?.status !== 'draft' : true,
)
if (unexpected.length) console.log(`unexpected drift (${unexpected.length}): ${unexpected.map((m) => m.slug).join(', ')}`)
process.exitCode = unexpected.length ? 1 : 0
