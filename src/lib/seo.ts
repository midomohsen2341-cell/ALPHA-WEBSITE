import { site } from '@/lib/site'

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

/**
 * Open Graph + Twitter card for one page.
 *
 * Declaring `openGraph` in a page replaces whatever the layout set, so a page
 * that only supplied a title/description used to inherit the site-wide card and
 * every such page shared the same og:title. This helper keeps the card in step
 * with the visible title, with absolute URLs and a branded image fallback.
 */
export function pageSocial(args: {
  locale: string
  /** Locale-relative path, including any query string (`/products?category=ups`). */
  path: string
  title: string
  description: string
  type?: 'website' | 'article'
}): { openGraph: Record<string, unknown>; twitter: Record<string, unknown> } {
  const url = absoluteUrl(`/${args.locale}${args.path}`)
  return {
    openGraph: {
      type: args.type ?? 'website',
      title: args.title,
      description: args.description,
      url,
      siteName: site.name.en,
      locale: args.locale === 'ar' ? 'ar_EG' : 'en_US',
      images: [{ url: absoluteUrl('/opengraph-image.png'), width: 1200, height: 630, alt: site.name.en }],
    },
    twitter: {
      card: 'summary_large_image',
      title: args.title,
      description: args.description,
      images: [absoluteUrl('/opengraph-image.png')],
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
