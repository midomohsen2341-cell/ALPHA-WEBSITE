'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { requestOrderCancel } from '@/lib/commerce/actions'

export function CancelOrderButton({ orderId }: { orderId: string }) {
  const t = useTranslations('order')
  const ta = useTranslations('actions')
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => { await requestOrderCancel(orderId); router.refresh() })}
      className="rounded-full border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
    >
      {pending ? '...' : (t('cancelRequest') || ta('cancelRequest'))}
    </button>
  )
}
