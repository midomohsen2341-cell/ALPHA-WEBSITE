import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ActionForm } from '@/components/admin/ActionForm'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { updateStaffRoleAction } from '@/lib/admin/actions'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { listStaff } from '@/lib/admin/queries'

const STAFF_ROLES = ['admin', 'editor', 'support', 'customer'] as const

export default async function AdminStaffPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.manageStaff(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const staff = await listStaff()

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('staff.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('staff.description')}</p>
      </header>

      <p className="rounded-card border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
        {t('staff.provisionNote')}
      </p>

      <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        {staff.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-soft">{t('staff.empty')}</p>
        ) : (
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b border-line bg-muted/40 text-[11px] uppercase tracking-wide text-ink-soft">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t('staff.name')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('staff.role')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('staff.since')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {staff.map((member) => {
                const isSelf = member.id === access.session.userId
                return (
                  <tr key={member.id}>
                    <td className="px-3 py-2">
                      <div className="font-medium text-ink">{member.full_name || t('common.none')}</div>
                      <div className="text-[10px] text-ink-soft" dir="ltr">
                        {member.id.slice(0, 8)}…
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[11px] font-semibold text-brand">
                        {t(`roles.${member.role}`)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-ink-soft" dir="ltr">
                      {new Date(member.created_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-GB')}
                    </td>
                    <td className="px-3 py-2">
                      {isSelf ? (
                        <p className="text-end text-[11px] text-ink-soft/70">{t('staff.selfNote')}</p>
                      ) : (
                        <ActionForm action={updateStaffRoleAction} submitLabel={t('staff.save')} compact>
                          <input type="hidden" name="profileId" value={member.id} />
                          <input type="hidden" name="locale" value={locale} />
                          <label className="sr-only" htmlFor={`role-${member.id}`}>
                            {t('staff.role')}
                          </label>
                          <select
                            id={`role-${member.id}`}
                            name="role"
                            defaultValue={member.role}
                            className="rounded-xl border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                          >
                            {STAFF_ROLES.map((role) => (
                              <option key={role} value={role}>
                                {t(`roles.${role}`)}
                              </option>
                            ))}
                          </select>
                        </ActionForm>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
