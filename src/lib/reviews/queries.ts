import 'server-only'

import { cache } from 'react'
import { createClient } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'

/**
 * Public product reviews.
 *
 * Only rows with `is_approved = true` are read (the RLS policy allows exactly
 * those, so the anon client can never see a pending review). Nothing here writes.
 */

export type Review = {
  id: string
  author: string
  rating: number
  body: string
  createdAt: string
}

export type ReviewSummary = {
  reviews: Review[]
  /** Number of approved reviews, not the number returned. */
  count: number
  /** Mean of approved ratings, 0 when there are none. */
  average: number
}

const EMPTY: ReviewSummary = { reviews: [], count: 0, average: 0 }

/** Anonymous client: public rows only, no cookies, safe in static renders. */
function anonClient() {
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** Database id of a published product, needed to join reviews. */
export const getProductIdBySlug = cache(async (slug: string): Promise<string | null> => {
  if (!isSupabaseConfigured()) return null
  try {
    const { data } = await anonClient().from('products').select('id').eq('slug', slug).maybeSingle()
    return (data?.id as string | undefined) ?? null
  } catch {
    return null
  }
})

/**
 * Approved reviews for one product, newest first, plus the aggregate.
 * Any failure degrades to "no reviews" instead of breaking the page.
 */
export const getApprovedReviews = cache(async (slug: string): Promise<ReviewSummary> => {
  const productId = await getProductIdBySlug(slug)
  if (!productId) return EMPTY

  try {
    const supabase = anonClient()

    // Ratings only: the aggregate must cover every approved review, not just the page.
    const { data: ratings } = await supabase
      .from('reviews')
      .select('rating')
      .eq('product_id', productId)
      .eq('is_approved', true)

    const values = (ratings ?? [])
      .map((row) => Number((row as { rating: unknown }).rating))
      .filter((value) => Number.isFinite(value) && value >= 1 && value <= 5)

    const { data: rows } = await supabase
      .from('reviews')
      .select('id,author_name,rating,body,created_at')
      .eq('product_id', productId)
      .eq('is_approved', true)
      .order('created_at', { ascending: false })
      .limit(20)

    const reviews: Review[] = (rows ?? []).map((row) => {
      const record = row as {
        id: string
        author_name: string | null
        rating: number
        body: string | null
        created_at: string
      }
      return {
        id: record.id,
        // A review without a name is shown as anonymous rather than empty.
        author: record.author_name?.trim() || '—',
        rating: Number(record.rating),
        body: record.body?.trim() ?? '',
        createdAt: record.created_at,
      }
    })

    const count = values.length
    const average = count ? Math.round((values.reduce((sum, v) => sum + v, 0) / count) * 10) / 10 : 0

    return { reviews, count, average }
  } catch {
    return EMPTY
  }
})
