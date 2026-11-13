import { getTranslations } from 'next-intl/server'
import { ProductCard } from '@/components/catalog/ProductCard'
import { Container } from '@/components/ui/Container'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { getFeaturedProducts } from '@/lib/data'

export async function FeaturedProducts() {
  const t = await getTranslations('products')
  const featured = await getFeaturedProducts()

  return (
    <section className="bg-muted/60 py-16 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow={t('eyebrow')}
          title={t('title')}
          description={t('description')}
          align="center"
        />

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {featured.map((product, index) => (
            <Reveal key={product.slug} delay={index * 0.04} className="h-full">
              <ProductCard product={product} />
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  )
}
