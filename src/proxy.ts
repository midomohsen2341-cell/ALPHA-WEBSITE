import createMiddleware from 'next-intl/middleware'
import { NextResponse, type NextRequest } from 'next/server'
import { routing } from './i18n/routing'
import { adminSurfaceHeaders } from './lib/admin/headers'
import { adminSurfaceAllowed, appSurface, isAdminPath } from './lib/admin/surface'
import { updateSession } from './lib/supabase/middleware'

const intlMiddleware = createMiddleware(routing)

/**
 * A bare 404 from the edge.
 *
 * The response is identical for every admin path — real or not, signed in or
 * not — so probing the public origin cannot confirm that a dashboard exists.
 */
function notFound() {
  return new NextResponse('Not Found', {
    status: 404,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
    },
  })
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const adminPath = isAdminPath(pathname)

  // The dashboard belongs to its own deployment (APP_SURFACE=admin, pinned by
  // ADMIN_HOST in production). On the storefront origin admin URLs do not exist.
  if (adminPath && !adminSurfaceAllowed(request.headers.get('host'))) {
    return notFound()
  }

  // API routes carry no locale: they skip the i18n rewrite and the session
  // refresh they never had. The admin guard above already ran for /api/admin.
  const response = pathname.startsWith('/api')
    ? NextResponse.next()
    : await updateSession(request, intlMiddleware(request))

  // An admin deployment never advertises itself to a crawler, and admin pages
  // are never kept by a shared cache or the back button.
  if (appSurface() === 'admin') {
    for (const [key, value] of Object.entries(adminSurfaceHeaders(pathname))) {
      response.headers.set(key, value)
    }
  }

  return response
}

export const config = {
  // Skip auth callbacks, Next internals and anything with a file extension.
  // `api` is matched on purpose so /api/admin can be answered with a 404; the
  // proxy short-circuits every other API route before the locale handling.
  matcher: '/((?!auth|_next|_vercel|.*\\..*).*)',
}
