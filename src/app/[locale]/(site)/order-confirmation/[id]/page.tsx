import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { CheckCircle2 } from 'lucide-react'
import { Container } from '@/components/ui/Container'
import { Logo } from '@/components/brand/Logo'
import { PageHeader } from '@/components/ui/PageHeader'
import { getOrderById } from '@/lib/commerce/actions'
import { formatPrice, pick } from '@/lib/catalog'
import { Link } from '@/i18n/navigation'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function OrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>
  searchParams: Promise<{ t?: string }>
}) {
  const { locale, id } = await params
  const { t: token } = await searchParams
  setRequestLocale(locale)
  const tr = await getTranslations('order')
  const data = await getOrderById(id, { token: token || null })
  if (!data) notFound()
  const { order, items } = data as any

  return (
    <>
      <PageHeader title={tr('confirmationTitle')} description={tr('confirmationBody')} />
      <Container className="py-10 sm:py-14">
        <div className="mx-auto max-w-3xl space-y-6"><Logo variant="horizontal" className="h-14" sizes="169px" />
          <div className="rounded-card border border-line bg-surface p-6 shadow-card">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-green-50 text-green-600"><CheckCircle2 className="size-5" /></span>
              <div>
                <p className="text-sm text-ink-soft">{tr('number')}</p>
                <p className="text-lg font-bold text-ink">{order.order_number}</p>
                <p className="mt-1 text-sm text-ink-soft">{tr('status')}: <span className="font-semibold text-brand">{tr(`statuses.${order.status}` as any)}</span> · {tr('payment')}: {tr(`paymentStatuses.${order.payment_status}` as any)}</p>
              </div>
            </div>
          </div>

          <div className="rounded-card border border-line bg-surface p-6 shadow-card">
            <h2 className="text-base font-semibold text-ink">{tr('items')}</h2>
            <ul className="mt-4 divide-y divide-line">
              {(items as any[]).map((it) => (
                <li key={it.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                  <span className="text-ink">{typeof it.name === 'object' ? pick(it.name, locale) : it.name} <span className="text-ink-soft">× {it.quantity}</span></span>
                  <span className="font-medium">{formatPrice(Number(it.line_total), locale)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between"><span className="text-ink-soft">{tr('status')}</span><span>{formatPrice(Number(order.subtotal), locale)}</span></div>
              {Number(order.discount_amount) > 0 ? <div className="flex justify-between text-green-700"><span>Discount</span><span>-{formatPrice(Number(order.discount_amount), locale)}</span></div> : null}
              <div className="flex justify-between"><span className="text-ink-soft">Shipping</span><span>{Number(order.shipping_cost) === 0 ? (locale === 'ar' ? 'مجاني' : 'Free') : formatPrice(Number(order.shipping_cost), locale)}</span></div>
              <div className="flex justify-between text-base font-bold"><span>Total</span><span className="text-brand">{formatPrice(Number(order.total), locale)}</span></div>
            </div>
          </div>

          <div className="rounded-card border border-line bg-surface p-6 shadow-card text-sm">
            <h2 className="text-base font-semibold text-ink">{tr('shippingTo')}</h2>
            <p className="mt-2 text-ink-soft">{order.customer_name} · <span dir="ltr">{order.customer_phone}</span></p>
            <p className="text-ink-soft">{order.street}, {order.city}, {order.governorate}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a href={`/${locale}/invoice/${order.id}?t=${encodeURIComponent(token || '')}`} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line px-4 py-2 text-xs font-semibold text-brand hover:border-brand/30">{tr('invoice')}</a>
              <Link href="/account/orders" className="rounded-full bg-brand-fill px-4 py-2 text-xs font-semibold text-white hover:bg-brand-fill-hover">{tr('historyTitle')}</Link>
            </div>
          </div>
        </div>
      </Container>
    </>
  )
}
