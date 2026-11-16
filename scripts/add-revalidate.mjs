/**
 * Adds `export const revalidate = N` to public pages that read no per-request
 * state, so they build as ISR instead of dynamic. Idempotent: a file that
 * already declares `revalidate` is left alone.
 *
 *   node scripts/add-revalidate.mjs [seconds]
 */
import fs from 'node:fs'

const SECONDS = Number(process.argv[2] ?? 300)

const TARGETS = [
  'src/app/[locale]/(site)/page.tsx',
  'src/app/[locale]/(site)/about/page.tsx',
  'src/app/[locale]/(site)/categories/page.tsx',
  'src/app/[locale]/(site)/categories/[slug]/page.tsx',
  'src/app/[locale]/(site)/products/[slug]/page.tsx',
  'src/app/[locale]/(site)/blog/page.tsx',
  'src/app/[locale]/(site)/blog/[slug]/page.tsx',
  'src/app/[locale]/(site)/downloads/page.tsx',
  'src/app/[locale]/(site)/support/page.tsx',
  'src/app/[locale]/(site)/contact/page.tsx',
  'src/app/[locale]/(site)/wishlist/page.tsx',
  'src/app/[locale]/(site)/privacy-policy/page.tsx',
  'src/app/[locale]/(site)/terms-of-service/page.tsx',
  'src/app/[locale]/(site)/shipping-policy/page.tsx',
  'src/app/[locale]/(site)/refund-policy/page.tsx',
  'src/app/[locale]/(site)/warranty-terms/page.tsx',
  'src/app/[locale]/(site)/policies/[slug]/page.tsx',
  'src/app/[locale]/%5Fdesign/page.tsx',
]

let changed = 0
for (const file of TARGETS) {
  if (!fs.existsSync(file)) {
    console.log('skip (missing):', file)
    continue
  }
  const source = fs.readFileSync(file, 'utf8')
  if (/^export const revalidate\b/m.test(source)) {
    console.log('keep (already has revalidate):', file)
    continue
  }
  const lines = source.split(/\r?\n/)
  let lastImport = -1
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (/^import\b/.test(line) || /^} from ['"]/.test(line)) lastImport = i
    // stop scanning once real code starts (after imports and blank lines)
    if (lastImport > -1 && /^(export|const|function|async)\b/.test(line) && i > lastImport) break
  }
  if (lastImport === -1) {
    console.log('skip (no imports):', file)
    continue
  }
  const block = ['', '/** Public page: no per-request state, so it can be served from ISR. */', `export const revalidate = ${SECONDS}`]
  lines.splice(lastImport + 1, 0, ...block)
  fs.writeFileSync(file, lines.join('\n'))
  changed += 1
  console.log('updated:', file)
}

console.log(`\n${changed} file(s) updated with revalidate = ${SECONDS}.`)
