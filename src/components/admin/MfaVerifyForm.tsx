'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { verifyTotpAction } from '@/lib/auth/mfa-actions'
import { Input } from '@/components/ui/Field'

/**
 * The challenge for a staff account that already has a verified factor.
 *
 * `next` is the dashboard path that sent the visitor here. It is re-validated
 * on the server before the redirect, so a tampered value can only land on the
 * dashboard home.
 */
export function MfaVerifyForm({ locale, next }: { locale: string; next: string }) {
  const t = useTranslations('admin.mfa')
  const [state, submitCode, pending] = useActionState(verifyTotpAction, null)

  return (
    <form action={submitCode} className="space-y-4">
      <p className="text-sm leading-relaxed text-ink-soft">{t('verifyBody')}</p>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      <Input
        id="mfa-code"
        name="code"
        label={t('codeLabel')}
        hint={t('codeHint')}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        required
        autoFocus
        dir="ltr"
        placeholder="123 456"
        className="text-center font-mono text-lg tracking-[0.4em]"
      />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex w-full items-center justify-center rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? t('working') : t('submitVerify')}
      </button>
      {state && !state.ok ? (
        <p role="alert" className="text-xs font-medium text-red-600">
          {t.has(`errors.${state.error}`) ? t(`errors.${state.error}`) : t('errors.generic')}
        </p>
      ) : null}
    </form>
  )
}
