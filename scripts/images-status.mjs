// Image collection status for Alpha Solutions.
// Reads IMAGE_SHOPPING_LIST.csv, checks which files already exist on disk and
// prints a progress report grouped by type and priority.
//
// Informational only: always exits 0 so it can never break a build or a hook.

import fs from 'node:fs'
import path from 'node:path'

const WORKSPACE = process.cwd()
const LIST_PATH = path.join(WORKSPACE, 'IMAGE_SHOPPING_LIST.csv')

/** Minimal RFC4180-style CSV parser (quotes, escaped quotes, CRLF). */
function parseCsv (text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') {
      field += char
    }
  }
  if (field.length || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''))
}

function readList () {
  if (!fs.existsSync(LIST_PATH)) {
    console.error(`✗ ${LIST_PATH} not found.`)
    return []
  }
  const rows = parseCsv(fs.readFileSync(LIST_PATH, 'utf8'))
  const header = rows.shift().map((cell) => cell.trim())
  return rows.map((cells) => {
    const entry = Object.fromEntries(header.map((key, index) => [key, (cells[index] ?? '').trim()]))
    entry.exists = fs.existsSync(path.join(WORKSPACE, entry.required_path))
    return entry
  })
}

const ORDER = ['hero', 'brand', 'category', 'product', 'blog', 'about']
const TITLES = {
  hero: 'Hero slides',
  brand: 'Brand logos',
  category: 'Category images',
  product: 'Product images',
  blog: 'Blog covers',
  about: 'About / story',
}

const rows = readList()
if (rows.length === 0) {
  console.log('No rows found — add entries to IMAGE_SHOPPING_LIST.csv first.')
  process.exit(0)
}

const present = rows.filter((row) => row.exists)
const missing = rows.filter((row) => !row.exists)
const pct = Math.round((present.length / rows.length) * 100)

console.log('=== Alpha Solutions image collection status ===')
console.log(`List: ${LIST_PATH}\n`)

console.log(`Total files: ${rows.length}`)
console.log(`Present:     ${present.length}`)
console.log(`Missing:     ${missing.length}`)
console.log(`Complete:    ${pct}%\n`)

console.log('By type:')
for (const type of ORDER) {
  const group = rows.filter((row) => row.type === type)
  if (group.length === 0) continue
  const have = group.filter((row) => row.exists).length
  console.log(`  ${TITLES[type].padEnd(18)} ${have}/${group.length}`)
}
const otherTypes = [...new Set(rows.map((row) => row.type))].filter((type) => !ORDER.includes(type))
for (const type of otherTypes) {
  const group = rows.filter((row) => row.type === type)
  console.log(`  ${type.padEnd(18)} ${group.filter((row) => row.exists).length}/${group.length}`)
}

console.log('\nBy priority:')
for (const priority of ['P1', 'P2', 'P3']) {
  const group = rows.filter((row) => row.priority === priority)
  if (group.length === 0) continue
  const have = group.filter((row) => row.exists).length
  console.log(`  ${priority} ${have}/${group.length}`)
}

if (missing.length === 0) {
  console.log('\n✓ Every image on the list is present.')
  process.exit(0)
}

for (const priority of ['P1', 'P2', 'P3']) {
  const group = missing.filter((row) => row.priority === priority)
  if (group.length === 0) continue
  console.log(`\nMISSING (${priority}) — ${group.length} file${group.length === 1 ? '' : 's'}:`)
  for (const row of group) {
    const name = row.product_or_item_name_en || row.slug
    console.log(`  ${row.required_path}`)
    console.log(`      ${row.type} · ${name} · ${row.recommended_size} ${row.format}`)
    if (row.hint) console.log(`      hint: ${row.hint}`)
  }
}

console.log('\nDrop each photo at the exact path above, then run: npm run images:status')
process.exit(0)
