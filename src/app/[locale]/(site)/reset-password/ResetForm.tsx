'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { resetPasswordAction, type AuthState } from '@/lib/auth/actions'
import { authField, authLabel, AuthError } from '@/components/auth/AuthFormParts'

export function ResetForm({ locale }: { locale: string }) {
  const t = useTranslations('auth')
  const [state, action, pending] = useActionState<AuthState | null, FormData>(resetPasswordAction, null)
  return (
    <form action={action} className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-card">
      <input type="hidden" name="locale" value={locale} />
      <AuthError code={state?.error} />
      <div><label className={authLabel} htmlFor="password">{t('password')}</label><input id="password" name="password" type="password" required minLength={8} className={`mt-1.5 ${authField}`} autoComplete="new-password" /></div>
      <div><label className={authLabel} htmlFor="confirmPassword">{t('confirmPassword')}</label><input id="confirmPassword" name="confirmPassword" type="password" required minLength={8} className={`mt-1.5 ${authField}`} autoComplete="new-password" /></div>
      <button type="submit" disabled={pending} className="w-full rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white hover:bg-brand-fill-hover disabled:opacity-60">{pending ? '...' : t('resetPassword')}</button>
    </form>
  )
}
