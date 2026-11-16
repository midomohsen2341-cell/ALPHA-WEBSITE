import { ShieldAlert } from 'lucide-react'
import { getTranslations } from 'next-intl/server'

/**
 * Shown when a staff member opens a section their role does not cover. The
 * matching server actions reject the same request, so this is only the visible
 * half of the check.
 */
export async function AdminDenied() {
  const t = await getTranslations('admin')
  return (
    <div className="rounded-card border border-line bg-surface p-6 text-center shadow-card">
      <div className="mx-auto grid size-11 place-items-center rounded-full bg-red-500/10">
        <ShieldAlert className="size-5 text-red-600" aria-hidden="true" />
      </div>
      <p className="mt-3 text-sm font-semibold text-ink">{t('form.errors.forbidden')}</p>
    </div>
  )
}
