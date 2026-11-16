import { ArrowRight, UserRound } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { CoverImage } from '@/components/blog/CoverImage'
import { Link } from '@/i18n/navigation'
import type { BlogPostSummary } from '@/lib/blog/queries'
import { formatBlogDate } from '@/lib/blog/utils'

/** Article card shared by the blog index and the home page. */
export async function PostCard({ post }: { post: BlogPostSummary }) {
  const locale = await getLocale()
  const t = await getTranslations('blog')

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card transition duration-300 hover:-translate-y-1 hover:border-brand/25 hover:shadow-soft">
      <Link href={`/blog/${post.slug}`} className="relative block aspect-[16/9] overflow-hidden bg-muted" aria-hidden="true" tabIndex={-1}>
        <CoverImage
          slug={post.slug}
          coverImageUrl={post.coverImageUrl}
          title={post.title}
          className="h-full w-full object-cover transition duration-500 motion-safe:group-hover:scale-[1.03]"
        />
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
          {post.category ? (
            <span className="rounded-full bg-brand-tint px-2.5 py-0.5 font-semibold text-brand">{post.category}</span>
          ) : null}
          <time dateTime={post.publishedAt}>{formatBlogDate(post.publishedAt, locale)}</time>
          <span aria-hidden="true">·</span>
          <span>{t('readingTime', { minutes: post.readingMinutes })}</span>
        </div>

        <h3 className="mt-4 text-base font-semibold leading-snug text-ink">
          <Link href={`/blog/${post.slug}`} className="transition hover:text-brand">
            {post.title}
          </Link>
        </h3>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink-soft">{post.excerpt}</p>

        <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-xs">
          {post.authorName ? (
            <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-muted">
              <UserRound className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{post.authorName}</span>
            </span>
          ) : (
            <span aria-hidden="true" />
          )}
          <Link
            href={`/blog/${post.slug}`}
            className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-brand transition hover:text-brand-dark"
          >
            {t('readMore')}
            <ArrowRight className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  )
}
