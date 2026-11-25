import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ActionForm } from '@/components/admin/ActionForm'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { saveCouponAction, setCouponActiveAction } from '@/lib/admin/actions'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { listCoupons } from '@/lib/admin/queries'
import { formatPrice } from '@/lib/catalog'

const input = 'rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand/40'
const label = 'flex flex-col gap-1 text-xs font-medium text-ink-soft'

export default async function AdminCouponsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.manageCatalogue(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const coupons = await listCoupons()

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('coupons.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('coupons.description')}</p>
      </header>

      <ActionForm
        action={saveCouponAction}
        submitLabel={t('common.create')}
        className="rounded-card border border-line bg-surface p-4 shadow-card"
      >
        <input type="hidden" name="locale" value={locale} />
        <h2 className="text-sm font-semibold text-ink">{t('coupons.createTitle')}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={label}>
            {t('coupons.code')}
            <input name="code" required minLength={3} maxLength={40} className={input} dir="ltr" placeholder="SAVE10" />
          </label>
          <label className={label}>
            {t('coupons.type')}
            <select name="discountType" defaultValue="percentage" className={input}>
              <option value="percentage">{t('coupons.percentage')}</option>
              <option value="fixed">{t('coupons.fixed')}</option>
            </select>
          </label>
          <label className={label}>
            {t('coupons.value')}
            <input name="value" type="number" min={0} step="0.01" required className={input} dir="ltr" />
          </label>
          <label className={label}>
            {t('coupons.minOrder')}
            <input name="minOrder" type="number" min={0} step="0.01" defaultValue={0} className={input} dir="ltr" />
          </label>
          <label className={label}>
            {t('coupons.expires')} <span className="font-normal text-ink-soft/60">({t('common.optional')})</span>
            <input name="expiresAt" type="date" className={input} dir="ltr" />
          </label>
          <label className={label}>
            {t('coupons.usageLimit')} <span className="font-normal text-ink-soft/60">({t('common.optional')})</span>
            <input name="usageLimit" type="number" min={1} step="1" className={input} dir="ltr" />
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-soft">
          <input type="checkbox" name="isActive" defaultChecked className="size-4" />
          {t('common.active')}
        </label>
      </ActionForm>

      <div className="space-y-3">
        {coupons.length === 0 ? (
          <p className="rounded-card border border-line bg-surface px-4 py-10 text-center text-sm text-ink-soft">
            {t('coupons.empty')}
          </p>
        ) : (
          coupons.map((coupon) => (
            <details key={coupon.id} className="rounded-card border border-line bg-surface p-4 shadow-card">
              <summary className="flex cursor-pointer flex-wrap items-center gap-3 text-sm">
                <span className="font-mono font-semibold text-ink" dir="ltr">
                  {coupon.code}
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-ink-soft" dir="ltr">
                  {coupon.discount_type === 'percentage'
                    ? `${coupon.value}%`
                    : formatPrice(Number(coupon.value), locale)}
                </span>
                <span className="text-[11px] text-ink-soft" dir="ltr">
                  {coupon.used_count}/{coupon.usage_limit ?? '∞'}
                </span>
                <span
                  className={
                    coupon.is_active
                      ? 'rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-ink-soft'
                  }
                >
                  {coupon.is_active ? t('common.active') : t('common.inactive')}
                </span>
                <span className="ms-auto text-[11px] font-semibold text-brand">{t('common.edit')}</span>
              </summary>

              <div className="mt-4 grid gap-4 border-t border-line pt-4 lg:grid-cols-[1fr_auto]">
                <ActionForm action={saveCouponAction} submitLabel={t('common.save')}>
                  <input type="hidden" name="id" value={coupon.id} />
                  <input type="hidden" name="locale" value={locale} />
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <label className={label}>
                      {t('coupons.code')}
                      <input name="code" required defaultValue={coupon.code} className={input} dir="ltr" />
                    </label>
                    <label className={label}>
                      {t('coupons.type')}
                      <select name="discountType" defaultValue={coupon.discount_type} className={input}>
                        <option value="percentage">{t('coupons.percentage')}</option>
                        <option value="fixed">{t('coupons.fixed')}</option>
                      </select>
                    </label>
                    <label className={label}>
                      {t('coupons.value')}
                      <input name="value" type="number" min={0} step="0.01" required defaultValue={coupon.value} className={input} dir="ltr" />
                    </label>
                    <label className={label}>
                      {t('coupons.minOrder')}
                      <input name="minOrder" type="number" min={0} step="0.01" defaultValue={coupon.min_order} className={input} dir="ltr" />
                    </label>
                    <label className={label}>
                      {t('coupons.expires')}
                      <input
                        name="expiresAt"
                        type="date"
                        defaultValue={coupon.expires_at ? coupon.expires_at.slice(0, 10) : ''}
                        className={input}
                        dir="ltr"
                      />
                    </label>
                    <label className={label}>
                      {t('coupons.usageLimit')}
                      <input
                        name="usageLimit"
                        type="number"
                        min={1}
                        step="1"
                        defaultValue={coupon.usage_limit ?? ''}
                        className={input}
                        dir="ltr"
                      />
                    </label>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-soft">
                    <input type="checkbox" name="isActive" defaultChecked={coupon.is_active} className="size-4" />
                    {t('coupons.active')}
                  </label>
                </ActionForm>

                <ActionForm action={setCouponActiveAction} submitLabel={coupon.is_active ? t('coupons.deactivate') : t('coupons.activate')}>
                  <input type="hidden" name="id" value={coupon.id} />
                  <input type="hidden" name="isActive" value={coupon.is_active ? 'false' : 'true'} />
                  <input type="hidden" name="locale" value={locale} />
                </ActionForm>
              </div>
            </details>
          ))
        )}
      </div>
    </div>
  )
}
