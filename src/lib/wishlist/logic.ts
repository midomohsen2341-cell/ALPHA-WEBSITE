import type { CartItem } from '@/lib/commerce/types'

/**
 * A saved product. It is the cart item shape without a quantity, so "move to
 * cart" needs no refetch and the saved card can show price and stock offline.
 */
export type WishlistItem = Omit<CartItem, 'quantity'>

/** Adds the item when absent, removes it when present. */
export function toggleWishlistItem(items: WishlistItem[], item: WishlistItem): WishlistItem[] {
  const exists = items.some((entry) => entry.slug === item.slug)
  if (exists) return items.filter((entry) => entry.slug !== item.slug)
  return [...items, item]
}

export function isWishlisted(items: WishlistItem[], slug: string): boolean {
  return items.some((entry) => entry.slug === slug)
}

/**
 * Union of the guest list and the account list, guest first, duplicate slugs
 * collapsed. Used once on sign-in so the merge is idempotent: running it twice
 * produces the same list.
 */
export function mergeWishlists(guest: WishlistItem[], account: WishlistItem[]): WishlistItem[] {
  const merged = new Map<string, WishlistItem>()
  for (const item of guest) merged.set(item.slug, item)
  for (const item of account) {
    if (!merged.has(item.slug)) merged.set(item.slug, item)
  }
  return Array.from(merged.values())
}

/** Reads a stored value defensively: unknown shapes are dropped, not trusted. */
export function parseWishlist(raw: unknown): WishlistItem[] {
  if (!Array.isArray(raw)) return []
  const items: WishlistItem[] = []
  const seen = new Set<string>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const slug = typeof record.slug === 'string' ? record.slug : ''
    if (!slug || seen.has(slug)) continue
    const name = record.name as { en?: unknown; ar?: unknown } | undefined
    if (!name || typeof name.en !== 'string' || typeof name.ar !== 'string') continue
    seen.add(slug)
    items.push({
      slug,
      name: { en: name.en, ar: name.ar },
      price: typeof record.price === 'number' ? record.price : 0,
      discount: typeof record.discount === 'number' ? record.discount : undefined,
      image: typeof record.image === 'string' ? record.image : undefined,
      sku: typeof record.sku === 'string' ? record.sku : undefined,
      stock: typeof record.stock === 'number' ? record.stock : undefined,
    })
  }
  return items
}
