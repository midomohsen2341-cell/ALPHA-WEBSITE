'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { FileSpreadsheet } from 'lucide-react'
import { importProductCsvAction, type CsvImportState } from '@/lib/admin/actions'

/**
 * Two-step CSV import: preview validates the file and shows what would change,
 * apply repeats the validation and writes it. Both steps run the same server
 * action, which re-checks the role on every request.
 */
export function CsvImportForm() {
  const t = useTranslations('admin.csv')
  const [state, action, pending] = useActionState<CsvImportState | null, FormData>(importProductCsvAction, null)

  const plan = state?.plan
  const issues = plan?.issues ?? []

  return (
    <form action={action} className="mt-3 space-y-3">
      <p className="text-[11px] leading-relaxed text-ink-soft/80">{t('importHint')}</p>
      <p className="rounded-xl bg-muted/60 px-3 py-2 font-mono text-[11px] text-ink-soft" dir="ltr">
        {t('columnsHint')}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink-soft transition hover:border-brand/30 hover:text-brand">
          <FileSpreadsheet className="size-3.5" aria-hidden="true" />
          {t('chooseFile')}
          <input type="file" name="file" accept=".csv,text/csv" required className="sr-only" />
        </label>
        <button
          type="submit"
          name="intent"
          value="preview"
          disabled={pending}
          className="rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink transition hover:border-brand/30 hover:text-brand disabled:opacity-60"
        >
          {t('preview')}
        </button>
        <button
          type="submit"
          name="intent"
          value="apply"
          disabled={pending}
          className="rounded-full bg-brand-fill px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-fill-hover disabled:opacity-60"
        >
          {t('apply')}
        </button>
      </div>

      {state && !state.ok ? (
        <p role="alert" className="text-xs font-medium text-red-600">
          {t.has(`err_${state.error}`) ? t(`err_${state.error}`) : t('err_failed')}
        </p>
      ) : null}

      {plan ? (
        <div className="rounded-xl border border-line bg-muted/30 p-3 text-xs">
          <p className="font-semibold text-ink">
            {t(`summary${plan.applied ? 'Applied' : 'Preview'}`, {
              rows: plan.rows,
              updates: plan.updates,
              applied: plan.appliedCount ?? 0,
            })}
          </p>

          {plan.skipped && plan.skipped.length > 0 ? (
            <p className="mt-1 text-amber-700 dark:text-amber-400">
              {t('skipped', { count: plan.skipped.length })}: <span dir="ltr">{plan.skipped.join(', ')}</span>
            </p>
          ) : null}

          {issues.length > 0 ? (
            <ul className="mt-2 space-y-1 text-ink-soft">
              {issues.slice(0, 8).map((issue, index) => (
                <li key={`${issue.line}-${issue.message}-${index}`}>
                  {issue.line > 0 ? `${t('line')} ${issue.line}: ` : ''}
                  {t.has(`issue_${issue.message}`) ? t(`issue_${issue.message}`) : issue.message}
                </li>
              ))}
              {issues.length > 8 ? <li>{t('moreIssues', { count: issues.length - 8 })}</li> : null}
            </ul>
          ) : null}

          {!plan.applied && plan.updates > 0 ? (
            <p className="mt-2 text-[11px] text-ink-soft/70">{t('applyHint')}</p>
          ) : null}
        </div>
      ) : null}
    </form>
  )
}
