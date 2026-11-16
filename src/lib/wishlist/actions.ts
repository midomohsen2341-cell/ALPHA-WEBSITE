'use server'

import { headers } from 'next/headers'
import { z } from 'zod'
import { checkRateLimit, hashIp } from '@/lib/rate-limit'
import type { LocalizedText } from '@/lib/catalog'
import { isProductVisible } from '@/lib/data/catalog'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'
import type { WishlistItem } from '@/lib/wishlist/logic'

/**
 * Account wishlist. Guests never reach the database: their list lives in
 * localStorage, and only a signed-in request can read or write rows (RLS policy
 * `wishlist_own`). Every call is a no-op for anonymous visitors.
 */

async function currentUser() {
  if (!isSupabaseConfigured()) return { supabase: null, userId: null as string | null }
  try {
    const supabase = await createClient()
    const { data } = await supabase.auth.getUser()
    return { supabase, userId: data.user?.id ?? null }
  } catch {
    return { supabase: null, userId: null }
  }
}

type SavedRow = {
  products:
    | {
        slug: string
        name: LocalizedText | null
        price: number | string | null
        discount_percent: number | string | null
        images: string[] | null
        sku: string | null
        stock: number | null
      }
    | Array<{
        slug: string
        name: LocalizedText | null
        price: number | string | null
        discount_percent: number | string | null
        images: string[] | null
        sku: string | null
        stock: number | null
      }>
    | null
}

/**
 * Saved products with the data the card needs. `signedIn` lets the client skip
 * the write path entirely for guests.
 */
export async function getAccountWishlist(): Promise<{ signedIn: boolean; items: WishlistItem[] }> {
  const { supabase, userId } = await currentUser()
  if (!supabase || !userId) return { signedIn: false, items: [] }

  try {
    const { data, error } = await supabase
      .from('wishlist')
      .select('products(slug,name,price,discount_percent,images,sku,stock)')
      .eq('user_id', userId)
    if (error || !data) return { signedIn: true, items: [] }

    const items: WishlistItem[] = []
    for (const row of data as unknown as SavedRow[]) {
      const rel = Array.isArray(row.products) ? row.products[0] : row.products
      if (!rel?.slug || !rel.name) continue
      // A saved row can outlive the product's visibility: RLS hides drafts, but a
      // published row that lost its photos must not come back through the
      // account list either. Same guard as the catalogue, one rule.
      const images = Array.isArray(rel.images) ? rel.images : []
      if (!isProductVisible({ slug: rel.slug, images })) continue
      items.push({
        slug: rel.slug,
        name: rel.name,
        price: Number(rel.price ?? 0),
        discount: rel.discount_percent ? Number(rel.discount_percent) : undefined,
        image: images.length > 0 ? images[0] : undefined,
        sku: rel.sku ?? undefined,
        stock: typeof rel.stock === 'number' ? rel.stock : undefined,
      })
    }
    return { signedIn: true, items }
  } catch {
    return { signedIn: false, items: [] }
  }
}

const slugList = z.array(z.string().regex(/^[a-z0-9-]+$/)).max(200)

/**
 * Makes the account list match `slugs` exactly: missing rows are added, rows the
 * customer removed are deleted. Safe to call repeatedly — the unique
 * `(user_id, product_id)` constraint plus `ignoreDuplicates` keep it idempotent.
 */
export async function syncAccountWishlist(slugs: string[]): Promise<{ ok: boolean }> {
  const parsed = slugList.safeParse(slugs)
  if (!parsed.success) return { ok: false }

  const { supabase, userId } = await currentUser()
  if (!supabase || !userId) return { ok: true }

  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  const rl = await checkRateLimit(`wishlist:${await hashIp(ip)}`, { limit: 120, windowMs: 10 * 60 * 1000 })
  if (!rl.ok) return { ok: false }

  try {
    const wanted = Array.from(new Set(parsed.data))
    const { data: products } = await supabase.from('products').select('id,slug').in('slug', wanted)
    const idBySlug = new Map<string, string>((products ?? []).map((row) => [row.slug as string, row.id as string]))

    const rows = wanted
      .map((slug) => idBySlug.get(slug))
      .filter((id): id is string => Boolean(id))
      .map((productId) => ({ user_id: userId, product_id: productId }))

    if (rows.length > 0) {
      const { error } = await supabase
        .from('wishlist')
        .upsert(rows, { onConflict: 'user_id,product_id', ignoreDuplicates: true })
      if (error) return { ok: false }
    }

    const keep = new Set(rows.map((row) => row.product_id))
    const { data: current, error: readError } = await supabase
      .from('wishlist')
      .select('id,product_id')
      .eq('user_id', userId)
    if (readError) return { ok: false }

    const stale = (current ?? [])
      .filter((row) => !keep.has(row.product_id as string))
      .map((row) => row.id as string)
    if (stale.length > 0) {
      const { error } = await supabase.from('wishlist').delete().in('id', stale)
      if (error) return { ok: false }
    }

    return { ok: true }
  } catch {
    return { ok: false }
  }
}
