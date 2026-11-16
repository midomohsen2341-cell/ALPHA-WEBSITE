'use client'

import { useActionState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { subscribeNewsletter, type FormState } from '@/lib/form-actions'

export function NewsletterForm() {
  const t = useTranslations('footer')
  const locale = useLocale()
  const [state, action, pending] = useActionState<FormState | null, FormData>(subscribeNewsletter, null)

  if (state?.ok) {
    return (
      <p role="status" className="mt-4 rounded-xl border border-white/15 bg-white/5 p-3 text-xs leading-relaxed text-on-inverse-soft">
        {state.message === 'subscribed' ? t('subscribed') : t('subscribed')}
      </p>
    )
  }

  return (
    <form action={action} className="mt-4">
      <input type="hidden" name="locale" value={locale} />
      <label htmlFor="newsletter-email" className="sr-only">
        {t('emailPlaceholder')}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row lg:flex-col xl:flex-row">
        <input
          id="newsletter-email"
          name="email"
          type="email"
          required
          dir="ltr"
          placeholder={t('emailPlaceholder')}
          className="w-full rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-white/40"
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-brand-solid transition hover:bg-brand-tint disabled:opacity-60"
        >
          {t('subscribe')}
        </button>
      </div>
      {state && !state.ok ? (
        <p role="alert" className="mt-2 text-xs text-red-200/90">
          {state.message === 'rate_limited' ? 'Please try again later.' : state.message === 'invalid_email' ? 'Please enter a valid email.' : 'Could not save right now. Try again or use WhatsApp.'}
        </p>
      ) : null}
    </form>
  )
}
