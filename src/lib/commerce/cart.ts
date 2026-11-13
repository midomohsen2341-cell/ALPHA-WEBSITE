import { effectiveUnitPrice, type CartItem } from './types'

export function cartSubtotal(items: CartItem[]): number {
  return items.reduce((sum, i) => sum + effectiveUnitPrice(i) * i.quantity, 0)
}

export function cartCount(items: CartItem[]): number {
  return items.reduce((sum, i) => sum + i.quantity, 0)
}

/** Clamp quantity to stock when stock is known (> -1 sentinel not used; undefined means unknown). */
export function clampQty(qty: number, stock?: number): number {
  const q = Math.max(1, Math.floor(qty || 1))
  if (typeof stock === 'number' && stock >= 0) return Math.min(q, Math.max(0, stock))
  return q
}

export function mergeCarts(guest: CartItem[], account: CartItem[]): CartItem[] {
  const map = new Map<string, CartItem>()
  for (const i of account) map.set(i.slug, { ...i })
  for (const g of guest) {
    const ex = map.get(g.slug)
    if (ex) {
      map.set(g.slug, { ...ex, quantity: clampQty(ex.quantity + g.quantity, ex.stock ?? g.stock) })
    } else {
      map.set(g.slug, { ...g })
    }
  }
  return Array.from(map.values()).filter((i) => i.quantity > 0)
}

export function validateStock(items: CartItem[]): { ok: boolean; issues: { slug: string; available?: number }[] } {
  const issues: { slug: string; available?: number }[] = []
  for (const i of items) {
    if (typeof i.stock === 'number' && i.stock >= 0 && i.quantity > i.stock) {
      issues.push({ slug: i.slug, available: i.stock })
    }
  }
  return { ok: issues.length === 0, issues }
}
