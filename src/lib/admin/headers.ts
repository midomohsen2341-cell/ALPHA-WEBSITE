import { isAdminPath } from './surface'

/**
 * The headers every admin-surface response carries.
 *
 * An admin deployment must never be indexed: `X-Robots-Tag` on every response
 * covers pages a crawler reaches without reading robots.txt first. Admin paths
 * additionally get `Cache-Control: no-store`, so a shared cache — or the
 * browser's back button — never keeps a dashboard page from an earlier session.
 *
 * Pure and request-independent, so the proxy stays the only place that knows
 * about `NextResponse`.
 */
export function adminSurfaceHeaders(pathname: string): Record<string, string> {
  const headers: Record<string, string> = { 'x-robots-tag': 'noindex, nofollow' }
  if (isAdminPath(pathname)) headers['cache-control'] = 'no-store'
  return headers
}
