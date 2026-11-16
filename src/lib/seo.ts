/**
 * One place that answers "what is this site's absolute origin?", so canonical,
 * hreflang, Open Graph, JSON-LD and robots.txt can never disagree.
 *
 * Order: NEXT_PUBLIC_SITE_URL, then the production domain, then loopback for
 * `next dev` only. Localhost never appears in a production build, and deploying
 * without the env var still yields the real domain instead of a broken origin.
 */
export function siteBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  return process.env.NODE_ENV === 'production' ? 'https://alpha-eg.com' : 'http://localhost:3000'
}

/** Absolute URL for a site-relative path (`''`, `/products`, `/en/about`). */
export function absoluteUrl(path: string): string {
  const base = siteBaseUrl()
  if (!path || path === '/') return base
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}

export type Alternates = {
  canonical: string
  languages: Record<string, string>
}

/**
 * Canonical + hreflang for a locale-relative path.
 *
 * `path` is what appears after the locale segment: '' for the home page,
 * '/products', '/blog/foo'. `x-default` points at English because that is the
 * fallback the language switch uses for an unknown visitor language.
 */
export function alternatesFor(locale: string, path = ''): Alternates {
  const clean = path === '/' ? '' : path
  return {
    canonical: `/${locale}${clean}`,
    languages: {
      en: `/en${clean}`,
      ar: `/ar${clean}`,
      'x-default': `/en${clean}`,
    },
  }
}

/** Absolute hreflang map, for JSON-LD and sitemap alternates. */
export function absoluteAlternatesFor(path = ''): Record<string, string> {
  const clean = path === '/' ? '' : path
  return {
    en: absoluteUrl(`/en${clean}`),
    ar: absoluteUrl(`/ar${clean}`),
    'x-default': absoluteUrl(`/en${clean}`),
  }
}
