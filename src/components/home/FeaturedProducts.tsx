import { getTranslations } from 'next-intl/server'
import { ProductCard } from '@/components/catalog/ProductCard'
import { ProductTabs } from '@/components/catalog/ProductTabs'
import { Container } from '@/components/ui/Container'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { Link } from '@/i18n/navigation'
import { getProducts } from '@/lib/data'
import { sortForShowcase } from '@/lib/product-order'
import type { Product } from '@/lib/catalog'

/** How many cards a tab shows before it would need its own page. */
const TAB_SIZE = 8

function Grid({ products, empty }: { products: Product[]; empty: string }) {
  if (products.length === 0) {
    return (
      <p className="rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center text-sm text-ink-soft">
        {empty}
      </p>
    )
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {products.map((product) => (
        <div key={product.slug} className="h-full">
          <ProductCard product={product} />
        </div>
      ))}
    </div>
  )
}

/**
 * Home product row with All / Featured / New arrivals tabs.
 *
 * The list comes from the catalogue layer, so drafts and unpublished rows are
 * already excluded and the cards keep their usual guard: a product whose stored
 * photos are missing renders the placeholder artwork instead of a broken image.
 */
export async function FeaturedProducts() {
  const t = await getTranslations('products')
  const products = await getProducts()

  // Same order as the listing default, so the home row never reshuffles.
  const ordered = sortForShowcase(products)
  const featured = ordered.filter((product) => product.isFeatured).slice(0, TAB_SIZE)
  const arrivals = ordered.filter((product) => product.isNew).slice(0, TAB_SIZE)
  const all = ordered.slice(0, TAB_SIZE)

  const tabs = [
    { id: 'all', label: t('allProducts'), count: all.length },
    { id: 'featured', label: t('tabFeatured'), count: featured.length },
    { id: 'new', label: t('tabNew'), count: arrivals.length },
  ].map((tab) => ({
    id: tab.id,
    label: tab.label,
    content: (
      <Grid
        empty={t('tabsEmpty')}
        products={tab.id === 'all' ? all : tab.id === 'featured' ? featured : arrivals}
      />
    ),
  }))

  return (
    <section className="bg-muted/60 py-16 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow={t('eyebrow')}
          title={t('title')}
          description={t('description')}
          align="center"
        />

        <ProductTabs tabs={tabs} />

        <p className="mt-8 text-center">
          <Link
            href="/products"
            className="text-sm font-semibold text-brand transition hover:text-brand-dark"
          >
            {t('viewAllProducts')}
          </Link>
        </p>
      </Container>
    </section>
  )
}
