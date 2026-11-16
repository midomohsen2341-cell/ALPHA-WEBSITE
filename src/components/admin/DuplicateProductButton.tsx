'use client'

import { Copy } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'
import { duplicateProductAction } from '@/lib/admin/actions'

/**
 * "Duplicate product" with an inline confirm step (no native dialog) and both
 * buttons disabled while the action runs. A failure is shown next to the
 * buttons; success redirects to the new draft, so no message is needed here.
 */
export function DuplicateProductButton({ id, locale }: { id: string; locale: string }) {
  const t = useTranslations('admin')
  const [pending, startTransition] = useTransition()
  const [armed, setArmed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = () => {
    setError(null)
    startTransition(async () => {
      const result = await duplicateProductAction(id, locale)
      if (result && !result.ok) {
        setError(result.error ?? 'failed')
        setArmed(false)
      }
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {armed ? (
        <>
          <span className="text-xs font-medium text-ink-soft">{t('products.duplicateConfirm')}</span>
          <button
            type="button"
            onClick={run}
            disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-fill px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Copy className="size-3.5" aria-hidden="true" />
            {pending ? t('form.saving') : t('products.duplicateYes')}
          </button>
          <button
            type="button"
            onClick={() => setArmed(false)}
            disabled={pending}
            className="rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink-soft transition hover:text-ink disabled:opacity-60"
          >
            {t('products.duplicateCancel')}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setArmed(true)}
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink transition hover:border-brand/30 hover:text-brand disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Copy className="size-3.5" aria-hidden="true" />
          {t('products.duplicate')}
        </button>
      )}
      {error ? (
        <p role="alert" className="text-[11px] font-medium text-red-600">
          {t.has(`form.errors.${error}`) ? t(`form.errors.${error}`) : t('form.errors.failed')}
        </p>
      ) : null}
    </div>
  )
}
