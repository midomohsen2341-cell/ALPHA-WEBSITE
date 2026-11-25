import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ActionForm } from '@/components/admin/ActionForm'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { updateCommerceSettingsAction, updateCompanySettingsAction } from '@/lib/admin/actions'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { getSettings } from '@/lib/admin/queries'

const input = 'rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand/40'
const label = 'flex flex-col gap-1 text-xs font-medium text-ink-soft'

export default async function AdminSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.manageSettings(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const settings = await getSettings()
  const site = settings.site ?? {}
  const commerce = settings.commerce ?? {}
  const value = (key: string) => (typeof site[key] === 'string' ? (site[key] as string) : '')
  const threshold = typeof commerce.freeShippingThreshold === 'number' ? commerce.freeShippingThreshold : 0

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('settings.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('settings.description')}</p>
      </header>

      <ActionForm
        action={updateCompanySettingsAction}
        submitLabel={t('settings.save')}
        className="rounded-card border border-line bg-surface p-4 shadow-card"
      >
        <input type="hidden" name="locale" value={locale} />
        <div>
          <h2 className="text-sm font-semibold text-ink">{t('settings.companyTitle')}</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-soft/80">{t('settings.companyNote')}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            {t('settings.nameEn')}
            <input name="nameEn" defaultValue={value('nameEn')} className={input} dir="ltr" maxLength={120} />
          </label>
          <label className={label}>
            {t('settings.nameAr')}
            <input name="nameAr" defaultValue={value('nameAr')} className={input} dir="rtl" maxLength={120} />
          </label>
          <label className={label}>
            {t('settings.hotline')}
            <input name="hotline" defaultValue={value('hotline')} className={input} dir="ltr" maxLength={40} />
          </label>
          <label className={label}>
            {t('settings.whatsapp')}
            <input name="whatsapp" defaultValue={value('whatsapp')} className={input} dir="ltr" maxLength={40} />
          </label>
          <label className={label}>
            {t('settings.email')}
            <input name="email" type="email" defaultValue={value('email')} className={input} dir="ltr" maxLength={160} />
          </label>
          <label className={label}>
            {t('settings.warranty')}
            <input name="warranty" defaultValue={value('warranty')} className={input} maxLength={80} />
          </label>
          <label className={label}>
            {t('settings.taxId')}
            <input name="taxId" defaultValue={value('taxId')} className={input} dir="ltr" maxLength={60} />
          </label>
          <label className={label}>
            {t('settings.crNumber')}
            <input name="crNumber" defaultValue={value('crNumber')} className={input} dir="ltr" maxLength={60} />
          </label>
        </div>
      </ActionForm>

      <section className="rounded-card border border-line bg-surface p-4 shadow-card">
        <h2 className="text-sm font-semibold text-ink">{t('settings.commerceTitle')}</h2>
        <p className="mt-1 text-[11px] text-ink-soft/80">{t('settings.commerceNote')}</p>
        <ActionForm action={updateCommerceSettingsAction} submitLabel={t('common.save')} className="mt-3 max-w-sm">
          <input type="hidden" name="locale" value={locale} />
          <label className={label}>
            {t('shipping.freeThreshold')}
            <input name="freeShippingThreshold" type="number" min={0} step="1" defaultValue={threshold} className={input} dir="ltr" />
          </label>
        </ActionForm>
      </section>
    </div>
  )
}
