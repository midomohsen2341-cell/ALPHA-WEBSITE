'use server'

import { headers } from 'next/headers'
import { z } from 'zod'
import { checkRateLimit, hashIp } from '@/lib/rate-limit'
import { getProductIdBySlug } from '@/lib/reviews/queries'
import { createClient } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'

export type ReviewState = { ok: boolean; message: string }

const reviewSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9-]+$/, 'invalid slug'),
  name: z.string().trim().min(2).max(80),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(10).max(2000),
  locale: z.enum(['en', 'ar']).default('en'),
  /** Honeypot: real people never fill this in. */
  website: z.string().max(0).optional().or(z.literal('')),
})

async function clientKey(slug: string): Promise<string> {
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  return `review:${slug}:${await hashIp(ip)}`
}

/**
 * Publishes nothing: every review is stored with `is_approved = false` and only
 * appears after a staff member approves it in the database.
 *
 * The insert runs on the anonymous key: migration 000007 added
 * `reviews_insert_public_pending`, which lets anon insert only rows that are
 * unapproved, unowned (`user_id is null`) and within the length/rating bounds.
 * The client is intentionally cookie-less so a signed-in visitor's review is
 * stored the same pending way instead of being attributed to their account.
 * The action validates and rate-limits before it reaches the database, and it
 * never writes any field the visitor supplies other than the four below.
 */
export async function submitReview(_prev: ReviewState | null, formData: FormData): Promise<ReviewState> {
  const parsed = reviewSchema.safeParse({
    slug: formData.get('slug'),
    name: formData.get('name'),
    rating: formData.get('rating'),
    comment: formData.get('comment'),
    locale: formData.get('locale') || 'en',
    website: formData.get('website') || '',
  })
  if (!parsed.success) return { ok: false, message: 'invalid' }

  const rl = await checkRateLimit(await clientKey(parsed.data.slug), { limit: 3, windowMs: 60 * 60 * 1000 })
  if (!rl.ok) return { ok: false, message: 'rate_limited' }

  if (!isSupabaseConfigured()) return { ok: false, message: 'unavailable' }

  const productId = await getProductIdBySlug(parsed.data.slug)
  if (!productId) return { ok: false, message: 'unavailable' }

  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { error } = await supabase.from('reviews').insert({
      product_id: productId,
      author_name: parsed.data.name,
      rating: parsed.data.rating,
      body: parsed.data.comment,
      is_approved: false,
      user_id: null,
    })
    if (error) return { ok: false, message: 'failed' }
    return { ok: true, message: 'pending' }
  } catch {
    return { ok: false, message: 'failed' }
  }
}
