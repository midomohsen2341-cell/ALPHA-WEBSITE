'use client'

import { useActionState, useState } from 'react'
import { useTranslations } from 'next-intl'
import { saveAddressAction, deleteAddressAction, type AuthState } from '@/lib/auth/actions'
import { EGYPT_GOVERNORATES } from '@/data/egypt-locations'
import { authField, authLabel, AuthError } from '@/components/auth/AuthFormParts'

export function AddressesClient({ locale, addresses }: { locale: string; addresses: any[] }) {
  const t = useTranslations('checkout')
  const ta = useTranslations('actions')
  const [state, action, pending] = useActionState<AuthState | null, FormData>(saveAddressAction, null)
  const [gov, setGov] = useState('')
  const cities = EGYPT_GOVERNORATES.find((g) => g.id === gov)?.cities || []
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
      <div className="space-y-3">
        {!addresses.length ? <p className="rounded-card border border-dashed border-line bg-muted/40 p-6 text-sm text-ink-soft">{locale === 'ar' ? 'لا توجد عناوين محفوظة.' : 'No saved addresses yet.'}</p> : null}
        {addresses.map((a) => (
          <div key={a.id} className="rounded-card border border-line bg-surface p-4 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div className="text-sm"><p className="font-semibold text-ink">{a.label || a.full_name} {a.is_default ? <span className="text-xs text-brand">• default</span> : null}</p><p className="text-ink-soft">{a.street}, {a.city}, {a.governorate}</p><p className="text-ink-soft" dir="ltr">{a.phone}</p></div>
              <form action={async () => { await deleteAddressAction(a.id, locale) }}><button type="submit" className="text-xs font-semibold text-red-700 hover:underline">{locale === 'ar' ? 'حذف' : 'Delete'}</button></form>
            </div>
          </div>
        ))}
      </div>
      <form action={action} className="space-y-3 rounded-card border border-line bg-surface p-5 shadow-card">
        <h2 className="text-base font-semibold text-ink">{locale === 'ar' ? 'إضافة عنوان' : 'Add address'}</h2>
        <input type="hidden" name="locale" value={locale} />
        <AuthError code={state?.error} />
        {state?.ok ? <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">Saved.</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className={authLabel}>Label</label><input name="label" className={`mt-1 ${authField}`} placeholder={locale==='ar'?'المنزل / العمل':'Home / Work'} /></div>
          <div><label className={authLabel}>{t('fullName')}</label><input name="fullName" required className={`mt-1 ${authField}`} /></div>
          <div><label className={authLabel}>{t('phone')}</label><input name="phone" required dir="ltr" className={`mt-1 ${authField}`} /></div>
          <div><label className={authLabel}>{t('governorate')}</label><select name="governorate" required className={`mt-1 ${authField}`} value={gov} onChange={(e)=>setGov(e.target.value)}><option value="">{t('selectGovernorate')}</option>{EGYPT_GOVERNORATES.map(g=><option key={g.id} value={g.id}>{locale==='ar'?g.name.ar:g.name.en}</option>)}</select></div>
          <div><label className={authLabel}>{t('city')}</label><select name="city" required className={`mt-1 ${authField}`}><option value="">{t('selectCity')}</option>{cities.map(c=><option key={c.id} value={c.id}>{locale==='ar'?c.name.ar:c.name.en}</option>)}{gov?<option value={gov}>{locale==='ar'?'أخرى':'Other'}</option>:null}</select></div>
          <div className="sm:col-span-2"><label className={authLabel}>{t('street')}</label><input name="street" required className={`mt-1 ${authField}`} /></div>
        </div>
        <label className="flex items-center gap-2 text-xs text-ink"><input type="checkbox" name="isDefault" /> {locale==='ar'?'العنوان الافتراضي':'Default address'}</label>
        <button type="submit" disabled={pending} className="w-full rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{pending?'...':ta('save')}</button>
      </form>
    </div>
  )
}
