import fs from 'node:fs'
import path from 'node:path'
import Image from 'next/image'
import { normalizeImageSrc, PRODUCT_PLACEHOLDER } from '@/lib/images'

/**
 * Blog cover artwork.
 *
 * Resolution order: the stored `cover_image_url`, then `/public/blog/<slug>.jpg`
 * when that file is actually on disk, then the shipped on-brand SVG. A
 * placeholder is rendered decoratively (`alt=""`, `aria-hidden`) so it is never
 * presented as a photograph of something real.
 */
export function resolveCover(slug: string, coverImageUrl: string | null): { src: string; placeholder: boolean } {
  const stored = coverImageUrl?.trim()
  if (stored) return { src: normalizeImageSrc(stored), placeholder: false }
  try {
    const onDisk = path.join(process.cwd(), 'public', 'blog', `${slug}.jpg`)
    if (fs.existsSync(onDisk)) return { src: `/blog/${slug}.jpg`, placeholder: false }
  } catch {
    // Filesystem unavailable: fall through to the placeholder.
  }
  return { src: PRODUCT_PLACEHOLDER, placeholder: true }
}

type Props = {
  slug: string
  coverImageUrl: string | null
  title: string
  priority?: boolean
  className?: string
  sizes?: string
}

export function CoverImage({ slug, coverImageUrl, title, priority, className, sizes }: Props) {
  const cover = resolveCover(slug, coverImageUrl)
  const alt = cover.placeholder ? '' : title

  // Supabase Storage covers go through next/image (whitelisted in next.config.ts).
  // Any other remote host is rendered as a plain img so a cover hosted elsewhere
  // cannot fail the build or throw at request time.
  const remote = /^(https?:)?\/\//i.test(cover.src)
  const trustedRemote = /^https:\/\/[^/]+\.supabase\.co\//i.test(cover.src)
  if (remote && !trustedRemote) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={cover.src}
        alt={alt}
        width={1200}
        height={675}
        loading={priority ? 'eager' : 'lazy'}
        className={className}
      />
    )
  }

  return (
    <Image
      src={cover.src}
      alt={alt}
      aria-hidden={cover.placeholder ? 'true' : undefined}
      width={1200}
      height={675}
      priority={priority}
      sizes={sizes ?? '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw'}
      className={className}
    />
  )
}
