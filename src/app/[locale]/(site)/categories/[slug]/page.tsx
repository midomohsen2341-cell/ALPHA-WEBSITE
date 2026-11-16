import { redirect } from 'next/navigation'
import { categories } from '@/data/categories'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

type Props = { params: Promise<{ locale: string; slug: string }> }

/**
 * Categories live on /products?category=<slug>, so this route only redirects.
 * The category list is static data, so every slug can be prerendered - an empty
 * generateStaticParams() forced a per-request render and the redirect then
 * raised DYNAMIC_SERVER_USAGE during the build.
 */
export default async function CategoryPage({ params }: Props) {
  const { locale, slug } = await params
  redirect(`/${locale}/products?category=${slug}`)
}

export function generateStaticParams() {
  return categories.map((category) => ({ slug: category.slug }))
}
