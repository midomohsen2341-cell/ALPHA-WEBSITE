import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Download, Search } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Pagination } from '@/components/admin/Pagination'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { listOrders, ORDER_STATUSES, PAYMENT_STATUSES } from '@/lib/admin/queries'
import { formatPrice } from '@/lib/catalog'

type Search = { q?: string; status?: string; payment?: string; review?: string; page?: string }

export default async function AdminOrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Search>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const sp = await searchParams

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.viewOrders(access.session.role)) {
    return <AdminDenied />
  }

  const t = await getTranslations('admin')
  const tOrder = await getTranslations('order')

  const page = Number(sp.page ?? '1')
  const data = await listOrders({
    q: sp.q,
    status: sp.status,
    payment: sp.payment,
    review: sp.review,
    page: Number.isFinite(page) ? page : 1,
  })

  const statusLabel = (value: string) => (tOrder.has(`statuses.${value}`) ? tOrder(`statuses.${value}`) : value)
  const paymentLabel = (value: string) =>
    tOrder.has(`paymentStatuses.${value}`) ? tOrder(`paymentStatuses.${value}`) : value

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('orders.title')}</h1>
          <p className="mt-1 text-sm text-ink-soft">{t('orders.description')}</p>
        </div>
        <a
          href={`/api/admin/export/orders?${new URLSearchParams(
            Object.entries({ q: sp.q, status: sp.status, payment: sp.payment, review: sp.review }).filter(
              (entry): entry is [string, string] => Boolean(entry[1]),
            ),
          ).toString()}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
        >
          <Download className="size-4" aria-hidden="true" />
          {t('csv.exportOrders')}
        </a>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-2 rounded-card border border-line bg-surface p-3 shadow-card">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-medium text-ink-soft">
          {t('common.search')}
          <span className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft/60" aria-hidden="true" />
            <input
              type="search"
              name="q"
              defaultValue={sp.q ?? ''}
              placeholder={t('orders.searchPlaceholder')}
              className="w-full rounded-full border border-line bg-surface py-2 pe-3 ps-9 text-sm text-ink outline-none focus:border-brand/40"
            />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
          {t('common.status')}
          <select
            name="status"
            defaultValue={sp.status ?? ''}
            className="rounded-full border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">{t('common.all')}</option>
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
          {t('common.payment')}
          <select
            name="payment"
            defaultValue={sp.payment ?? ''}
            className="rounded-full border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">{t('common.all')}</option>
            {PAYMENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {paymentLabel(status)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
          {t('orders.review')}
          <select
            name="review"
            defaultValue={sp.review ?? ''}
            className="rounded-full border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">{t('common.all')}</option>
            <option value="needs_review">{t('orders.needsReview')}</option>
          </select>
        </label>
        <button
          type="submit"
          className="rounded-full bg-brand-fill px-5 py-2 text-sm font-semibold text-white transition hover:bg-brand-fill-hover"
        >
          {t('common.apply')}
        </button>
        <Link
          href="/admin/orders"
          className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink-soft transition hover:text-brand"
        >
          {t('common.reset')}
        </Link>
      </form>

      <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        {data.rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-soft">{t('common.noResults')}</p>
        ) : (
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line bg-muted/40 text-[11px] uppercase tracking-wide text-ink-soft">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t('orders.orderNumber')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('common.customer')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('common.status')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('common.payment')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('common.total')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('orders.placed')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.rows.map((order) => (
                <tr key={order.id} className="transition hover:bg-muted/40">
                  <td className="px-3 py-2">
                    <Link href={`/admin/orders/${order.id}`} className="font-semibold text-brand">
                      <span dir="ltr">{order.order_number}</span>
                    </Link>
                    {order.cancel_requested ? (
                      <span className="ms-2 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                        {t('orders.cancelRequested')}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <div className="text-ink">{order.customer_name}</div>
                    <div className="text-[11px] text-ink-soft" dir="ltr">
                      {order.customer_phone}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge value={order.status} label={statusLabel(order.status)} />
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge value={order.payment_status} label={paymentLabel(order.payment_status)} />
                  </td>
                  <td className="px-3 py-2 text-end font-semibold text-ink" dir="ltr">
                    {formatPrice(Number(order.total), locale)}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-ink-soft" dir="ltr">
                    {new Date(order.created_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-GB')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination
        page={data.page}
        pages={data.pages}
        total={data.total}
        basePath="/admin/orders"
        query={{ q: sp.q, status: sp.status, payment: sp.payment, review: sp.review }}
        labels={{
          prev: t('pagination.prev'),
          next: t('pagination.next'),
          // Raw templates: `Pagination` fills {page}/{pages}/{total} itself.
          pageInfo: t.raw('pagination.pageInfo') as string,
          total: t.raw('pagination.total') as string,
        }}
      />
    </div>
  )
}
