import { ArrowRight } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { formatDate, type Post } from '@/lib/content'
import { pick } from '@/lib/catalog'

/** Article card shared by the home page and the blog index. */
export async function PostCard({ post }: { post: Post }) {
  const locale = await getLocale()
  const t = await getTranslations('blog')
  const ta = await getTranslations('actions')

  return (
    <article className="group flex h-full flex-col rounded-card border border-line bg-white p-6 shadow-card transition duration-300 hover:-translate-y-1 hover:border-brand/25 hover:shadow-soft">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
        <span className="rounded-full bg-brand-tint px-2.5 py-0.5 font-semibold text-brand">
          {pick(post.category, locale)}
        </span>
        <time dateTime={post.date}>{formatDate(post.date, locale)}</time>
      </div>

      <h3 className="mt-4 text-base font-semibold leading-snug text-ink">{pick(post.title, locale)}</h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">{pick(post.excerpt, locale)}</p>

      <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-xs">
        <span className="text-ink-soft/70">{t('readingTime', { minutes: post.readingMinutes })}</span>
        <Link
          href={`/blog/${post.slug}`}
          className="inline-flex items-center gap-1.5 font-semibold text-brand transition hover:text-brand-dark"
        >
          {ta('readArticle')}
          <ArrowRight className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
      </div>
    </article>
  )
}
