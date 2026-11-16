import brandsJson from '@/data/brands.json'
import faqsJson from '@/data/faqs.json'
import policiesJson from '@/data/policies.json'
import postsJson from '@/data/posts.json'
import slidesJson from '@/data/slides.json'
import statsJson from '@/data/stats.json'
import type { Brand, Faq, Policy, Post, Slide, Stat } from '@/lib/content'

/**
 * Mock editorial source (slides, brands, posts, stats, FAQs, policies).
 * Phase 2 moves these to Supabase behind the same async signatures.
 */

export async function getSlides(): Promise<Slide[]> {
  return slidesJson as Slide[]
}

export async function getBrands(): Promise<Brand[]> {
  return brandsJson as Brand[]
}

export async function getPosts(): Promise<Post[]> {
  const posts = postsJson as Post[]
  return [...posts].sort((a, b) => b.date.localeCompare(a.date))
}

export async function getLatestPosts(limit = 3): Promise<Post[]> {
  return (await getPosts()).slice(0, limit)
}

export async function getPost(slug: string): Promise<Post | null> {
  return (postsJson as Post[]).find((post) => post.slug === slug) ?? null
}

export async function getStats(): Promise<Stat[]> {
  return statsJson as Stat[]
}

export async function getFaqs(): Promise<Faq[]> {
  return faqsJson as Faq[]
}

export async function getPolicies(): Promise<Policy[]> {
  return policiesJson as Policy[]
}

export async function getPolicy(slug: string): Promise<Policy | null> {
  return (policiesJson as Policy[]).find((policy) => policy.slug === slug) ?? null
}
