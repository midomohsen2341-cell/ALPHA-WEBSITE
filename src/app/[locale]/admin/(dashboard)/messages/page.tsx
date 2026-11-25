import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ActionForm } from '@/components/admin/ActionForm'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { updateMessageStatusAction } from '@/lib/admin/actions'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { listMessages, MESSAGE_STATUSES } from '@/lib/admin/queries'

export default async function AdminMessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ status?: string; page?: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const sp = await searchParams

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.handleMessages(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const page = Number(sp.page ?? '1')
  const data = await listMessages({ status: sp.status, page: Number.isFinite(page) ? page : 1 })

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('messages.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('messages.description')}</p>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-2 rounded-card border border-line bg-surface p-3 shadow-card">
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
          {t('messages.currentStatus')}
          <select name="status" defaultValue={sp.status ?? ''} className="rounded-full border border-line bg-surface px-3 py-2 text-sm text-ink">
            <option value="">{t('common.all')}</option>
            {MESSAGE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`messages.status_${status}`)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-full bg-brand-fill px-5 py-2 text-sm font-semibold text-white">
          {t('common.apply')}
        </button>
      </form>

      {data.rows.length === 0 ? (
        <p className="rounded-card border border-line bg-surface px-4 py-10 text-center text-sm text-ink-soft">
          {t('messages.empty')}
        </p>
      ) : (
        <ul className="space-y-3">
          {data.rows.map((message) => (
            <li key={message.id} className="rounded-card border border-line bg-surface p-4 shadow-card">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{message.name}</span>
                <StatusBadge value={message.status} label={t(`messages.status_${message.status}`)} />
                <span className="text-[11px] text-ink-soft" dir="ltr">
                  {new Date(message.created_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-GB')}
                </span>
                <span className="ms-auto text-[11px] text-ink-soft" dir="ltr">
                  {message.locale.toUpperCase()}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-ink-soft" dir="ltr">
                {message.email ? <span>{message.email}</span> : null}
                {message.phone ? <span>{message.phone}</span> : null}
              </div>
              <p className="mt-2 text-xs font-semibold text-ink">{message.subject || t('messages.noSubject')}</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{message.message}</p>

              <div className="mt-3 flex flex-wrap gap-2">
                {(['read', 'replied', 'archived'] as const)
                  .filter((status) => status !== message.status)
                  .map((status) => (
                    <ActionForm key={status} action={updateMessageStatusAction} submitLabel={t(`messages.status_${status}`)} compact>
                      <input type="hidden" name="id" value={message.id} />
                      <input type="hidden" name="status" value={status} />
                      <input type="hidden" name="locale" value={locale} />
                    </ActionForm>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
