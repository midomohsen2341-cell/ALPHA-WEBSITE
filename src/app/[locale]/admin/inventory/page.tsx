import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ActionForm } from '@/components/admin/ActionForm'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { updateStockAction } from '@/lib/admin/actions'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { listLowStock } from '@/lib/admin/queries'
import { formatPrice, pick } from '@/lib/catalog'

/**
 * Stock is only adjusted here for catalogue corrections. Order stock is
 * committed by the checkout/webhook path through `commit_order_stock`; editing
 * it here never triggers or reverses that.
 */
export default async function AdminInventoryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.manageCatalogue(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const rows = await listLowStock(5)

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('inventory.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('inventory.description')}</p>
      </header>

      <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-soft">{t('inventory.empty')}</p>
        ) : (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-line bg-muted/40 text-[11px] uppercase tracking-wide text-ink-soft">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t('inventory.product')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('products.price')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('products.stock')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((product) => (
                <tr key={product.id}>
                  <td className="px-3 py-2">
                    <div className="font-medium text-ink">{pick(product.name, locale)}</div>
                    <div className="text-[11px] text-ink-soft" dir="ltr">
                      {product.sku ?? product.slug}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-end text-xs" dir="ltr">
                    {formatPrice(Number(product.price), locale)}
                  </td>
                  <td className="px-3 py-2 text-end">
                    <span
                      className={
                        product.stock === 0
                          ? 'rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold text-red-600'
                          : 'rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400'
                      }
                      dir="ltr"
                    >
                      {product.stock}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <ActionForm action={updateStockAction} submitLabel={t('common.save')} compact>
                      <input type="hidden" name="productId" value={product.id} />
                      <input type="hidden" name="locale" value={locale} />
                      <label className="sr-only" htmlFor={`stock-${product.id}`}>
                        {t('products.stock')}
                      </label>
                      <input
                        id={`stock-${product.id}`}
                        name="stock"
                        type="number"
                        min={0}
                        step="1"
                        required
                        defaultValue={product.stock}
                        className="w-24 rounded-xl border border-line bg-surface px-2 py-1.5 text-end text-sm text-ink"
                        dir="ltr"
                      />
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
