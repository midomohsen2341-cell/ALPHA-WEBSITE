import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { WishlistGrid } from '@/components/wishlist/WishlistGrid'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { getProducts } from '@/lib/data'
import { alternatesFor } from '@/lib/seo'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations('wishlist')
  return {
    title: t('title'),
    description: t('subtitle'),
    alternates: alternatesFor(locale, '/wishlist'),
    // Per-visitor content with no search value; also disallowed in robots.txt.
    robots: { index: false, follow: true },
  }
}

/**
 * Saved items. The list lives in the browser (and in the account when signed in),
 * so the grid is a client component; the page itself only supplies chrome and
 * metadata.
 */
export default async function WishlistPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('wishlist')
  // Saved cards are browser snapshots, so a product hidden after it was saved
  // (draft, or no photo) has to be filtered out. The page hands the grid the
  // list of products the catalogue actually shows today; anything else is
  // dropped on render and stays in storage. A public allow-list also avoids
  // shipping the hidden slugs to the browser.
  const visibleSlugs = (await getProducts()).map((product) => product.slug)

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <Container className="py-12 sm:py-16">
        <WishlistGrid visibleSlugs={visibleSlugs} />
      </Container>
    </>
  )
}
