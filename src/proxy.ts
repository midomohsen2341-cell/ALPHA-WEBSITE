import createMiddleware from 'next-intl/middleware'
import { type NextRequest } from 'next/server'
import { routing } from './i18n/routing'
import { updateSession } from './lib/supabase/middleware'

const intlMiddleware = createMiddleware(routing)

export default async function proxy(request: NextRequest) {
  // Handle locale routing first
  const response = intlMiddleware(request)
  // Then refresh Supabase auth session cookies
  return updateSession(request, response)
}

export const config = {
  // Skip API/auth callback routes, Next internals and anything with a file extension.
  matcher: '/((?!api|auth|_next|_vercel|.*\\..*).*)',
}
