import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { formatPrice, pick } from '@/lib/catalog'
import { getOverview, ORDER_STATUSES } from '@/lib/admin/queries'
import { getAdminAccess } from '@/lib/admin/auth'

export default async function AdminOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const t = await getTranslations('admin')
  const tOrder = await getTranslations('order')
  const access = await getAdminAccess()
  const role = access.status === 'ok' ? access.session.role : 'support'
  const data = await getOverview()

  const cards = [
    {
      label: t('overview.paidTotal'),
      value: formatPrice(data.paidTotal, locale),
      note: `${data.paidCount} · ${t('overview.paidNote')}`,
      wide: true,
    },
    { label: t('overview.publishedProducts'), value: String(data.publishedProducts), note: '' },
    { label: t('overview.newMessages'), value: String(data.newMessages), note: '' },
  ]

  const statusLabel = (value: string) =>
    tOrder.has(`statuses.${value}`) ? tOrder(`statuses.${value}`) : value

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('overview.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('overview.description')}</p>
        <p className="mt-2 inline-flex rounded-full bg-brand-tint px-2.5 py-1 text-[11px] font-semibold text-brand">
          {t(`roles.${role}`)}
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className={`rounded-card border border-line bg-surface p-4 shadow-card ${card.wide ? 'sm:col-span-2' : ''}`}
          >
            <p className="text-xs font-medium uppercase tracking-wide text-ink-soft/70">{card.label}</p>
            <p className="mt-2 text-xl font-bold text-ink" dir="ltr">
              {card.value}
            </p>
            {card.note ? <p className="mt-1 text-[11px] leading-relaxed text-ink-soft/70">{card.note}</p> : null}
          </div>
        ))}
        <Link
          href="/admin/orders?review=needs_review"
          className="rounded-card border border-line bg-surface p-4 shadow-card transition hover:border-brand/30"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-ink-soft/70">
            {t('overview.needsReview')}
          </p>
          <p className="mt-2 text-xl font-bold text-ink" dir="ltr">
            {data.needsReview}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-soft/70">
            {t('overview.needsReviewNote')}
          </p>
        </Link>
      </section>

      <section className="rounded-card border border-line bg-surface p-4 shadow-card">
        <h2 className="text-sm font-semibold text-ink">{t('overview.ordersByStatus')}</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {ORDER_STATUSES.map((status) => (
            <li key={status}>
              <Link
                href={`/admin/orders?status=${status}`}
                className="flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs font-medium text-ink-soft transition hover:border-brand/30 hover:text-brand"
              >
                <StatusBadge value={status} label={statusLabel(status)} />
                <span className="font-semibold text-ink" dir="ltr">
                  {data.counts[status] ?? 0}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-card border border-line bg-surface shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">{t('overview.recentOrders')}</h2>
            <Link href="/admin/orders" className="text-xs font-semibold text-brand">
              {t('overview.viewAll')}
            </Link>
          </div>
          {data.recent.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-ink-soft">{t('overview.noOrders')}</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.recent.map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/admin/orders/${order.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm transition hover:bg-muted/50"
                  >
                    <span className="font-semibold text-ink" dir="ltr">
                      {order.order_number}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs text-ink-soft">{order.customer_name}</span>
                    <StatusBadge value={order.status} label={statusLabel(order.status)} />
                    <span className="text-xs font-semibold text-ink" dir="ltr">
                      {formatPrice(Number(order.total), locale)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-card border border-line bg-surface shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">{t('overview.lowStock')}</h2>
            <Link href="/admin/inventory" className="text-xs font-semibold text-brand">
              {t('overview.viewAll')}
            </Link>
          </div>
          {data.lowStock.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-ink-soft">{t('inventory.empty')}</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.lowStock.map((product) => (
                <li key={product.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{pick(product.name, locale)}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      product.stock === 0
                        ? 'bg-red-500/10 text-red-600'
                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                    }`}
                    dir="ltr"
                  >
                    {product.stock}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <p className="text-[11px] leading-relaxed text-ink-soft/70">{t('orders.protectedNote')}</p>
    </div>
  )
}
