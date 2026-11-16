'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { signUpAction, type AuthState } from '@/lib/auth/actions'
import { authField, authLabel, AuthError, AuthSuccess } from '@/components/auth/AuthFormParts'

export function SignupForm({ locale }: { locale: string }) {
  const t = useTranslations('auth')
  const [state, action, pending] = useActionState<AuthState | null, FormData>(signUpAction, null)
  return (
    <form action={action} className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-card">
      <input type="hidden" name="locale" value={locale} />
      <AuthError code={state?.error} />
      {state?.ok ? <AuthSuccess message={state.message} /> : (
        <>
          <div><label className={authLabel} htmlFor="fullName">{t('fullName')}</label><input id="fullName" name="fullName" required minLength={2} className={`mt-1.5 ${authField}`} autoComplete="name" /></div>
          <div><label className={authLabel} htmlFor="phone">{t('phone')}</label><input id="phone" name="phone" className={`mt-1.5 ${authField}`} dir="ltr" autoComplete="tel" /></div>
          <div><label className={authLabel} htmlFor="email">{t('email')}</label><input id="email" name="email" type="email" required className={`mt-1.5 ${authField}`} dir="ltr" autoComplete="email" /></div>
          <div><label className={authLabel} htmlFor="password">{t('password')}</label><input id="password" name="password" type="password" required minLength={8} className={`mt-1.5 ${authField}`} autoComplete="new-password" /></div>
          <div><label className={authLabel} htmlFor="confirmPassword">{t('confirmPassword')}</label><input id="confirmPassword" name="confirmPassword" type="password" required minLength={8} className={`mt-1.5 ${authField}`} autoComplete="new-password" /></div>
          <button type="submit" disabled={pending} className="w-full rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white hover:bg-brand-fill-hover disabled:opacity-60">{pending ? '...' : t('signUp')}</button>
        </>
      )}
      <p className="text-xs text-ink-soft">{t('haveAccount')} <Link href="/login" className="font-semibold text-brand hover:underline">{t('signIn')}</Link></p>
    </form>
  )
}
