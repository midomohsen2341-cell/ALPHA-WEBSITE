import { getTranslations } from 'next-intl/server'
import { BrandLogo } from '@/components/brand/BrandLogo'
import { Container } from '@/components/ui/Container'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { Link } from '@/i18n/navigation'
import { getBrands } from '@/lib/data'

/**
 * Logo marquee.
 *
 * Every brand is a link to its filtered catalogue, so the tiles can take keyboard
 * focus; focus (and hover) pauses the strip and restores the logo colour, and a
 * system preference for reduced motion replaces the animation with a static,
 * wrapped row. The duplicated half of the track is hidden from assistive
 * technology and from the reduced-motion layout, so each logo is announced and
 * shown once.
 */
export async function BrandMarquee() {
  const t = await getTranslations('brands')
  const brands = await getBrands()

  return (
    <section aria-labelledby="home-brands" className="border-y border-line bg-surface py-12">
      <Container>
        <SectionHeading
          eyebrow={t('eyebrow')}
          title={t('title')}
          description={t('note')}
          align="center"
          titleId="home-brands"
        />
      </Container>

      <div className="marquee-window relative mt-8">
        <ul className="marquee-track flex w-max animate-marquee items-center gap-3 px-4">
          {brands.map((brand) => (
            <li key={brand.slug ?? brand.name} className="h-14 w-40 shrink-0 overflow-hidden rounded-tile border border-line">
              <Link
                href={`/products?brand=${brand.slug ?? ''}`}
                className="group block h-full w-full"
                aria-label={brand.name}
              >
                <BrandLogo
                  name={brand.name}
                  logoPath={brand.logoPath}
                  className="grayscale transition duration-300 group-hover:grayscale-0 group-focus-visible:grayscale-0 group-focus:grayscale-0"
                />
              </Link>
            </li>
          ))}
          {brands.map((brand) => (
            <li
              key={`clone-${brand.slug ?? brand.name}`}
              aria-hidden="true"
              data-marquee-clone=""
              className="h-14 w-40 shrink-0 overflow-hidden rounded-tile border border-line"
            >
              <BrandLogo name={brand.name} logoPath={brand.logoPath} className="grayscale" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
