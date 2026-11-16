'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { forgotPasswordAction, type AuthState } from '@/lib/auth/actions'
import { authField, authLabel, AuthError, AuthSuccess } from '@/components/auth/AuthFormParts'

export function ForgotForm({ locale }: { locale: string }) {
  const t = useTranslations('auth')
  const [state, action, pending] = useActionState<AuthState | null, FormData>(forgotPasswordAction, null)
  return (
    <form action={action} className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-card">
      <input type="hidden" name="locale" value={locale} />
      <AuthError code={state?.error} />
      {state?.ok ? <AuthSuccess message={state.message} /> : (
        <>
          <div><label className={authLabel} htmlFor="email">{t('email')}</label><input id="email" name="email" type="email" required className={`mt-1.5 ${authField}`} dir="ltr" autoComplete="email" /></div>
          <button type="submit" disabled={pending} className="w-full rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white hover:bg-brand-fill-hover disabled:opacity-60">{pending ? '...' : t('sendReset')}</button>
        </>
      )}
      <Link href="/login" className="block text-xs font-semibold text-brand hover:underline">{t('backToSignIn')}</Link>
    </form>
  )
}
