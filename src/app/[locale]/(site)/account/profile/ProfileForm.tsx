'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { updateProfileAction, type AuthState } from '@/lib/auth/actions'
import { authField, authLabel, AuthError } from '@/components/auth/AuthFormParts'

export function ProfileForm({ locale, defaultFullName, defaultPhone, email }: { locale: string; defaultFullName: string; defaultPhone: string; email: string }) {
  const t = useTranslations('auth')
  const ta = useTranslations('actions')
  const [state, action, pending] = useActionState<AuthState | null, FormData>(updateProfileAction, null)
  return (
    <form action={action} className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-card">
      <input type="hidden" name="locale" value={locale} />
      <AuthError code={state?.error} />
      {state?.ok ? <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">Saved.</p> : null}
      <div><label className={authLabel} htmlFor="email">{t('email')}</label><input id="email" value={email} disabled className={`mt-1.5 ${authField} bg-muted/40`} dir="ltr" /></div>
      <div><label className={authLabel} htmlFor="fullName">{t('fullName')}</label><input id="fullName" name="fullName" defaultValue={defaultFullName} required minLength={2} className={`mt-1.5 ${authField}`} /></div>
      <div><label className={authLabel} htmlFor="phone">{t('phone')}</label><input id="phone" name="phone" defaultValue={defaultPhone} className={`mt-1.5 ${authField}`} dir="ltr" /></div>
      <button type="submit" disabled={pending} className="w-full rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white hover:bg-brand-fill-hover disabled:opacity-60">{pending ? '...' : ta('save')}</button>
    </form>
  )
}
