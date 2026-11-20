/**
 * Which deployment is answering the request.
 *
 * The backoffice is meant to run on its own origin, built from the same commit
 * but started with `APP_SURFACE=admin`. The storefront deployment leaves the
 * variable unset, so every admin URL there answers 404 like a URL that never
 * existed — no redirect, no login prompt, nothing that advertises the dashboard.
 *
 * `ADMIN_HOST` is an extra pin: when it is set, the admin surface answers only
 * to that hostname. It is optional because `APP_SURFACE=admin` is already the
 * explicit opt-in.
 *
 * Both values are read at request time and are deliberately *not* `NEXT_PUBLIC_`
 * variables, so one build can be served by either deployment.
 */

export type AppSurface = 'public' | 'admin'

/** `/admin`, `/en/admin/...`, `/ar/admin/...`, `/api/admin/...` and nothing else. */
const ADMIN_PATH = /^\/(?:api\/)?(?:(?:en|ar)\/)?admin(?:\/|$)/

export function isAdminPath(pathname: string): boolean {
  return ADMIN_PATH.test(pathname.toLowerCase())
}

export function appSurface(): AppSurface {
  return (process.env.APP_SURFACE ?? '').trim().toLowerCase() === 'admin' ? 'admin' : 'public'
}

/** The configured admin hostname without protocol, path or port. */
export function adminHost(): string | null {
  const raw = (process.env.ADMIN_HOST ?? '').trim().toLowerCase()
  if (!raw) return null
  const host = raw
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
  return host || null
}

/** The request host without its port, lowercased. */
export function requestHost(hostHeader: string | null): string | null {
  const host = (hostHeader ?? '').trim().toLowerCase().replace(/:\d+$/, '')
  return host || null
}

/**
 * Whether admin surfaces may be served for this request. Everything except the
 * admin deployment gets `false`, which callers turn into a plain 404.
 */
export function adminSurfaceAllowed(hostHeader: string | null): boolean {
  if (appSurface() !== 'admin') return false
  const expected = adminHost()
  if (!expected) return true
  return requestHost(hostHeader) === expected
}
