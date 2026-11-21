/**
 * One entry point for the quality checks that used to be run by hand.
 *
 *   npm run verify                        # everything, against http://localhost:4887
 *   npm run verify -- --base http://localhost:4888
 *   npm run verify -- --skip-runtime      # static checks only, no server needed
 *
 * Static checks run first (they need no browser), then the browser checks.
 * A failing step never stops the run: each one prints its own output and the
 * summary decides the exit code, which is 0 only when every step passed.
 *
 * Every step is the script it always was, so `node scripts/<name>.mjs` still
 * works on its own; this file only sequences them and aggregates the results.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'

const argv = process.argv.slice(2)

function arg(name, fallback) {
  const i = argv.indexOf(`--${name}`)
  if (i > -1 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1]
  const inline = argv.find((a) => a.startsWith(`--${name}=`))
  return inline ? inline.slice(name.length + 3) : fallback
}

const BASE = arg('base', process.env.VERIFY_BASE || 'http://localhost:4887').replace(/\/+$/, '')
const SKIP_RUNTIME = argv.includes('--skip-runtime')

/** Every key path in a messages file, so a missing translation is one line. */
function keyPaths(value, prefix = '', out = []) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) keyPaths(child, prefix ? `${prefix}.${key}` : key, out)
  } else if (prefix) {
    out.push(prefix)
  }
  return out
}

/** en.json and ar.json must describe exactly the same keys. */
function messagesParity() {
  const files = { en: 'messages/en.json', ar: 'messages/ar.json' }
  const keys = {}
  for (const [locale, file] of Object.entries(files)) {
    if (!fs.existsSync(file)) return { ok: false, detail: `${file} is missing` }
    try {
      keys[locale] = new Set(keyPaths(JSON.parse(fs.readFileSync(file, 'utf8'))))
    } catch (error) {
      return { ok: false, detail: `${file} is not valid JSON: ${error.message}` }
    }
  }
  const missingInAr = [...keys.en].filter((key) => !keys.ar.has(key))
  const missingInEn = [...keys.ar].filter((key) => !keys.en.has(key))
  console.log(`en keys: ${keys.en.size}  ar keys: ${keys.ar.size}`)
  for (const key of missingInAr) console.log(`  - missing in ar: ${key}`)
  for (const key of missingInEn) console.log(`  - missing in en: ${key}`)
  const missing = missingInAr.length + missingInEn.length
  return {
    ok: missing === 0,
    detail: missing ? `${missing} key(s) exist in one locale only` : `${keys.en.size} keys in both locales`,
  }
}

const steps = [
  { name: 'messages key parity', kind: 'static', run: messagesParity },
  { name: 'no direct stock writes', kind: 'static', script: 'scripts/check-no-direct-stock-writes.mjs' },
  { name: 'catalogue drift (bundled vs database)', kind: 'static', script: 'scripts/catalog-audit-db.mjs' },
  { name: 'seo audit', kind: 'runtime', script: 'scripts/c9-seo-audit.mjs', extra: (base) => ['--base', base] },
  { name: 'bundle split', kind: 'runtime', script: 'scripts/c9-split-check.mjs', extra: (base) => ['--base', base] },
  { name: 'ui baseline', kind: 'runtime', script: 'scripts/ui-baseline.mjs', extra: (base) => ['--base', base] },
  { name: 'reduced motion', kind: 'runtime', script: 'scripts/reduced-motion-check.mjs', extra: (base) => [base] },
]

const selected = steps.filter((step) => !(SKIP_RUNTIME && step.kind === 'runtime'))

async function serverAnswers() {
  try {
    const response = await fetch(`${BASE}/en`, { signal: AbortSignal.timeout(8000) })
    return response.status
  } catch {
    return null
  }
}

if (selected.some((step) => step.kind === 'runtime')) {
  const status = await serverAnswers()
  if (status === null) {
    console.error(`No server answered at ${BASE}.`)
    console.error('Start it first (npm run build && npm run start -- -p 4887), pass --base <url>, or run:')
    console.error('  npm run verify -- --skip-runtime')
    process.exit(1)
  }
  console.log(`base: ${BASE} (HTTP ${status})`)
}

const results = []
selected.forEach((step, index) => {
  const label = `[${index + 1}/${selected.length}] ${step.name}`
  console.log(`\n===== ${label} =====`)
  const started = Date.now()
  let result
  if (step.run) {
    result = step.run()
  } else {
    const call = [step.script, ...(step.extra ? step.extra(BASE) : [])]
    const child = spawnSync(process.execPath, call, { stdio: 'inherit' })
    result = child.error
      ? { ok: false, detail: child.error.message }
      : { ok: child.status === 0, detail: child.status === 0 ? '' : `exit ${child.status}` }
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  console.log(`${result.ok ? 'PASS' : 'FAIL'} ${step.name} (${seconds}s)${result.detail ? ` — ${result.detail}` : ''}`)
  results.push({ name: step.name, ok: result.ok, detail: result.detail, seconds })
})

const failed = results.filter((result) => !result.ok)
console.log('\n===== verify summary =====')
for (const result of results) {
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name.padEnd(42)} ${result.seconds}s${result.detail ? `  ${result.detail}` : ''}`)
}
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exitCode = failed.length ? 1 : 0
