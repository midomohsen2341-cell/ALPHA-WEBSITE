import { Star } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { ReviewForm } from '@/components/catalog/ReviewForm'
import { formatDate } from '@/lib/content'
import type { ReviewSummary } from '@/lib/reviews/queries'

/** Five star row; the empty ones keep the shape without claiming a rating. */
function Stars({ value, label }: { value: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`size-3.5 ${star <= Math.round(value) ? 'fill-current text-amber-500' : 'text-ink-soft/25'}`}
          aria-hidden="true"
        />
      ))}
    </span>
  )
}

/**
 * Reviews block. The aggregate and the star rows only render when at least one
 * approved review exists — there is no invented rating on this page.
 */
export async function ReviewsSection({ slug, summary }: { slug: string; summary: ReviewSummary }) {
  const t = await getTranslations('products.detail.reviews')
  const locale = await getLocale()

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="mt-16 scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="reviews-title" className="text-lg font-semibold text-ink">
            {t('title')}
          </h2>
          {summary.count > 0 ? (
            <p className="mt-1 flex items-center gap-2 text-sm text-ink-soft">
              <Stars value={summary.average} label={t('stars', { rating: summary.average })} />
              <span>
                {summary.average} / 5 · {t('basedOn', { count: summary.count })}
              </span>
            </p>
          ) : null}
        </div>
      </div>

      {summary.reviews.length > 0 ? (
        <ul className="mt-5 grid gap-3">
          {summary.reviews.map((review) => (
            <li key={review.id} className="rounded-card border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="text-sm font-semibold text-ink">{review.author}</p>
                <Stars value={review.rating} label={t('stars', { rating: review.rating })} />
                <time dateTime={review.createdAt} className="text-xs text-ink-muted">
                  {formatDate(review.createdAt.slice(0, 10), locale)}
                </time>
              </div>
              {review.body ? <p className="mt-2 text-sm leading-relaxed text-ink-soft">{review.body}</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-card border border-line bg-muted/40 p-5 text-sm text-ink-soft">{t('empty')}</p>
      )}

      <div className="mt-6 max-w-2xl">
        <ReviewForm slug={slug} />
      </div>
    </section>
  )
}
