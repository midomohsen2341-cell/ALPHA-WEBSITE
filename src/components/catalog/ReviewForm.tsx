'use client'

import { CheckCircle2, Star } from 'lucide-react'
import { useActionState, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { submitReview, type ReviewState } from '@/lib/reviews/actions'

/**
 * Review form. Nothing appears on the site after submitting: the server stores
 * the review with `is_approved = false` and a staff member approves it later.
 */
export function ReviewForm({ slug }: { slug: string }) {
  const t = useTranslations('products.detail.reviews')
  const locale = useLocale()
  const [state, action, pending] = useActionState<ReviewState | null, FormData>(submitReview, null)
  const [rating, setRating] = useState(5)

  const field =
    'w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink-soft/50 focus:border-brand/40'

  if (state?.ok) {
    return (
      <div role="status" className="rounded-card border border-line bg-surface p-6 shadow-card">
        <span className="grid size-11 place-items-center rounded-2xl bg-brand-tint text-brand">
          <CheckCircle2 className="size-5" aria-hidden="true" />
        </span>
        <h3 className="mt-4 text-base font-semibold text-ink">{t('pendingTitle')}</h3>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">{t('pending')}</p>
      </div>
    )
  }

  const errorText =
    state && !state.ok
      ? state.message === 'rate_limited'
        ? t('errors.rate')
        : state.message === 'invalid'
          ? t('errors.invalid')
          : state.message === 'unavailable'
            ? t('errors.unavailable')
            : t('errors.failed')
      : null

  return (
    <form action={action} className="rounded-card border border-line bg-surface p-6 shadow-card">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="rating" value={rating} />
      {/* Honeypot — hidden from people, filled by bots. */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="review-website">Website</label>
        <input id="review-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <h3 className="text-base font-semibold text-ink">{t('formTitle')}</h3>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{t('formNote')}</p>

      {errorText ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorText}
        </p>
      ) : null}

      <div className="mt-5 grid gap-4">
        <div>
          <label htmlFor="review-name" className="text-xs font-semibold text-ink">
            {t('name')}
          </label>
          <input
            id="review-name"
            name="name"
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
            placeholder={t('namePlaceholder')}
            className={`mt-1.5 ${field}`}
          />
        </div>

        <fieldset>
          <legend className="text-xs font-semibold text-ink">{t('rating')}</legend>
          <div className="mt-1.5 flex items-center gap-1" role="radiogroup" aria-label={t('rating')}>
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={rating === value}
                aria-label={t('ratingOption', { value })}
                onClick={() => setRating(value)}
                className="rounded-full p-1 text-amber-500 transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                <Star className={`size-6 ${value <= rating ? 'fill-current' : 'text-ink-soft/30'}`} aria-hidden="true" />
              </button>
            ))}
            <span className="ms-2 text-xs text-ink-soft">{t('ratingValue', { value: rating })}</span>
          </div>
        </fieldset>

        <div>
          <label htmlFor="review-comment" className="text-xs font-semibold text-ink">
            {t('comment')}
          </label>
          <textarea
            id="review-comment"
            name="comment"
            required
            minLength={10}
            maxLength={2000}
            rows={4}
            placeholder={t('commentPlaceholder')}
            className={`mt-1.5 resize-none ${field}`}
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-5 w-full rounded-full bg-brand-fill px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-fill-hover disabled:opacity-60 sm:w-auto"
      >
        {pending ? t('submitting') : t('submit')}
      </button>
    </form>
  )
}
