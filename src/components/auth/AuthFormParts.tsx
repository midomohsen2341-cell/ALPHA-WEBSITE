'use client'

import { useTranslations } from 'next-intl'

export const authField = 'w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink outline-none transition focus:border-brand/40 focus:ring-2 focus:ring-brand/15'
export const authLabel = 'text-xs font-semibold text-ink'

export function AuthError({ code }: { code?: string }) {
  const t = useTranslations('auth.errors')
  if (!code) return null
  const key = ['invalid','invalidEmail','weakPassword','mismatch','required','rate','generic','config','samePassword'].includes(code) ? code : 'generic'
  return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{t(key as any)}</p>
}

export function AuthSuccess({ message }: { message?: string }) {
  const t = useTranslations('auth')
  if (!message) return null
  return <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{message === 'checkEmail' ? t('checkEmail') : message}</p>
}
