import { getTranslations, setRequestLocale } from 'next-intl/server'
import { AboutTeaser } from '@/components/home/AboutTeaser'
import { BrandMarquee } from '@/components/home/BrandMarquee'
import { CategoryGrid } from '@/components/home/CategoryGrid'
import { FeaturedProducts } from '@/components/home/FeaturedProducts'
import { HeroCarousel } from '@/components/home/HeroCarousel'
import { LatestPosts } from '@/components/home/LatestPosts'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { getSlides } from '@/lib/data'
import { heroSlideImage } from '@/lib/home-media'

/** Public page: no per-request state, so it can be served from ISR. */
export const revalidate = 300

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const [slides, t] = await Promise.all([getSlides(), getTranslations('contact')])
  // Owner artwork dropped into `public/hero/slide-N.jpg` wins over the drawn art.
  const heroImages = slides.map((_, index) => heroSlideImage(index))

  return (
    <>
      <HeroCarousel slides={slides} images={heroImages} />
      <CategoryGrid />
      <FeaturedProducts />
      <BrandMarquee />
      <AboutTeaser />
      <LatestPosts />
      <CtaBanner eyebrow={t('eyebrow')} title={t('title')} body={t('description')} />
    </>
  )
}
