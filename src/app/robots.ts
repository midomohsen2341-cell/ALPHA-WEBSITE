import type { MetadataRoute } from 'next'
import { appSurface } from '@/lib/admin/surface'
import { siteBaseUrl } from '@/lib/seo'

/**
 * Public crawling rules.
 *
 * Private and transactional routes are disallowed for every crawler, together
 * with the per-visitor wishlist and the internal /_design token sampler, so
 * robots.txt never disagrees with the sitemap. The origin comes from
 * `siteBaseUrl()` (NEXT_PUBLIC_SITE_URL), never a hard-coded domain.
 *
 * On the backoffice deployment nothing is crawlable at all: the whole surface
 * is disallowed and no sitemap is advertised, because there is nothing on it a
 * search engine should ever see.
 */
export default function robots(): MetadataRoute.Robots {
  if (appSurface() === 'admin') {
    return { rules: [{ userAgent: '*', disallow: '/' }] }
  }

  const base = siteBaseUrl()

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/*/cart',
          '/*/checkout',
          '/*/account',
          '/*/invoice',
          '/*/order-confirmation',
          '/*/login',
          '/*/signup',
          '/*/forgot-password',
          '/*/reset-password',
          '/*/wishlist',
          '/*/admin',
          '/*/_design',
          '/*/%5Fdesign',
          '/api/',
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  }
}
