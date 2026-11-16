/**
 * Image path helpers.
 *
 * Catalogue rows store paths as `/public/products/<slug>/1.jpg` because that is
 * how they are written on disk, but Next.js serves everything inside `public/`
 * from the site root (`/products/<slug>/1.jpg`). Passing the on-disk path to
 * `next/image` therefore 404s. Everything that renders a stored image goes
 * through `normalizeImageSrc` so both forms work and absolute URLs (Supabase
 * storage, CDN) are left untouched.
 */

import manifest from '@/data/image-manifest.json'

/** Neutral placeholder shipped with the repo (indigo rings, no product claim). */
export const PRODUCT_PLACEHOLDER = '/products/placeholder/placeholder.svg'

/** True when a stored path points at a remote URL rather than a local file. */
export function isRemoteImage(src: string): boolean {
  return /^(https?:)?\/\//i.test(src) || src.startsWith('data:') || src.startsWith('blob:')
}

/**
 * `/public/products/x/1.jpg` -> `/products/x/1.jpg`
 * Remote URLs and already-normalized paths are returned unchanged.
 */
export function normalizeImageSrc(src: string): string {
  if (!src) return PRODUCT_PLACEHOLDER
  if (isRemoteImage(src)) return src
  const trimmed = src.trim()
  if (trimmed.startsWith('/public/')) return trimmed.slice('/public'.length)
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

/**
 * Paths that `npm run images:scan` confirmed on disk. Used to keep structured
 * data honest: a file that is not there must not be advertised as a product photo.
 */
const confirmedAssets = new Set<string>()

function collectConfirmed(node: unknown): void {
  if (Array.isArray(node)) {
    for (const item of node) collectConfirmed(item)
    return
  }
  if (!node || typeof node !== 'object') return
  const record = node as Record<string, unknown>
  const path = typeof record.path === 'string' ? record.path : typeof record.imagePath === 'string' ? record.imagePath : null
  const exists = record.exists ?? record.imageExists
  if (path && exists === true) confirmedAssets.add(normalizeImageSrc(path))
  for (const value of Object.values(record)) collectConfirmed(value)
}

collectConfirmed(manifest)

/**
 * Product files the last scan confirmed on disk, keyed by product slug.
 * The database row can still point at the placeholder while the owner's photos
 * already exist (they are integrated before the row is updated), so the store
 * needs the disk truth and not only the stored array.
 */
const filesByProductSlug = (() => {
  const map = new Map<string, string[]>()
  const products = (manifest as { products?: Array<{ slug?: string; images?: Array<{ path?: string; exists?: boolean }> }> }).products
  for (const entry of products ?? []) {
    if (!entry?.slug) continue
    const files = (entry.images ?? [])
      .filter((image) => image?.exists === true && typeof image.path === 'string')
      .map((image) => normalizeImageSrc(image.path as string))
    if (files.length > 0) map.set(entry.slug, files)
  }
  return map
})()

/** Confirmed photo paths for one product slug (empty when it has none). */
export function productImageFiles(slug: string): string[] {
  return filesByProductSlug.get(slug) ?? []
}

/** True only for an image path the last image scan found on disk. */
export function assetExists(src: string): boolean {
  return confirmedAssets.has(normalizeImageSrc(src))
}

/** Extensions the owner may use on disk, in resolution order. */
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.svg']

/**
 * The scanned path for this image, trying the same filename with another
 * supported extension. Database rows still say `1.jpg` for files that were
 * saved as `1.webp`, and the renderer must not 404 over that.
 */
function confirmedVariant(src: string): string | null {
  const normalized = normalizeImageSrc(src)
  if (confirmedAssets.has(normalized)) return normalized
  const stem = normalized.replace(/\.[a-z0-9]+$/i, '')
  for (const ext of IMAGE_EXTENSIONS) {
    if (confirmedAssets.has(stem + ext)) return stem + ext
  }
  return null
}

/** True when a later scan will find a file for this path (remote URLs always count). */
export function assetFileExists(src: string): boolean {
  if (!src) return false
  if (isRemoteImage(src)) return true
  return confirmedVariant(src) !== null
}

/** The path to render for a stored image, corrected to the file that exists. */
export function resolveLocalAsset(src: string): string {
  if (!src) return src
  if (isRemoteImage(src)) return normalizeImageSrc(src)
  return confirmedVariant(src) ?? normalizeImageSrc(src)
}

/** The product's image at `index` (1-based), falling back to the placeholder. */
export function productImageAt(images: string[] | undefined, index = 1): string {
  const candidate = images?.[index - 1]
  if (!candidate) return PRODUCT_PLACEHOLDER
  return resolveLocalAsset(candidate)
}
