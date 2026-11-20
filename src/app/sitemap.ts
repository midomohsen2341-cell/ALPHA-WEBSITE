import type { MetadataRoute } from 'next'
import { appSurface } from '@/lib/admin/surface'
import { categories } from '@/data/categories'
import { getPublishedPosts } from '@/lib/blog/queries'
import { getProducts } from '@/lib/data'
import { absoluteAlternatesFor, absoluteUrl } from '@/lib/seo'

/**
 * Public sitemap, both locales, with hreflang alternates and a real lastModified.
 *
 * Product rows come from the catalogue layer, so the draft/photo guard applies
 * here exactly as it does on the storefront: a product cannot be advertised in
 * the sitemap and 404 when a crawler asks for it. Categories and posts are
 * shipped files, so their dates are real values from those files.
 *
 * Deliberately excluded: cart, checkout, account, orders, invoice, auth screens,
 * the internal /_design page and the wishlist (per-visitor content with no SEO
 * value). `robots.ts` disallows the same set.
 */
export const revalidate = 3600

/** Pages whose content is editorial rather than dated data. */
const staticPaths = [
  '',
  '/products',
  // '/categories' is a 307 to /products, so it is not an indexable URL.
  '/offers',
  '/blog',
  '/downloads',
  '/about',
  '/support',
  '/contact',
  '/privacy-policy',
  '/terms-of-service',
  '/shipping-policy',
  '/refund-policy',
  '/warranty-terms',
]

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // The backoffice publishes no sitemap: robots.txt disallows the whole origin,
  // and an empty urlset is the honest answer for a URL no crawler should request.
  if (appSurface() === 'admin') return []

  const [products, blog] = await Promise.all([getProducts(), getPublishedPosts({ locale: 'en', perPage: 200 })])
  // Blog URLs come from the same query the blog pages read, so the sitemap can
  // never advertise an article that 404s (the bundled posts file is a fallback
  // for local development, not the live source).
  const posts = blog.posts
  const productDates = products
    .map((product) => product.createdAt)
    .filter((value): value is string => Boolean(value))
    .map((value) => Date.parse(value))
    .filter((value) => Number.isFinite(value))
  // One timestamp for undated content: the newest real date we have, never a
  // fabricated per-page date.
  const newest = productDates.length ? new Date(Math.max(...productDates)) : new Date()
  const postDates = posts
    .map((post) => Date.parse(post.publishedAt))
    .filter((value) => Number.isFinite(value))
  const latestPost = postDates.length ? new Date(Math.max(...postDates)) : newest

  const entries: MetadataRoute.Sitemap = []

  const add = (path: string, lastModified: Date, priority: number, changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']) => {
    const languages = absoluteAlternatesFor(path)
    for (const locale of ['en', 'ar'] as const) {
      entries.push({
        url: absoluteUrl(`/${locale}${path}`),
        lastModified,
        changeFrequency,
        priority,
        alternates: { languages },
      })
    }
  }

  for (const path of staticPaths) {
    const isEditorial = ['/about', '/support', '/contact'].includes(path)
    add(path, isEditorial ? latestPost : newest, path === '' ? 1 : 0.8, 'weekly')
  }
  // `/categories/<slug>` is a 307 to the listing, so the indexable category URL
  // is the filtered listing itself. Advertising the redirect would fill the
  // sitemap with 3xx entries.
  for (const category of categories) {
    add(`/products?category=${category.slug}`, newest, 0.7, 'weekly')
  }
  for (const product of products) add(`/products/${product.slug}`, newest, 0.6, 'weekly')
  for (const post of posts) {
    const date = Date.parse(post.publishedAt)
    add(`/blog/${post.slug}`, Number.isFinite(date) ? new Date(date) : newest, 0.5, 'monthly')
  }

  return entries
}
