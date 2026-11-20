import type { Metadata } from 'next'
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
 * Metadata for one public page: title, description, canonical + hreflang and a
 * social card carrying the same title.
 *
 * Declaring `openGraph` in a page replaces the layout's, so a page that supplied
 * only a title used to inherit the site-wide card and every such page shared one
 * og:title. Building the whole object here means a page states its path, title
 * and description once, and the canonical, card and card image all follow from
 * that and from the one origin helper above.
 */
export function pageMetadata(args: {
  locale: string
  /** Locale-relative path, including any query string (`/products?category=ups`). */
  path: string
  title: string
  description: string
}): Metadata {
  const image = absoluteUrl('/opengraph-image.png')
  return {
    title: args.title,
    description: args.description,
    alternates: alternatesFor(args.locale, args.path),
    openGraph: {
      type: 'website',
      title: args.title,
      description: args.description,
      url: absoluteUrl(`/${args.locale}${args.path}`),
      siteName: site.name.en,
      locale: args.locale === 'ar' ? 'ar_EG' : 'en_US',
      images: [{ url: image, width: 1200, height: 630, alt: site.name.en }],
    },
    twitter: {
      card: 'summary_large_image',
      title: args.title,
      description: args.description,
      images: [image],
    },
  }
}

/**
 * BreadcrumbList matching the trail the page already renders.
 *
 * The visible crumbs carry locale-relative links (or none on the current page),
 * so the same array feeds both the `<Breadcrumb>` and the structured data; the
 * last crumb falls back to `selfPath` when it has no link of its own.
 */
export function breadcrumbJsonLd(args: {
  locale: string
  crumbs: { label: string; href?: string }[]
  /** Locale-relative path of the page itself (`/products/ups-1500va`). */
  selfPath: string
}): Record<string, unknown> {
  const { locale, crumbs, selfPath } = args
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => {
      const href = crumb.href ?? (index === crumbs.length - 1 ? selfPath : undefined)
      return {
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.label,
        ...(href ? { item: absoluteUrl(`/${locale}${href === '/' ? '' : href}`) } : {}),
      }
    }),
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
