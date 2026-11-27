import { getTranslations, setRequestLocale } from 'next-intl/server'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { Pagination } from '@/components/admin/Pagination'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { listAudit } from '@/lib/admin/queries'

export default async function AdminAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ page?: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const sp = await searchParams

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.viewAudit(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const page = Number(sp.page ?? '1')
  const data = await listAudit(Number.isFinite(page) ? page : 1)

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('audit.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('audit.description')}</p>
      </header>

      {!data.available ? (
        <p className="rounded-card border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
          {t('audit.unavailable')}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        {data.rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-soft">{t('audit.empty')}</p>
        ) : (
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line bg-muted/40 text-[11px] uppercase tracking-wide text-ink-soft">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t('audit.at')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('audit.actor')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('audit.action')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('audit.target')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('audit.summary')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.rows.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-3 py-2 text-[11px] text-ink-soft" dir="ltr">
                    {new Date(entry.created_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-GB')}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-ink-soft" dir="ltr">
                    {entry.actor_email ?? t('common.none')}
                    {entry.actor_role ? <span className="ms-1 text-ink-soft/60">({entry.actor_role})</span> : null}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink" dir="ltr">
                    {entry.action}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink-soft" dir="ltr">
                    {entry.target_table}
                    {entry.target_id ? ` · ${entry.target_id.slice(0, 8)}` : ''}
                  </td>
                  <td className="px-3 py-2 text-xs text-ink-soft">{entry.summary ?? t('common.none')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination
        page={data.page}
        pages={data.pages}
        total={data.total}
        basePath="/admin/audit"
        query={{}}
        labels={{
          prev: t('pagination.prev'),
          next: t('pagination.next'),
          // Raw templates: `Pagination` fills {page}/{pages}/{total} itself.
          pageInfo: t.raw('pagination.pageInfo') as string,
          total: t.raw('pagination.total') as string,
        }}
      />
    </div>
  )
}
