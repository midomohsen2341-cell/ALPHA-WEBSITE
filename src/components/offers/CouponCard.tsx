'use client'

import { Check, Copy, TicketPercent } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { formatPrice } from '@/lib/catalog'
import { cx } from '@/lib/cx'
import type { PublicCoupon } from '@/lib/offers/logic'

/**
 * One public coupon: the code, what it takes off and when it stops working.
 * The code is copied to the clipboard for the checkout field; if the browser
 * blocks clipboard access the code stays selectable, so the card still works.
 */
export function CouponCard({ coupon, className }: { coupon: PublicCoupon; className?: string }) {
  const t = useTranslations('offers')
  const locale = useLocale()
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(coupon.code)
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2500)
    } catch {
      // Clipboard unavailable (insecure context or denied permission).
    }
  }

  const badge =
    coupon.discountType === 'percentage'
      ? t('couponBadgePercent', { value: coupon.value })
      : t('couponBadgeFixed', { amount: formatPrice(coupon.value, locale) })

  return (
    <article
      className={cx(
        'relative flex h-full flex-col overflow-hidden rounded-card border border-dashed border-brand/30 bg-surface p-5 shadow-card',
        className,
      )}
    >
      <div aria-hidden="true" className="absolute inset-y-0 end-0 w-1.5 bg-brand-fill/80" />

      <div className="flex items-start justify-between gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-brand-tint text-brand">
          <TicketPercent className="size-5" aria-hidden="true" />
        </span>
        <span className="rounded-full bg-brand-tint px-2.5 py-1 text-[11px] font-semibold text-brand" dir="ltr">
          {badge}
        </span>
      </div>

      <p className="mt-4 font-mono text-xl font-bold tracking-[0.16em] text-ink" dir="ltr">
        {coupon.code}
      </p>

      <dl className="mt-3 space-y-1 text-[11px] leading-relaxed text-ink-soft">
        {coupon.minOrder > 0 ? (
          <div>
            <dt className="sr-only">{t('couponMinOrderLabel')}</dt>
            <dd>{t('couponMinOrder', { amount: formatPrice(coupon.minOrder, locale) })}</dd>
          </div>
        ) : null}
        {coupon.expiresAt ? (
          <div>
            <dt className="sr-only">{t('couponExpiresLabel')}</dt>
            <dd>
              {t('couponExpires', { date: coupon.expiresAt })}{' '}
              <span dir="ltr" className="font-medium text-ink-soft/80">
                {coupon.expiresAt}
              </span>
            </dd>
          </div>
        ) : null}
      </dl>

      <div className="mt-auto pt-5">
        <button
          type="button"
          onClick={copyCode}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-brand/25 px-4 py-2.5 text-xs font-semibold text-brand transition hover:bg-brand-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copied ? t('couponCopied') : t('couponCopy')}
        </button>
        <span role="status" aria-live="polite" className="sr-only">
          {copied ? t('couponCopied') : ''}
        </span>
      </div>
    </article>
  )
}
