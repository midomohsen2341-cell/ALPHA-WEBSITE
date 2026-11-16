import brandsJson from '@/data/brands.json'
import faqsJson from '@/data/faqs.json'
import policiesJson from '@/data/policies.json'
import postsJson from '@/data/posts.json'
import slidesJson from '@/data/slides.json'
import statsJson from '@/data/stats.json'
import type { Brand, Faq, Policy, Post, Slide, Stat } from '@/lib/content'

/**
 * Sync exports of the shipped editorial files, for build-time consumers that
 * must not touch request-scoped Supabase clients (sitemap, robots, tests).
 * Pages keep using the async getters from `./content`.
 */
export const slides = slidesJson as Slide[]
export const brands = brandsJson as Brand[]
export const posts = [...(postsJson as Post[])].sort((a, b) => b.date.localeCompare(a.date))
export const stats = statsJson as Stat[]
export const faqs = faqsJson as Faq[]
export const policies = policiesJson as Policy[]
