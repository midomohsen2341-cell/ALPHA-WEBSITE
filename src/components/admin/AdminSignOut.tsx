'use client'

import { LogOut } from 'lucide-react'
import { signOutAction } from '@/lib/auth/actions'

export function AdminSignOut({ locale, label }: { locale: string; label: string }) {
  return (
    <form action={signOutAction.bind(null, locale)}>
      <button
        type="submit"
        aria-label={label}
        title={label}
        className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-soft transition hover:border-brand/30 hover:text-brand sm:px-3"
      >
        <LogOut className="size-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">{label}</span>
      </button>
    </form>
  )
}
