import { cache } from 'react'
import { createClient } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'
import { bodyToMarkdown, localizedField, localizedParagraphs, readingTime } from './utils'

/**
 * Reads for the public blog.
 *
 * The `blog_posts` table is public under RLS for published rows, so every read
 * uses a cookie-less anon client: no session, no cache poisoning through
 * `cookies()`, and pages stay static/ISR. A missing table, network failure or
 * empty result set is reported as "no posts" rather than an error.
 *
 * Column reality check: the deployed table stores `title`, `excerpt` and `body`
 * as bilingual JSON, `status` instead of `is_published`, and has no `category`
 * or `tags` column — so `category` is `null` and `tags` is empty unless those
 * columns are added later. Nothing is invented to fill them.
 */

export const BLOG_PAGE_SIZE = 9

export type BlogPostSummary = {
  id: string
  slug: string
  title: string
  excerpt: string
  coverImageUrl: string | null
  category: string | null
  authorName: string | null
  /** ISO timestamp from `published_at`. */
  publishedAt: string
  tags: string[]
  readingMinutes: number
}

export type BlogPost = BlogPostSummary & {
  /** Localized markdown source built from the stored paragraph array. */
  body: string
  bodyParagraphs: string[]
}

export type BlogPostPage = {
  posts: BlogPostSummary[]
  page: number
  perPage: number
  total: number
  totalPages: number
}

type BlogRow = {
  id: string
  slug: string
  title: unknown
  excerpt: unknown
  body: unknown
  cover_image_url: string | null
  author_name: string | null
  status: string | null
  published_at: string | null
  category?: string | null
  tags?: string[] | null
}

const SELECT =
  'id,slug,title,excerpt,body,cover_image_url,author_name,status,published_at'

function anonClient() {
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function publishedQuery() {
  return anonClient()
    .from('blog_posts')
    .select(SELECT)
    .eq('status', 'published')
    .not('published_at', 'is', null)
    .lte('published_at', new Date().toISOString())
    .order('published_at', { ascending: false })
}

function mapRow(row: BlogRow, locale: string): BlogPost {
  const bodyParagraphs = localizedParagraphs(row.body, locale)
  const body = bodyToMarkdown(row.body, locale)
  return {
    id: row.id,
    slug: row.slug,
    title: localizedField(row.title, locale),
    excerpt: localizedField(row.excerpt, locale),
    coverImageUrl: row.cover_image_url?.trim() || null,
    category: typeof row.category === 'string' && row.category.trim() ? row.category.trim() : null,
    authorName: row.author_name?.trim() || null,
    publishedAt: row.published_at ?? '',
    tags: Array.isArray(row.tags) ? row.tags.filter((tag) => typeof tag === 'string' && tag.trim()) : [],
    readingMinutes: readingTime(body),
    body,
    bodyParagraphs,
  }
}

function toSummary(post: BlogPost): BlogPostSummary {
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    coverImageUrl: post.coverImageUrl,
    category: post.category,
    authorName: post.authorName,
    publishedAt: post.publishedAt,
    tags: post.tags,
    readingMinutes: post.readingMinutes,
  }
}

/** One page of published posts, newest first. */
export const getPublishedPosts = cache(
  async ({
    locale,
    page = 1,
    perPage = BLOG_PAGE_SIZE,
  }: {
    locale: string
    page?: number
    perPage?: number
  }): Promise<BlogPostPage> => {
    const size = Math.max(1, Math.floor(perPage))
    const current = Math.max(1, Math.floor(page))
    const empty: BlogPostPage = { posts: [], page: current, perPage: size, total: 0, totalPages: 1 }
    if (!isSupabaseConfigured()) return empty

    try {
      const from = (current - 1) * size
      const { data, error, count } = await publishedQuery().range(from, from + size - 1)
      if (error || !Array.isArray(data)) return empty
      const total = typeof count === 'number' ? count : data.length
      return {
        posts: (data as BlogRow[]).map((row) => toSummary(mapRow(row, locale))),
        page: current,
        perPage: size,
        total,
        totalPages: Math.max(1, Math.ceil(total / size)),
      }
    } catch {
      return empty
    }
  },
)

/** Full post for the detail page, or null when it is not published. */
export const getPostBySlug = cache(async (slug: string, locale: string): Promise<BlogPost | null> => {
  if (!isSupabaseConfigured() || !slug) return null
  try {
    const { data, error } = await publishedQuery().eq('slug', slug).maybeSingle()
    if (error || !data) return null
    return mapRow(data as BlogRow, locale)
  } catch {
    return null
  }
})

/** Newest posts for the home page. */
export const getLatestPosts = cache(async (limit: number, locale: string): Promise<BlogPostSummary[]> => {
  const size = Math.max(1, Math.floor(limit))
  if (!isSupabaseConfigured()) return []
  try {
    const { data, error } = await publishedQuery().limit(size)
    if (error || !Array.isArray(data)) return []
    return (data as BlogRow[]).map((row) => toSummary(mapRow(row, locale)))
  } catch {
    return []
  }
})

/**
 * Other published posts for the "related" grid. The table has no category
 * column yet, so `category` is accepted for the day it does and, while it is
 * null, related posts fall back to the most recent others (never invented).
 */
export const getRelatedPosts = cache(
  async (slug: string, category: string | null, locale: string, limit = 3): Promise<BlogPostSummary[]> => {
    const size = Math.max(1, Math.floor(limit))
    if (!isSupabaseConfigured() || !slug) return []
    try {
      let query = publishedQuery().neq('slug', slug)
      if (category) query = query.eq('category', category)
      const { data, error } = await query.limit(size)
      if (error || !Array.isArray(data)) return []
      return (data as BlogRow[]).map((row) => toSummary(mapRow(row, locale)))
    } catch {
      return []
    }
  },
)

/** Slugs of every published post, for `generateStaticParams`. */
export const getPublishedSlugs = cache(async (): Promise<string[]> => {
  if (!isSupabaseConfigured()) return []
  try {
    const { data, error } = await anonClient()
      .from('blog_posts')
      .select('slug')
      .eq('status', 'published')
      .not('published_at', 'is', null)
      .lte('published_at', new Date().toISOString())
      .order('published_at', { ascending: false })
    if (error || !Array.isArray(data)) return []
    return (data as { slug: string }[]).map((row) => row.slug).filter(Boolean)
  } catch {
    return []
  }
})
