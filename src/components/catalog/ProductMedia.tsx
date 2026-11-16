import Image from 'next/image'
import { CategoryIcon } from '@/components/brand/CategoryIcon'
import type { Category } from '@/lib/catalog'
import { cx } from '@/lib/cx'

/**
 * Card media: the owner's first product photo when one exists on disk, otherwise
 * the neutral drawn panel with the category icon.
 *
 * The photo is `object-contain` inside the same 4:3 frame, so a non-square shot
 * is never cropped or stretched; the white backing keeps photos with their own
 * white background looking clean in the dark theme. It is decorative (`alt=""`):
 * the card's link already carries the product name.
 */
export function ProductMedia({
  category,
  image,
  className,
  priority = false,
}: {
  category: Category
  image?: string | null
  className?: string
  /** True for the first card of a listing, which is usually the LCP element. */
  priority?: boolean
}) {
  const [from, to] = category.accent

  if (image) {
    return (
      <div
        className={cx(
          'relative isolate aspect-[4/3] overflow-hidden rounded-tile border border-line bg-white',
          className,
        )}
      >
        <Image
          src={image}
          alt=""
          fill
          priority={priority}
          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
          className="object-contain p-3"
        />
      </div>
    )
  }

  return (
    <div
      className={cx(
        'relative isolate flex aspect-[4/3] items-center justify-center overflow-hidden rounded-tile',
        className,
      )}
      style={{ background: `linear-gradient(145deg, ${from}0F, ${to}2E)` }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-70"
        style={{
          backgroundImage: 'radial-gradient(circle at 28% 18%, rgba(255,255,255,0.95), transparent 55%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-14 -end-12 size-36 rounded-full border border-white/50"
      />
      <div aria-hidden="true" className="absolute -top-16 -start-10 size-32 rounded-full bg-white/25" />
      <span
        className="relative grid size-16 place-items-center rounded-2xl bg-white/85 shadow-card backdrop-blur"
        style={{ color: from }}
      >
        <CategoryIcon slug={category.slug} className="size-8" />
      </span>
    </div>
  )
}
