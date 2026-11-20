/**
 * Which deployment is answering the request.
 *
 * The backoffice is meant to run on its own origin, built from the same commit
 * but started with `APP_SURFACE=admin`. The storefront deployment leaves the
 * variable unset, so every admin URL there answers 404 like a URL that never
 * existed — no redirect, no login prompt, nothing that advertises the dashboard.
 *
 * `ADMIN_HOST` is the pin: when it is set, the admin surface answers only to
 * that hostname. Without it the surface answers on whatever host reaches the
 * port, which is fine on a developer machine and dangerous in production, so a
 * production deployment without `ADMIN_HOST` fails closed (404 everywhere on
 * the admin surface) instead of staying open.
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
 *
 * Fail-closed rule: on the admin deployment a missing `ADMIN_HOST` is only
 * tolerated outside production. In production the hostname must be named, so a
 * forgotten variable hides the dashboard instead of publishing it on every
 * hostname and generated URL that reaches the deployment.
 */
export function adminSurfaceAllowed(
  hostHeader: string | null,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  if (appSurface() !== 'admin') return false
  const expected = adminHost()
  if (expected) return requestHost(hostHeader) === expected
  return nodeEnv !== 'production'
}