'use client'

import { CheckCircle2 } from 'lucide-react'
import { useActionState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { pick, type Category } from '@/lib/catalog'
import { submitSupportRequest, type FormState } from '@/lib/form-actions'

export function SupportForm({ categories }: { categories: Category[] }) {
  const t = useTranslations('support')
  const locale = useLocale()
  const [state, action, pending] = useActionState<FormState | null, FormData>(submitSupportRequest, null)

  const field =
    'w-full rounded-xl border border-line bg-white px-4 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink-soft/50 focus:border-brand/40'
  const label = 'text-xs font-semibold text-ink'

  if (state?.ok) {
    return (
      <div role="status" className="rounded-card border border-line bg-white p-6 shadow-card">
        <span className="grid size-11 place-items-center rounded-2xl bg-brand-tint text-brand">
          <CheckCircle2 className="size-5" aria-hidden="true" />
        </span>
        <h3 className="mt-4 text-base font-semibold text-ink">{t('submittedTitle')}</h3>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          {state.message === 'sent' ? t('submittedBody') : t('submittedBody')}
        </p>
        <a
          href={`/${locale}/support`}
          className="mt-5 inline-block rounded-full border border-line px-5 py-2.5 text-xs font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
        >
          {t('another')}
        </a>
      </div>
    )
  }

  const errorText =
    state && !state.ok
      ? state.message === 'rate_limited'
        ? 'Too many requests. Please try again in a few minutes.'
        : state.message === 'invalid'
          ? 'Please check the required fields and try again.'
          : 'Could not save your request right now. Please try again or contact us on WhatsApp.'
      : null

  return (
    <form action={action} className="rounded-card border border-line bg-white p-6 shadow-card">
      <input type="hidden" name="locale" value={locale} />
      <h2 className="text-base font-semibold text-ink">{t('formTitle')}</h2>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{t('formNote')}</p>

      {errorText ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorText}
        </p>
      ) : null}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-1">
          <label htmlFor="support-name" className={label}>
            {t('name')}
          </label>
          <input
            id="support-name"
            name="name"
            required
            minLength={2}
            autoComplete="name"
            placeholder={t('namePlaceholder')}
            className={`mt-1.5 ${field}`}
          />
        </div>

        <div className="sm:col-span-1">
          <label htmlFor="support-phone" className={label}>
            {t('phone')}
          </label>
          <input
            id="support-phone"
            name="phone"
            required
            type="tel"
            dir="ltr"
            inputMode="tel"
            autoComplete="tel"
            placeholder={t('phonePlaceholder')}
            className={`mt-1.5 ${field}`}
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="support-email" className={label}>
            {t('email')}
          </label>
          <input
            id="support-email"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="email"
            placeholder={t('emailPlaceholder')}
            className={`mt-1.5 ${field}`}
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="support-category" className={label}>
            {t('category')}
          </label>
          <select id="support-category" name="category" defaultValue="" className={`mt-1.5 ${field}`}>
            <option value="">{t('categoryPlaceholder')}</option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {pick(category.name, locale)}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="support-message" className={label}>
            {t('message')}
          </label>
          <textarea
            id="support-message"
            name="message"
            required
            minLength={10}
            rows={4}
            placeholder={t('messagePlaceholder')}
            className={`mt-1.5 resize-none ${field}`}
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="mt-5 w-full rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60 sm:w-auto"
      >
        {t('submit')}
      </button>
    </form>
  )
}
