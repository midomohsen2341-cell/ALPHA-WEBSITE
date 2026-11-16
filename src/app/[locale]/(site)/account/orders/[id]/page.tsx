import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { getOrderById } from '@/lib/commerce/actions'
import { formatPrice, pick } from '@/lib/catalog'
import { CancelOrderButton } from './CancelOrderButton'
import { Link } from '@/i18n/navigation'

export const metadata: Metadata = { robots: { index: false } }

export default async function OrderDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params
  setRequestLocale(locale)
  const t = await getTranslations('order')
  const data = await getOrderById(id, { allowOwner: true })
  if (!data) notFound()
  const { order, items } = data as any

  return (
    <>
      <PageHeader title={`${t('detailsTitle')} ${order.order_number}`} description="" />
      <Container className="py-10 sm:py-14">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="rounded-card border border-line bg-surface p-6 shadow-card">
            <p className="text-sm"><span className="text-ink-soft">{t('status')}:</span> <span className="font-semibold text-brand">{t(`statuses.${order.status}` as any)}</span></p>
            <p className="mt-1 text-sm"><span className="text-ink-soft">{t('payment')}:</span> {t(`paymentStatuses.${order.payment_status}` as any)} ({order.payment_method})</p>
            {order.status === 'pending' && !order.cancel_requested ? <div className="mt-4"><CancelOrderButton orderId={order.id} /></div> : null}
            {order.cancel_requested ? <p className="mt-3 text-sm text-amber-700">{t('cancelRequested')}</p> : null}
          </div>
          <div className="rounded-card border border-line bg-surface p-6 shadow-card">
            <h2 className="text-base font-semibold text-ink">{t('items')}</h2>
            <ul className="mt-4 divide-y divide-line">
              {(items as any[]).map((it) => (
                <li key={it.id} className="flex justify-between gap-4 py-3 text-sm">
                  <span>{typeof it.name === 'object' ? pick(it.name, locale) : it.name} × {it.quantity}</span>
                  <span className="font-medium">{formatPrice(Number(it.line_total), locale)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-end text-base font-bold text-brand">Total: {formatPrice(Number(order.total), locale)}</p>
          </div>
          <div className="flex gap-3">
            <a href={`/${locale}/invoice/${order.id}`} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line px-4 py-2 text-xs font-semibold text-brand">{t('invoice')}</a>
            <Link href="/account/orders" className="rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink">{t('backToOrders')}</Link>
          </div>
        </div>
      </Container>
    </>
  )
}
