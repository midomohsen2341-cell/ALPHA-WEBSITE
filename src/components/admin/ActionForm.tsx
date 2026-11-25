'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { cx } from '@/lib/cx'
import type { ActionResult } from '@/lib/admin/actions'

type Props = {
  action: (state: ActionResult | null, formData: FormData) => Promise<ActionResult>
  children: React.ReactNode
  submitLabel: string
  className?: string
  /** Optional compact button for table rows. */
  compact?: boolean
}

/**
 * Form wrapper around a server action. Shows validation/authorization errors as
 * an alert and success as a status message, both translated from the action's
 * error code. Buttons are disabled while the action is pending.
 */
export function ActionForm({ action, children, submitLabel, className, compact }: Props) {
  const t = useTranslations('admin.form')
  const [state, formAction, pending] = useActionState(action, null)

  return (
    <form action={formAction} className={cx('space-y-3', className)}>
      {children}
      <div className={cx('flex flex-wrap items-center gap-3', compact && 'justify-end')}>
        <button
          type="submit"
          disabled={pending}
          className={cx(
            'inline-flex items-center justify-center rounded-full bg-brand-fill font-semibold text-white transition hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:opacity-60',
            compact ? 'px-3 py-1.5 text-xs' : 'px-5 py-2.5 text-sm',
          )}
        >
          {pending ? t('saving') : submitLabel}
        </button>
        {state && !state.ok ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {t.has(`errors.${state.error}`) ? t(`errors.${state.error}`) : t('errors.failed')}
          </p>
        ) : null}
        {state?.ok ? (
          <p role="status" className="text-xs font-medium text-emerald-600">
            {t.has(`messages.${state.message}`) ? t(`messages.${state.message}`) : t('messages.saved')}
          </p>
        ) : null}
        {/*
          A success that still needs the operator's attention — for example a
          cancel that could not return stock. Same slot, amber, its own key
          namespace so it never reads as a failure.
        */}
        {state?.ok && state.warning ? (
          <p role="status" className="text-xs font-medium text-amber-600">
            {t.has(`warnings.${state.warning}`) ? t(`warnings.${state.warning}`) : state.warning}
          </p>
        ) : null}
      </div>
    </form>
  )
}
