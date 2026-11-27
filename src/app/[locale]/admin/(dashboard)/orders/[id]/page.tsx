import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ArrowLeft, FileText } from 'lucide-react'
import { ActionForm } from '@/components/admin/ActionForm'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { Link } from '@/i18n/navigation'
import { updateOrderStatusAction } from '@/lib/admin/actions'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { getOrderDetail, ORDER_STATUSES } from '@/lib/admin/queries'
import { formatPrice, pick } from '@/lib/catalog'

type Order = {
  id: string
  order_number: string
  status: string
  payment_status: string
  payment_method: string
  customer_name: string
  customer_phone: string
  customer_email: string | null
  governorate: string
  city: string
  area: string | null
  street: string
  building: string | null
  floor: string | null
  apartment: string | null
  shipping_notes: string | null
  notes: string | null
  subtotal: number
  discount_amount: number
  shipping_cost: number
  total: number
  currency: string
  coupon_code: string | null
  stock_committed: boolean
  cancel_requested: boolean
  locale: string
  created_at: string
  updated_at: string
}

type Item = {
  id: string
  name: { en: string; ar: string } | string
  sku: string | null
  quantity: number
  unit_price: number
  line_total: number
  product_slug: string
}

type History = {
  id: string
  from_status: string | null
  to_status: string
  note: string | null
  actor: string | null
  created_at: string
}

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.viewOrders(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const tOrder = await getTranslations('order')
  const data = await getOrderDetail(id)
  if (!data) notFound()

  const order = data.order as unknown as Order
  const items = data.items as unknown as Item[]
  const history = data.history as unknown as History[]

  const statusLabel = (value: string | null) =>
    value ? (tOrder.has(`statuses.${value}`) ? tOrder(`statuses.${value}`) : value) : t('common.none')
  const paymentLabel = (value: string) =>
    tOrder.has(`paymentStatuses.${value}`) ? tOrder(`paymentStatuses.${value}`) : value
  const methodLabel = (value: string) =>
    tOrder.has(`paymentMethods.${value}`) ? tOrder(`paymentMethods.${value}`) : value

  const money = (value: unknown) => formatPrice(Number(value ?? 0), locale)
  const canUpdate = can.updateOrders(access.session.role)

  const address = [
    order.street,
    order.building ? `${t('orders.shippingAddress')}: ${order.building}` : null,
    [order.floor, order.apartment].filter(Boolean).join(' / ') || null,
    [order.area, order.city, order.governorate].filter(Boolean).join(', '),
  ].filter(Boolean)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/admin/orders"
          className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-soft transition hover:text-brand"
        >
          <ArrowLeft className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
          {t('orders.title')}
        </Link>
        <h1 className="text-lg font-bold text-ink sm:text-xl">
          {t('orders.detailTitle')} <span dir="ltr">{order.order_number}</span>
        </h1>
        <StatusBadge value={order.status} label={statusLabel(order.status)} />
        <StatusBadge value={order.payment_status} label={paymentLabel(order.payment_status)} />
        <a
          href={`/${locale}/invoice/${order.id}`}
          className="ms-auto inline-flex items-center gap-1.5 rounded-full bg-brand-fill px-4 py-2 text-xs font-semibold text-white"
        >
          <FileText className="size-3.5" aria-hidden="true" />
          {t('orders.invoice')}
        </a>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-card border border-line bg-surface p-4 shadow-card">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">{t('orders.contact')}</h2>
          <p className="mt-2 text-sm font-semibold text-ink">{order.customer_name}</p>
          <p className="text-xs text-ink-soft" dir="ltr">
            {order.customer_phone}
          </p>
          {order.customer_email ? (
            <p className="truncate text-xs text-ink-soft" dir="ltr">
              {order.customer_email}
            </p>
          ) : null}
          <p className="mt-2 text-[11px] text-ink-soft/70" dir="ltr">
            {new Date(order.created_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-GB')}
          </p>
        </section>

        <section className="rounded-card border border-line bg-surface p-4 shadow-card">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">{t('orders.shippingAddress')}</h2>
          <ul className="mt-2 space-y-0.5 text-xs text-ink-soft">
            {address.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {order.shipping_notes ? <p className="mt-2 text-[11px] text-ink-soft/70">{order.shipping_notes}</p> : null}
        </section>

        <section className="rounded-card border border-line bg-surface p-4 shadow-card">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">{t('common.payment')}</h2>
          <p className="mt-2 text-sm text-ink">{methodLabel(order.payment_method)}</p>
          <p className="text-xs text-ink-soft">{paymentLabel(order.payment_status)}</p>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-soft/70">{t('orders.protectedNote')}</p>
          <p className="mt-2 text-[11px] text-ink-soft/70">
            {t('orders.stockCommitted')}: {order.stock_committed ? t('common.yes') : t('common.no')}
          </p>
        </section>
      </div>

      <section className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="border-b border-line bg-muted/40 text-[11px] uppercase tracking-wide text-ink-soft">
            <tr>
              <th className="px-3 py-2 text-start font-semibold">{t('orders.items')}</th>
              <th className="px-3 py-2 text-end font-semibold">{t('orders.qty')}</th>
              <th className="px-3 py-2 text-end font-semibold">{t('products.price')}</th>
              <th className="px-3 py-2 text-end font-semibold">{t('common.total')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="px-3 py-2">
                  <div className="text-ink">
                    {typeof item.name === 'object' ? pick(item.name, locale) : String(item.name)}
                  </div>
                  {item.sku ? (
                    <div className="text-[11px] text-ink-soft" dir="ltr">
                      {item.sku}
                    </div>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-end" dir="ltr">
                  {item.quantity}
                </td>
                <td className="px-3 py-2 text-end" dir="ltr">
                  {money(item.unit_price)}
                </td>
                <td className="px-3 py-2 text-end font-semibold" dir="ltr">
                  {money(item.line_total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="ms-auto w-full max-w-xs space-y-1 px-4 py-3 text-xs text-ink-soft">
          <div className="flex justify-between">
            <dt>{t('orders.subtotal')}</dt>
            <dd dir="ltr">{money(order.subtotal)}</dd>
          </div>
          {Number(order.discount_amount) > 0 ? (
            <div className="flex justify-between">
              <dt>
                {t('orders.discount')}
                {order.coupon_code ? ` (${order.coupon_code})` : ''}
              </dt>
              <dd dir="ltr">-{money(order.discount_amount)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between">
            <dt>{t('orders.shipping')}</dt>
            <dd dir="ltr">{money(order.shipping_cost)}</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-1 text-sm font-bold text-ink">
            <dt>{t('common.total')}</dt>
            <dd dir="ltr">{money(order.total)}</dd>
          </div>
        </dl>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {canUpdate ? (
          <section className="rounded-card border border-line bg-surface p-4 shadow-card">
            <h2 className="text-sm font-semibold text-ink">{t('orders.updateStatus')}</h2>
            <ActionForm action={updateOrderStatusAction} submitLabel={t('common.save')} className="mt-3">
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="locale" value={locale} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
                  {t('orders.newStatus')}
                  <select
                    name="status"
                    defaultValue={order.status}
                    className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink"
                  >
                    {ORDER_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {statusLabel(status)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
                  {t('orders.note')}
                  <input
                    name="note"
                    maxLength={500}
                    placeholder={t('orders.notePlaceholder')}
                    className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink"
                  />
                </label>
              </div>
            </ActionForm>
            {order.cancel_requested ? (
              <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                {t('orders.cancelRequested')}
              </p>
            ) : null}
          </section>
        ) : null}

        <section className="rounded-card border border-line bg-surface p-4 shadow-card">
          <h2 className="text-sm font-semibold text-ink">{t('orders.statusHistory')}</h2>
          {history.length === 0 ? (
            <p className="mt-3 text-xs text-ink-soft">{t('orders.noHistory')}</p>
          ) : (
            <ol className="mt-3 space-y-2">
              {history.map((entry) => (
                <li key={entry.id} className="rounded-xl border border-line/70 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={entry.to_status} label={statusLabel(entry.to_status)} />
                    {entry.from_status ? (
                      <span className="text-ink-soft/70">← {statusLabel(entry.from_status)}</span>
                    ) : null}
                    <span className="ms-auto text-[11px] text-ink-soft/70" dir="ltr">
                      {new Date(entry.created_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-GB')}
                    </span>
                  </div>
                  {entry.note ? <p className="mt-1 text-ink-soft">{entry.note}</p> : null}
                  {entry.actor ? (
                    <p className="mt-0.5 text-[10px] text-ink-soft/60" dir="ltr">
                      {t('orders.by')} {entry.actor}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  )
}
