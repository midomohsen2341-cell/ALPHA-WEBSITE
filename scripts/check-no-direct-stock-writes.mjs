/**
 * Fails when application code writes `public.products.stock` directly.
 *
 * The ledger is the source of truth and `products.stock` is only its cache: a
 * direct write makes the cache disagree with `stock_movements`, and nothing can
 * reconstruct which one is right. Every change must go through
 * `public.apply_stock_movement` (via `src/lib/inventory/server.ts`).
 *
 * What it looks for
 *   - a `.from('products')` call followed, within the next 800 characters, by
 *     `.insert(`, `.update(` or `.upsert(` whose payload mentions `stock:`
 *     or assigns `.stock =`.
 *
 * What it does not look for
 *   `.rpc(...)` calls (that is the sanctioned path), `.select(...)` reads, and
 *   SQL files. Those are covered by `scripts/inventory-reconcile.mjs` and the
 *   database's own append-only trigger.
 *
 * Escape hatch: a `stock-guard-allow:` comment on the same statement (within a
 * few lines) is accepted, and the reason must follow the colon. It exists for
 * the flag-off legacy path only.
 *
 *   node scripts/check-no-direct-stock-writes.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOTS = ['src']
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs'])
const MARKER = 'stock-guard-allow'
const FROM_PRODUCTS = /from\(\s*['"]products['"]\s*\)/g
const WRITE_CALL = /\.(insert|update|upsert)\s*\(/
const STOCK_KEY = /\bstock\s*:/
const STOCK_ASSIGN = /\.stock\s*=(?!=)/
const WINDOW = 800

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (EXTENSIONS.has(path.extname(entry.name))) out.push(full)
  }
  return out
}

function lineAt(text, index) {
  return text.slice(0, index).split(/\r?\n/).length
}

/**
 * The text of the call whose `(` is at `open`, with nested parens balanced, so
 * `stock` mentioned in a later statement never counts as this call's payload.
 */
function callArguments(text, open) {
  let depth = 0
  for (let index = open; index < text.length; index += 1) {
    const char = text[index]
    if (char === '(') depth += 1
    else if (char === ')') {
      depth -= 1
      if (depth === 0) return text.slice(open, index + 1)
    }
  }
  return text.slice(open, open + WINDOW)
}

function allowed(lines, line) {
  const from = Math.max(1, line - 4)
  const to = Math.min(lines.length, line + 2)
  for (let i = from; i <= to; i += 1) {
    if ((lines[i - 1] ?? '').includes(MARKER)) return true
  }
  return false
}

const files = ROOTS.flatMap((root) => (fs.existsSync(root) ? walk(root, []) : []))
const violations = []
let scanned = 0

for (const file of files) {
  const text = fs.readFileSync(file, 'utf8')
  scanned += 1
  const lines = text.split(/\r?\n/)
  FROM_PRODUCTS.lastIndex = 0
  let match
  while ((match = FROM_PRODUCTS.exec(text)) !== null) {
    const window = text.slice(match.index, match.index + WINDOW)
    const write = WRITE_CALL.exec(window)
    if (!write) continue
    // A `.select(` between the table and the write means the write belongs to a
    // later statement, not to this chain (a read followed by an insert).
    const chain = text.slice(match.index, match.index + write.index)
    if (/\.select\s*\(/.test(chain)) continue

    // The `(` that opens the insert/update/upsert payload.
    const open = match.index + write.index + write[0].length - 1
    const payload = callArguments(text, open)
    if (!STOCK_KEY.test(payload) && !STOCK_ASSIGN.test(payload)) continue
    const line = lineAt(text, match.index)
    if (allowed(lines, line)) continue
    violations.push({
      file: path.relative(process.cwd(), file).replace(/\\/g, '/'),
      line,
      snippet: (lines[line - 1] ?? '').trim().slice(0, 120),
    })
  }
}

if (violations.length === 0) {
  console.log(`PASS no direct products.stock writes (${scanned} files scanned)`)
  process.exit(0)
}

console.error(`FAIL ${violations.length} direct write(s) to products.stock found.\n`)
for (const violation of violations) {
  console.error(`  ${violation.file}:${violation.line}`)
  console.error(`    ${violation.snippet}`)
}
console.error('\nRoute the change through public.apply_stock_movement (src/lib/inventory/server.ts),')
console.error(`or mark a flag-off legacy path with a ${MARKER}: <reason> comment.`)
process.exit(1)
