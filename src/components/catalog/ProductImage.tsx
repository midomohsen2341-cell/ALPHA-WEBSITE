import Image from 'next/image'
import type { Product } from '@/lib/catalog'
import { productImageAt, PRODUCT_PLACEHOLDER } from '@/lib/images'

export interface ProductImageProps {
  product: Product
  /** Which image to show (1-based). Defaults to the first. */
  index?: number
  className?: string
  /** Accessible name for a real photo. Decorative when the placeholder is used. */
  alt?: string
  priority?: boolean
}

/**
 * Product photo with a neutral last-resort placeholder.
 *
 * Stored paths may be written as `/public/...` (how they sit on disk) or
 * `/...` (how Next serves them), so they are normalized before rendering. A
 * missing file falls back to the shipped placeholder instead of a broken image.
 */
export function ProductImage({ product, index = 1, className, alt = '', priority }: ProductImageProps) {
  const src = productImageAt(product.images, index)
  const placeholder = src === PRODUCT_PLACEHOLDER

  return (
    <Image
      src={src}
      alt={placeholder ? '' : alt}
      aria-hidden={placeholder ? 'true' : undefined}
      className={className}
      width={400}
      height={300}
      priority={priority}
      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
    />
  )
}
