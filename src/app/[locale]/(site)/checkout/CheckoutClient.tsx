'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { useCart } from '@/components/cart/CartProvider'
import { EGYPT_GOVERNORATES } from '@/data/egypt-locations'
import { formatPrice, pick } from '@/lib/catalog'
import { effectiveUnitPrice } from '@/lib/commerce/types'
import { getShippingQuote, placeOrder, validateCoupon } from '@/lib/commerce/actions'
import { Link } from '@/i18n/navigation'

export function CheckoutClient() {
  const t = useTranslations('checkout')
  const tc = useTranslations('cart')
  const locale = useLocale() as 'en' | 'ar'
  const router = useRouter()
  const { items, subtotal, clear, hydrated } = useCart()
  const [pending, start] = useTransition()

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [governorate, setGovernorate] = useState('')
  const [city, setCity] = useState('')
  const [street, setStreet] = useState('')
  const [area, setArea] = useState('')
  const [building, setBuilding] = useState('')
  const [floor, setFloor] = useState('')
  const [apartment, setApartment] = useState('')
  const [notes, setNotes] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'paymob_card' | 'paymob_meeza' | 'paymob_wallet'>('cod')
  const [couponCode, setCouponCode] = useState('')
  const [couponMsg, setCouponMsg] = useState<string | null>(null)
  const [discount, setDiscount] = useState(0)
  const [ship, setShip] = useState<{ rate: number; min: number; max: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const cities = useMemo(() => EGYPT_GOVERNORATES.find((g) => g.id === governorate)?.cities || [], [governorate])

  useEffect(() => {
    if (!governorate) return
    let active = true
    void getShippingQuote(governorate, subtotal).then((r) => {
      if (active && r.ok) setShip({ rate: r.rate, min: r.estimatedDaysMin, max: r.estimatedDaysMax })
    })
    return () => { active = false }
  }, [governorate, subtotal])

  const effectiveShip = governorate ? ship : null
  const total = Math.max(0, subtotal - discount + (effectiveShip?.rate ?? 0))
  const field = 'w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink outline-none focus:border-brand/40'
  const label = 'text-xs font-semibold text-ink'

  if (!hydrated) return <div className="h-40 animate-pulse rounded-card bg-muted/40" />
  if (items.length === 0) {
    return (
      <div className="rounded-card border border-dashed border-line bg-muted/40 p-10 text-center">
        <p className="text-sm text-ink-soft">{tc('empty')}</p>
        <Link href="/products" className="mt-4 inline-flex rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white">{tc('continue')}</Link>
      </div>
    )
  }

  const applyCoupon = () => {
    start(async () => {
      const r = await validateCoupon(couponCode, subtotal)
      if (r.ok) { setDiscount(r.discountAmount); setCouponMsg(t('couponApplied')) }
      else { setDiscount(0); setCouponMsg(t('couponInvalid')) }
    })
  }

  const submit = () => {
    setError(null)
    start(async () => {
      const res = await placeOrder({
        locale, fullName, phone, email: email || undefined, governorate, city, street,
        area: area || undefined, building: building || undefined, floor: floor || undefined, apartment: apartment || undefined,
        notes: notes || undefined, paymentMethod, couponCode: discount > 0 ? couponCode : undefined,
        items: items.map((i) => ({ slug: i.slug, quantity: i.quantity })),
      })
      if (!res.ok) {
        const map: Record<string, string> = {
          stock: t('stockError'), coupon: t('couponInvalid'), rate_limited: 'Too many requests. Please wait.',
          paymob_not_configured: 'Paymob is not configured (sandbox keys missing). Use Cash on Delivery or add PAYMOB_* env vars.',
          db_not_configured: 'Orders require Supabase to be configured (database).',
        }
        setError(map[res.error] || res.error)
        return
      }
      clear()
      if (res.redirectUrl) { window.location.href = res.redirectUrl; return }
      router.push(`/order-confirmation/${res.orderId}?t=${encodeURIComponent(res.accessToken)}`)
    })
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_24rem] lg:items-start">
      <div className="space-y-6">
        <section className="rounded-card border border-line bg-surface p-5 shadow-card">
          <h2 className="text-base font-semibold text-ink">{t('contact')}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div><label className={label} htmlFor="c-name">{t('fullName')}</label><input id="c-name" className={`mt-1.5 ${field}`} value={fullName} onChange={(e)=>setFullName(e.target.value)} required /></div>
            <div><label className={label} htmlFor="c-phone">{t('phone')}</label><input id="c-phone" dir="ltr" className={`mt-1.5 ${field}`} value={phone} onChange={(e)=>setPhone(e.target.value)} required /></div>
            <div className="sm:col-span-2"><label className={label} htmlFor="c-email">{t('email')}</label><input id="c-email" type="email" dir="ltr" className={`mt-1.5 ${field}`} value={email} onChange={(e)=>setEmail(e.target.value)} /></div>
          </div>
        </section>

        <section className="rounded-card border border-line bg-surface p-5 shadow-card">
          <h2 className="text-base font-semibold text-ink">{t('shippingAddress')}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="c-gov">{t('governorate')}</label>
              <select id="c-gov" className={`mt-1.5 ${field}`} value={governorate} onChange={(e)=>{ setGovernorate(e.target.value); setCity('') }} required>
                <option value="">{t('selectGovernorate')}</option>
                {EGYPT_GOVERNORATES.map((g)=>(<option key={g.id} value={g.id}>{locale==='ar'?g.name.ar:g.name.en}</option>))}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="c-city">{t('city')}</label>
              <select id="c-city" className={`mt-1.5 ${field}`} value={city} onChange={(e)=>setCity(e.target.value)} required disabled={!governorate}>
                <option value="">{t('selectCity')}</option>
                {cities.map((c)=>(<option key={c.id} value={c.id}>{locale==='ar'?c.name.ar:c.name.en}</option>))}
                {governorate ? <option value={governorate}>{locale==='ar'?'أخرى':'Other'}</option> : null}
              </select>
            </div>
            <div className="sm:col-span-2"><label className={label} htmlFor="c-street">{t('street')}</label><input id="c-street" className={`mt-1.5 ${field}`} value={street} onChange={(e)=>setStreet(e.target.value)} required /></div>
            <div><label className={label} htmlFor="c-area">{locale==='ar'?'المنطقة':'Area'}</label><input id="c-area" className={`mt-1.5 ${field}`} value={area} onChange={(e)=>setArea(e.target.value)} /></div>
            <div><label className={label} htmlFor="c-building">{t('building')}</label><input id="c-building" className={`mt-1.5 ${field}`} value={building} onChange={(e)=>setBuilding(e.target.value)} /></div>
            <div className="grid grid-cols-2 gap-3"><div><label className={label} htmlFor="c-floor">{t('floor')}</label><input id="c-floor" className={`mt-1.5 ${field}`} value={floor} onChange={(e)=>setFloor(e.target.value)} /></div><div><label className={label} htmlFor="c-apt">{t('apartment')}</label><input id="c-apt" className={`mt-1.5 ${field}`} value={apartment} onChange={(e)=>setApartment(e.target.value)} /></div></div>
            <div className="sm:col-span-2"><label className={label} htmlFor="c-notes">{t('notes')}</label><textarea id="c-notes" rows={2} className={`mt-1.5 ${field} resize-none`} value={notes} onChange={(e)=>setNotes(e.target.value)} /></div>
          </div>
          {effectiveShip ? <p className="mt-3 text-xs text-ink-soft">{effectiveShip.rate===0 ? t('freeShipping') : `${t('shippingCost')}: ${formatPrice(effectiveShip.rate, locale)}`} · {t('estimated', { min: effectiveShip.min, max: effectiveShip.max })}</p> : null}
        </section>

        <section className="rounded-card border border-line bg-surface p-5 shadow-card">
          <h2 className="text-base font-semibold text-ink">{t('payment')}</h2>
          <div className="mt-4 grid gap-2">
            {([
              ['cod', t('cod'), t('codNote')],
              ['paymob_card', t('paymobCard'), t('paymobNote')],
              ['paymob_meeza', t('paymobMeeza'), t('paymobNote')],
              ['paymob_wallet', t('paymobWallet'), t('paymobNote')],
            ] as const).map(([val, name, note]) => (
              <label key={val} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${paymentMethod===val?'border-brand/40 bg-brand-tint/40':'border-line'}`}>
                <input type="radio" name="pay" checked={paymentMethod===val} onChange={()=>setPaymentMethod(val)} className="mt-0.5" />
                <span><span className="block text-sm font-medium text-ink">{name}</span><span className="block text-xs text-ink-soft">{note}</span></span>
              </label>
            ))}
          </div>
        </section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24">
        <div className="rounded-card border border-line bg-muted/40 p-5">
          <h2 className="text-base font-semibold text-ink">{t('summary')}</h2>
          <ul className="mt-4 space-y-2 text-sm">
            {items.map((i)=>(<li key={i.slug} className="flex justify-between gap-3"><span className="text-ink-soft line-clamp-1">{pick(i.name,locale)} × {i.quantity}</span><span className="shrink-0 font-medium">{formatPrice(effectiveUnitPrice(i)*i.quantity, locale)}</span></li>))}
          </ul>
          <div className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
            <div className="flex justify-between"><span className="text-ink-soft">{tc('subtotal')}</span><span>{formatPrice(subtotal, locale)}</span></div>
            {discount>0 ? <div className="flex justify-between text-green-700"><span>{tc('discount')}</span><span>-{formatPrice(discount, locale)}</span></div> : null}
            <div className="flex justify-between"><span className="text-ink-soft">{tc('shipping')}</span><span>{effectiveShip ? (effectiveShip.rate===0 ? t('freeShipping') : formatPrice(effectiveShip.rate, locale)) : '—'}</span></div>
            <div className="flex justify-between pt-1 text-base font-bold"><span>{tc('grandTotal')}</span><span className="text-brand">{formatPrice(total, locale)}</span></div>
          </div>
          <div className="mt-4">
            <label className={label} htmlFor="coupon">{t('coupon')}</label>
            <div className="mt-1.5 flex gap-2">
              <input id="coupon" className={`${field}`} value={couponCode} onChange={(e)=>setCouponCode(e.target.value.toUpperCase())} placeholder={t('couponPlaceholder')} />
              <button type="button" onClick={applyCoupon} disabled={pending || !couponCode} className="shrink-0 rounded-full border border-line px-4 text-xs font-semibold hover:border-brand/30 disabled:opacity-50">{locale==='ar'?'تطبيق':'Apply'}</button>
            </div>
            {couponMsg ? <p className="mt-1 text-xs text-ink-soft">{couponMsg}</p> : null}
          </div>
          {error ? <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</p> : null}
          <button type="button" onClick={submit} disabled={pending || !fullName||!phone||!governorate||!city||!street} className="mt-5 w-full rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white hover:bg-brand-fill-hover disabled:opacity-60">
            {pending ? t('processing') : t('placeOrder')}
          </button>
          <p className="mt-3 text-[11px] leading-relaxed text-ink-soft">{t('guestNote')}</p>
        </div>
      </aside>
    </div>
  )
}
