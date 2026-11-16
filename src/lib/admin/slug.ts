/**
 * Slug helpers for "duplicate product".
 *
 * Existing slug rules (form regex, Zod schema, DB check) allow lowercase ASCII
 * letters, digits and single dashes only, so a copy of a slug follows the same
 * alphabet. Anything else is dropped; a slug with no usable ASCII left falls
 * back to `product`, which the caller then makes unique.
 */

/** Maximum slug length enforced by the product schema. */
export const SLUG_MAX = 120

/** One dash-separated suffix: `copy` for the first copy, `copy-2`, `copy-3`, … */
export function copySuffix(attempt: number): string {
  return attempt <= 1 ? 'copy' : `copy-${attempt}`
}

/** Lowercases and strips everything outside `[a-z0-9-]`, collapsing dashes. */
export function toSlugBase(input: string): string {
  return String(input ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Truncates a base so `base-copy-N` still fits the schema maximum. */
function fit(base: string, suffix: string): string {
  const room = SLUG_MAX - suffix.length - 1
  const trimmed = base.slice(0, Math.max(1, room)).replace(/-+$/, '')
  return `${trimmed || 'product'}-${suffix}`
}

/**
 * First free `<base>-copy`, `<base>-copy-2`, `<base>-copy-3`, … given the slugs
 * that already exist. Uniqueness is resolved here, from a real read, instead of
 * relying on the database to reject an insert.
 *
 * Returns `null` when 1000 attempts are all taken, which the caller reports as
 * an error rather than guessing.
 */
export function nextCopySlug(base: string, taken: Iterable<string>): string | null {
  const used = new Set(Array.from(taken, (slug) => String(slug).toLowerCase()))
  const clean = toSlugBase(base) || 'product'
  for (let attempt = 1; attempt <= 1000; attempt += 1) {
    const candidate = fit(clean, copySuffix(attempt))
    if (!used.has(candidate)) return candidate
  }
  return null
}

/** Escapes `%`, `_` and `\` for a PostgREST `like` pattern. */
export function escapeLike(value: string): string {
  return String(value ?? '').replace(/([\\%_])/g, '\\$1')
}

/** True for a slug the product form and the database both accept. */
export function isValidSlug(value: string): boolean {
  return value.length <= SLUG_MAX && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}
