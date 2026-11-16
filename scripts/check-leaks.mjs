#!/usr/bin/env node
/**
 * Client bundle leak check.
 * Usage: npm run check:leaks (requires a prior npm run build)
 * - Scans .next/static for secret strings (strict, no exceptions).
 * - Fails if any "use client" file directly or transitively imports a
 *   module that has `import "server-only"` or touches the service-role key.
 * Failures are listed explicitly; exit 1 if any found.
 */
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve('.')
const nextStatic = path.resolve(root, '.next/static')
const src = path.resolve(root, 'src')

const secretPatterns = [
  { name: 'SUPABASE_SERVICE_ROLE_KEY', pattern: /SUPABASE_SERVICE_ROLE_KEY/ },
  { name: 'ORDER_TOKEN_SECRET', pattern: /ORDER_TOKEN_SECRET/ },
  { name: 'PAYMOB_HMAC_SECRET', pattern: /PAYMOB_HMAC_SECRET/ },
  { name: 'PAYMOB_API_KEY', pattern: /PAYMOB_API_KEY/ },
  { name: 'RESEND_API_KEY', pattern: /RESEND_API_KEY/ },
]

function findJSFiles(dir) {
  const files = []
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) files.push(...findJSFiles(full))
      else if (entry.name.endsWith('.js')) files.push(full)
    }
  } catch (e) {}
  return files
}

function scanNextStatic() {
  const issues = []
  if (!fs.existsSync(nextStatic)) {
    issues.push('.next/static directory not found — run npm run build first.')
    return issues
  }
  const jsFiles = findJSFiles(nextStatic)
  if (jsFiles.length === 0) {
    issues.push('No .js files found in .next/static — build may not have run.')
    return issues
  }
  console.log(`  Found ${jsFiles.length} .js files in .next/static`)
  for (const f of jsFiles) {
    try {
      const content = fs.readFileSync(f, 'utf8')
      for (const { name, pattern } of secretPatterns) {
        if (pattern.test(content)) issues.push(`${name} found in: ${f}`)
      }
    } catch (e) {}
  }
  return issues
}

function scanForJWTs(dir) {
  const issues = []
  for (const f of findJSFiles(dir)) {
    try {
      const content = fs.readFileSync(f, 'utf8')
      for (const line of content.split('\n')) {
        if (/['"]role['"]\s*[:=]\s*['"]service_role['"]/i.test(line)) {
          issues.push(`JWT with role=service_role found in: ${f}`)
          break
        }
      }
    } catch (e) {}
  }
  return issues
}

// ---- Transitive src/ import graph ----
function collectSrcFiles(dir) {
  const files = []
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) files.push(...collectSrcFiles(full))
      else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) files.push(full)
    }
  } catch (e) {}
  return files
}

