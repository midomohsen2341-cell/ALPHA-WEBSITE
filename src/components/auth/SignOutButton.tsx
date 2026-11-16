'use client'

import { useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { signOutAction } from '@/lib/auth/actions'

export function SignOutButton({ locale }: { locale: string }) {
  const t = useTranslations('auth')
  const [pending, start] = useTransition()
  return (
    <button type="button" disabled={pending} onClick={() => start(async () => { await signOutAction(locale) })} className="rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink hover:border-red-200 hover:text-red-700 disabled:opacity-60">
      {pending ? '...' : t('signOut')}
    </button>
  )
}
