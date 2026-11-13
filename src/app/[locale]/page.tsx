import { getTranslations, setRequestLocale } from 'next-intl/server'
import { AboutTeaser } from '@/components/home/AboutTeaser'
import { BrandMarquee } from '@/components/home/BrandMarquee'
import { CategoryGrid } from '@/components/home/CategoryGrid'
import { FeaturedProducts } from '@/components/home/FeaturedProducts'
import { HeroCarousel } from '@/components/home/HeroCarousel'
import { LatestPosts } from '@/components/home/LatestPosts'
import { CtaBanner } from '@/components/ui/CtaBanner'
import { getSlides } from '@/lib/data'

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const [slides, t] = await Promise.all([getSlides(), getTranslations('contact')])

  return (
    <>
      <HeroCarousel slides={slides} />
      <CategoryGrid />
      <FeaturedProducts />
      <BrandMarquee />
      <AboutTeaser />
      <LatestPosts />
      <CtaBanner eyebrow={t('eyebrow')} title={t('title')} body={t('description')} />
    </>
  )
}
