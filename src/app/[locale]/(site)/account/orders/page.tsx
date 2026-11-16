import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { Link } from '@/i18n/navigation'
import { getMyOrders } from '@/lib/commerce/actions'
import { formatPrice } from '@/lib/catalog'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('order')
  return { title: t('historyTitle') }
}

export default async function AccountOrdersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('order')
  const orders = await getMyOrders()

  return (
    <>
      <PageHeader title={t('historyTitle')} description="" />
      <Container className="py-10 sm:py-14">
        {!orders.length ? (
          <p className="rounded-card border border-dashed border-line bg-muted/40 p-10 text-center text-sm text-ink-soft">{t('noOrders')}</p>
        ) : (
          <div className="space-y-3">
            {(orders as any[]).map((o) => (
              <Link key={o.id} href={`/account/orders/${o.id}`} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-card transition hover:border-brand/25 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-ink">{o.order_number}</p>
                  <p className="text-xs text-ink-soft">{new Date(o.created_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-GB')} · {t(`statuses.${o.status}` as any)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-brand">{formatPrice(Number(o.total), locale)}</span>
                  <span className="text-xs text-ink-soft">{t('detailsTitle')}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Container>
    </>
  )
}
