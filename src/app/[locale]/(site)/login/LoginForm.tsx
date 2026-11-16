'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { signInAction, type AuthState } from '@/lib/auth/actions'
import { authField, authLabel, AuthError, AuthSuccess } from '@/components/auth/AuthFormParts'

export function LoginForm({
  locale,
  signedOut,
  next,
}: {
  locale: string
  signedOut?: boolean
  /** Same-origin path to return to after sign-in (e.g. an admin page). */
  next?: string
}) {
  const t = useTranslations('auth')
  const [state, action, pending] = useActionState<AuthState | null, FormData>(signInAction, null)
  return (
    <form action={action} className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-card">
      <input type="hidden" name="locale" value={locale} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {signedOut ? <AuthSuccess message={t('signedOut')} /> : null}
      <AuthError code={state?.error} />
      <div><label className={authLabel} htmlFor="email">{t('email')}</label><input id="email" name="email" type="email" required className={`mt-1.5 ${authField}`} dir="ltr" autoComplete="email" /></div>
      <div><label className={authLabel} htmlFor="password">{t('password')}</label><input id="password" name="password" type="password" required className={`mt-1.5 ${authField}`} autoComplete="current-password" /></div>
      <button type="submit" disabled={pending} className="w-full rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white hover:bg-brand-fill-hover disabled:opacity-60">{pending ? '...' : t('signIn')}</button>
      <div className="flex flex-wrap justify-between gap-2 text-xs">
        <Link href="/forgot-password" className="font-semibold text-brand hover:underline">{t('forgot')}</Link>
        <span className="text-ink-soft">{t('noAccount')} <Link href="/signup" className="font-semibold text-brand hover:underline">{t('signUp')}</Link></span>
      </div>
    </form>
  )
}
