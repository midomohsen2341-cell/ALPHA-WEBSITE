import { notFound } from 'next/navigation'

/**
 * Catch-all for unknown paths inside a locale (/en/…, /ar/…).
 *
 * Without it, an unmatched URL is answered by Next's built-in 404, which has no
 * <html lang> and no site chrome (there is no root layout outside [locale]).
 * Static and dynamic routes are more specific than this segment, so real pages
 * are never shadowed; here we simply raise notFound() so the locale layout and
 * the branded src/app/[locale]/not-found.tsx render.
 */
export default function CatchAllPage() {
  notFound()
}
