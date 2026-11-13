import { getTranslations } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { getBrands } from '@/lib/data'

/** Logo marquee. Brand names are placeholders until the authorized list lands. */
export async function BrandMarquee() {
  const t = await getTranslations('brands')
  const brands = await getBrands()

  return (
    <section className="border-y border-line bg-white py-10">
      <Container className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">{t('eyebrow')}</p>
        <p className="text-xs text-ink-soft">{t('note')}</p>
      </Container>

      <div
        className="relative mt-6 overflow-hidden"
        style={{
          maskImage: 'linear-gradient(to right, transparent, #000 8%, #000 92%, transparent)',
          WebkitMaskImage: 'linear-gradient(to right, transparent, #000 8%, #000 92%, transparent)',
        }}
      >
        <ul className="marquee-track flex w-max animate-marquee items-center gap-3">
          {[...brands, ...brands].map((brand, index) => (
            <li
              key={`${brand.name}-${index}`}
              className="flex h-14 w-40 shrink-0 items-center justify-center rounded-tile border border-line bg-muted/60 text-sm font-semibold uppercase tracking-[0.14em] text-ink-soft/70"
            >
              {brand.name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