function extractImports(content) {
  const specs = []
  const re = /(?:import\s+(?:[^'"]*?\s+from\s+)?|export\s+(?:[^'"]*?\s+from\s+)?|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g
  let m
  while ((m = re.exec(content)) !== null) specs.push(m[1])
  return specs
}

function resolveImport(spec, fromFile) {
  let base = null
  if (spec.startsWith('@/')) base = path.join(src, spec.slice(2))
  else if (spec.startsWith('./') || spec.startsWith('../')) base = path.resolve(path.dirname(fromFile), spec)
  else return null // bare package (next, react, etc.) — outside src graph
  const candidates = [
    base,
    base + '.ts', base + '.tsx', base + '.js', base + '.jsx', base + '.mjs',
    path.join(base, 'index.ts'), path.join(base, 'index.tsx'), path.join(base, 'index.js'),
  ]
  for (const c of candidates) {
    try { if (fs.existsSync(c) && fs.statSync(c).isFile()) return c } catch (e) {}
  }
  return null
}

function checkServerImports() {
  const issues = []
  const files = collectSrcFiles(src)
  const contentByFile = new Map()
  const importsByFile = new Map()
  const serverOnlyFiles = new Set()
  const serviceRoleFiles = new Set()
  const useServerFiles = new Set()
  const clientFiles = []

  for (const f of files) {
    let content = ''
    try { content = fs.readFileSync(f, 'utf8') } catch (e) { continue }
    contentByFile.set(f, content)
    importsByFile.set(f, extractImports(content).map((s) => resolveImport(s, f)).filter(Boolean))
    if (/^\s*import\s+['"]server-only['"]/m.test(content) || /from\s+['"]server-only['"]/m.test(content)) {
      serverOnlyFiles.add(f)
    }
    if (content.includes('SUPABASE_SERVICE_ROLE_KEY')) serviceRoleFiles.add(f)
    if (/^\s*['"]use server['"]/m.test(content)) useServerFiles.add(f)
    if (/^\s*['"]use client['"]/m.test(content)) clientFiles.push(f)
  }

  console.log(`  Graph: ${files.length} src files, ${clientFiles.length} "use client" files, ${useServerFiles.size} "use server" boundary files, ${serverOnlyFiles.size} server-only modules, ${serviceRoleFiles.size} service-role-touching modules`)

  // Test files are not bundled to the browser; exclude them as entry points,
  // but they are still scanned as potential targets if a client imported them.
  const isTest = (f) => /\.test\.(ts|tsx|js|jsx)$/.test(f)

  for (const client of clientFiles) {
    // BFS transitive imports from this client file
    const seen = new Set([client])
    const queue = [client]
    const chain = new Map([[client, [client]]])
    const hits = []
    while (queue.length) {
      const cur = queue.shift()
      // Next.js Server Actions boundary: a 'use server' module imported from a
      // client component is an RPC stub only — its transitive server code is
      // NOT bundled for the browser (proven by the .next/static scan above).
      // Do not traverse through it; do not flag it.
      if (cur !== client && useServerFiles.has(cur)) continue
      const curChain = chain.get(cur) || [cur]
      for (const dep of importsByFile.get(cur) || []) {
        if (useServerFiles.has(dep)) { seen.add(dep); continue } // boundary: stop here
        if (seen.has(dep)) continue
        seen.add(dep)
        chain.set(dep, [...curChain, dep])
        queue.push(dep)
        if (serverOnlyFiles.has(dep)) hits.push(`server-only module: ${dep} via ${curChain.join(' -> ')}`)
        if (serviceRoleFiles.has(dep)) hits.push(`service-role-touching module: ${dep} via ${curChain.join(' -> ')}`)
      }
    }
    for (const h of hits) {
      issues.push(`"use client" file ${path.relative(root, client)} (transitively) imports ${h}`)
    }
    void isTest
  }
  return issues
}

async function main() {
  console.log('=== Client Bundle Leak Check ===\n')

  console.log('Scanning .next/static for secrets...')
  const staticIssues = scanNextStatic()
  if (staticIssues.length > 0) for (const i of staticIssues) console.log('  FAIL:', i)
  else console.log('  PASS: No secrets found in .next/static')

  console.log('Scanning for JWTs with role=service_role...')
  const jwtIssues = scanForJWTs(nextStatic)
  if (jwtIssues.length > 0) for (const i of jwtIssues) console.log('  FAIL:', i)
  else console.log('  PASS: No JWTs with role=service_role found')

  console.log('\nChecking src/ transitive imports from "use client" files...')
  const importIssues = checkServerImports()
  if (importIssues.length > 0) for (const i of importIssues) console.log('  FAIL:', i)
  else console.log('  PASS: No "use client" file (directly/transitively) reaches server-only or service-role modules')

  console.log('\n=== Summary ===')
  const all = [...staticIssues, ...jwtIssues, ...importIssues]
  if (all.length > 0) {
    console.log(`FAIL: ${all.length} issue(s) found.`)
    process.exit(1)
  }
  console.log('PASS: No leaks or violations detected.')
  process.exit(0)
}

main().catch((e) => { console.error(e); process.exit(1) })
