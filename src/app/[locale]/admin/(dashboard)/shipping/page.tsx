import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ActionForm } from '@/components/admin/ActionForm'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { updateCommerceSettingsAction, updateShippingRateAction } from '@/lib/admin/actions'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { getSettings, listShippingRates } from '@/lib/admin/queries'

const input = 'rounded-xl border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none focus:border-brand/40'

export default async function AdminShippingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.manageCatalogue(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const [rates, settings] = await Promise.all([listShippingRates(), getSettings()])
  const commerce = settings.commerce ?? {}
  const threshold = typeof commerce.freeShippingThreshold === 'number' ? commerce.freeShippingThreshold : 0
  const isAdmin = access.session.role === 'admin'

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('shipping.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('shipping.description')}</p>
      </header>

      <section className="rounded-card border border-line bg-surface p-4 shadow-card">
        <h2 className="text-sm font-semibold text-ink">{t('shipping.freeThreshold')}</h2>
        {isAdmin ? (
          <ActionForm action={updateCommerceSettingsAction} submitLabel={t('shipping.saveSettings')} className="mt-3 max-w-sm">
            <input type="hidden" name="locale" value={locale} />
            <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
              {t('shipping.freeThreshold')}
              <input
                name="freeShippingThreshold"
                type="number"
                min={0}
                step="1"
                defaultValue={threshold}
                className={input}
                dir="ltr"
              />
              <span className="text-[10px] font-normal text-ink-soft/70">{t('shipping.freeThresholdHint')}</span>
            </label>
          </ActionForm>
        ) : (
          <>
            <p className="mt-2 text-lg font-bold text-ink" dir="ltr">
              {threshold}
            </p>
            <p className="mt-1 text-[11px] text-ink-soft/70">{t('form.errors.forbidden')}</p>
          </>
        )}
      </section>

      <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        {rates.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-soft">{t('shipping.empty')}</p>
        ) : (
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-line bg-muted/40 text-[11px] uppercase tracking-wide text-ink-soft">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t('shipping.governorate')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('shipping.city')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('shipping.rate')}</th>
                <th className="px-3 py-2 text-center font-semibold">{t('shipping.days')}</th>
                <th className="px-3 py-2 text-center font-semibold">{t('common.status')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rates.map((rate) => (
                <tr key={rate.id}>
                  <td className="px-3 py-2 font-medium text-ink">{rate.governorate}</td>
                  <td className="px-3 py-2 text-xs text-ink-soft">{rate.city || t('shipping.allCities')}</td>
                  <td className="px-3 py-2 text-end" dir="ltr">
                    {Number(rate.rate)}
                  </td>
                  <td className="px-3 py-2 text-center text-xs text-ink-soft" dir="ltr">
                    {rate.estimated_days_min}–{rate.estimated_days_max}
                  </td>
                  <td className="px-3 py-2 text-center text-xs">
                    {rate.is_active ? t('common.active') : t('common.inactive')}
                  </td>
                  <td className="px-3 py-2">
                    <ActionForm action={updateShippingRateAction} submitLabel={t('common.save')} compact>
                      <input type="hidden" name="id" value={rate.id} />
                      <input type="hidden" name="locale" value={locale} />
                      <div className="flex flex-wrap items-end justify-end gap-2">
                        <label className="flex flex-col gap-1 text-[10px] font-medium text-ink-soft">
                          {t('shipping.rate')}
                          <input
                            name="rate"
                            type="number"
                            min={0}
                            step="0.01"
                            required
                            defaultValue={Number(rate.rate)}
                            className={`${input} w-20 text-end`}
                            dir="ltr"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[10px] font-medium text-ink-soft">
                          min
                          <input
                            name="minDays"
                            type="number"
                            min={0}
                            max={60}
                            required
                            defaultValue={rate.estimated_days_min}
                            className={`${input} w-16 text-end`}
                            dir="ltr"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[10px] font-medium text-ink-soft">
                          max
                          <input
                            name="maxDays"
                            type="number"
                            min={0}
                            max={90}
                            required
                            defaultValue={rate.estimated_days_max}
                            className={`${input} w-16 text-end`}
                            dir="ltr"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[10px] font-medium text-ink-soft">
                          <input type="checkbox" name="isActive" defaultChecked={rate.is_active} className="size-3.5" />
                          {t('common.active')}
                        </label>
                      </div>
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
