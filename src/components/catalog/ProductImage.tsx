import Image from 'next/image'
import { type Product } from '@/lib/catalog'

/** Props for ProductImage */
export interface ProductImageProps {
  /** The product object containing image paths */
  product: Product
  /** Which image to show (1-indexed). Defaults to 1. */
  index?: number
  /** Optional custom className */
  className?: string
}

/** Neutral product image that shows a placeholder if the file doesn't exist.
 *  Uses next/image with the last-resort placeholder image.
 *  Real images are added later by copying them into /public/products/{slug}/{num}.jpg.
 */
export function ProductImage({ product, index = 1, className }: ProductImageProps) {
  const src = product.images?.[index - 1] ?? '/public/products/placeholder/placeholder.svg'

  return (
    <Image
      src={src}
      alt=""
      className={className}
      width={400}
      height={300}
      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
    />
  )
}

/** Category badge placeholder. Used when a category/subcategory illustration is missing.
 *  Renders the category name + a soft gradient + accent icon — no real file required.
 */
export function CategoryBadgePlaceholder({
  className,
}: {
  category?: { name: { en: string; ar: string } }
  className?: string
}) {
  return (
    <div
      className={className ?? 'relative isolate flex aspect-[4/3] items-center justify-center overflow-hidden rounded-tile'}
      style={{ background: 'linear-gradient(145deg, #1A00A822, #6C4BFF44)' }}
      aria-hidden="true"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-70"
        style={{ backgroundImage: 'radial-gradient(circle at 28% 18%, rgba(255,255,255,0.95), transparent 55%)' }}
      />
      <span
        className="relative grid size-16 place-items-center rounded-2xl bg-white/85 shadow-card backdrop-blur"
        style={{ color: '#1A00A8' }}
      >
        <svg
          className="size-8 text-white/60"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M12 2L2 7h20l-8 5-8-5zM2 17h20v2H2v-2zm0 4h20v2H2v-2z" />
        </svg>
      </span>
    </div>
  )
}