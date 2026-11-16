import { existsSync } from 'node:fs'
import path from 'node:path'

/**
 * Owner-supplied artwork for the home page.
 *
 * `public/hero/` and `public/categories/` ship empty (only a `.gitkeep`), so the
 * page draws its own SVG artwork. When the owner drops a file in, it must be
 * used without a code change:
 *
 *   public/hero/slide-1.jpg      first hero slide
 *   public/hero/slide-2.jpg      second slide
 *   public/categories/pos.jpg    category card artwork for the `pos` slug
 *
 * The lookup runs on the server while the page is built, so adding a file needs
 * a rebuild — the same as any other content change — but no edit. Extensions are
 * tried in order, so `.jpg` is preferred and `.webp`/`.png` also work.
 *
 * This module is imported only by server components: `node:fs` must never reach
 * the browser bundle.
 */
const EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.svg']

/** True when the file for this public path exists on disk. */
export type ExistsFn = (publicPath: string) => boolean

/**
 * The first candidate path that exists, or null. Pure apart from the injected
 * `exists`, so the extension order is unit-tested without touching the disk.
 */
export function pickExistingPath(
  basePathWithoutExtension: string,
  exists: ExistsFn,
  extensions: readonly string[] = EXTENSIONS,
): string | null {
  for (const extension of extensions) {
    const candidate = `${basePathWithoutExtension}${extension}`
    if (exists(candidate)) return candidate
  }
  return null
}

const cache = new Map<string, string | null>()

const fileExists: ExistsFn = (publicPath) => {
  try {
    return existsSync(path.join(process.cwd(), 'public', publicPath))
  } catch {
    return false
  }
}

function lookup(directory: string, name: string): string | null {
  const key = `${directory}/${name}`
  const cached = cache.get(key)
  if (cached !== undefined) return cached
  const found = pickExistingPath(`/${directory}/${name}`, fileExists)
  cache.set(key, found)
  return found
}

/** Public path of the artwork for hero slide `index` (0-based), or null. */
export function heroSlideImage(index: number): string | null {
  if (!Number.isInteger(index) || index < 0) return null
  return lookup('hero', `slide-${index + 1}`)
}

/** Public path of the artwork for a category slug, or null. */
export function categoryImage(slug: string): string | null {
  if (!slug || /[^a-z0-9-]/i.test(slug)) return null
  return lookup('categories', slug)
}
