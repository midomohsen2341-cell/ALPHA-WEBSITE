#!/usr/bin/env node
/**
 * Start the backoffice locally: `next dev` with `APP_SURFACE=admin`.
 *
 * The variable is set here instead of inline on the command line because npm
 * runs scripts through `cmd.exe` on Windows, where `APP_SURFACE=admin next dev`
 * is not valid syntax. One command, same behaviour on every OS:
 *
 *   npm run dev:admin          -> next dev -p 4888
 *   npm run dev:admin -- 5000  -> next dev -p 5000
 *
 * `ADMIN_HOST` is left untouched, so a host pin can still be added for one run
 * (`ADMIN_HOST=... npm run dev:admin`). Without it the surface answers on
 * whatever host reaches the port — correct for localhost.
 */
import { spawn } from 'node:child_process'

const DEFAULT_PORT = 4888
const rawPort = process.argv[2] ?? String(DEFAULT_PORT)
const port = Number(rawPort)

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`dev:admin: invalid port "${rawPort}" (expected 1-65535)`)
  process.exit(1)
}

// `npm run dev` keeps the predev images scan, so the admin run matches `npm run dev`.
const child = spawn('npm', ['run', 'dev', '--', '-p', String(port)], {
  stdio: 'inherit',
  // Windows cannot spawn npm.cmd without a shell.
  shell: process.platform === 'win32',
  env: { ...process.env, APP_SURFACE: 'admin' },
})

child.on('error', (error) => {
  console.error(`dev:admin: failed to start next dev: ${error.message}`)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
