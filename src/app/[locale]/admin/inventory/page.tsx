import { getTranslations, setRequestLocale } from 'next-intl/server'
import { ActionForm } from '@/components/admin/ActionForm'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { updateStockAction } from '@/lib/admin/actions'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { listInventory, listInventoryMovements, type MovementRow } from '@/lib/admin/queries'
import { getLowStockThreshold } from '@/lib/commerce/settings'
import { inventoryLedgerEnabled } from '@/lib/inventory/flag'
import { isLowStock } from '@/lib/inventory/ledger'
import { formatPrice, pick } from '@/lib/catalog'

const input =
  'rounded-xl border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none focus:border-brand/40'

/** 3 decimals at most, without trailing zeros: 4, 4.5, 4.125. */
function quantity(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
}

/**
 * The inventory workbench.
 *
 * Everything shown here comes from the ledger: `stock_levels` is the truth for
 * on-hand/reserved, and `products.stock` is only the cached storefront number.
 * When the two disagree the row says so, because that is the one thing an admin
 * must never have to guess.
 *
 * Stock is adjusted with a signed delta and a mandatory reason. There is no
 * absolute overwrite, so two people counting at the same time cannot silently
 * erase each other's correction.
 */
export default async function AdminInventoryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.manageCatalogue(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const ledger = inventoryLedgerEnabled()
  const [rows, movements, threshold] = await Promise.all([
    listInventory(),
    listInventoryMovements(200),
    getLowStockThreshold(),
  ])

  const movementsByProduct = new Map<string, MovementRow[]>()
  for (const movement of movements) {
    const list = movementsByProduct.get(movement.product_id) ?? []
    list.push(movement)
    movementsByProduct.set(movement.product_id, list)
  }

  const lowStockCount = rows.filter((row) => row.available > 0 && isLowStock(row.available, threshold)).length
  const outOfStockCount = rows.filter((row) => row.available === 0).length

  const dateFormat = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Africa/Cairo',
  })

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('inventory.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('inventory.description')}</p>
        <p className="mt-1 text-[11px] text-ink-soft/80">
          {t('inventory.threshold')}: <span dir="ltr">{threshold}</span>
        </p>
      </header>

      {!ledger ? (
        <p className="rounded-card border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          {t('inventory.ledgerOff')}
        </p>
      ) : null}

      {lowStockCount + outOfStockCount > 0 ? (
        <p
          role="status"
          className="rounded-card border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-300"
        >
          {t('inventory.lowStockAlert', { count: lowStockCount + outOfStockCount, threshold })}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-soft">{t('inventory.empty')}</p>
        ) : (
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-line bg-muted/40 text-[11px] uppercase tracking-wide text-ink-soft">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t('inventory.product')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('products.price')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('inventory.onHand')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('inventory.reserved')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('inventory.available')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('inventory.adjust')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((product) => {
                const productMovements = movementsByProduct.get(product.id) ?? []
                const drift = ledger && product.stock !== product.available
                return (
                  <tr key={product.id} className="align-top">
                    <td className="px-3 py-2">
                      <div className="font-medium text-ink">{pick(product.name, locale)}</div>
                      <div className="text-[11px] text-ink-soft" dir="ltr">
                        {product.sku ?? product.slug}
                      </div>
                      {productMovements.length > 0 ? (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-[11px] font-medium text-brand">
                            {t('inventory.movements')} ({productMovements.length})
                          </summary>
                          <table className="mt-1 w-full text-[11px]">
                            <thead className="text-ink-soft">
                              <tr>
                                <th className="py-1 text-start font-medium">{t('inventory.movementType')}</th>
                                <th className="py-1 text-end font-medium">{t('inventory.movementQuantity')}</th>
                                <th className="py-1 text-start font-medium">{t('inventory.movementReason')}</th>
                                <th className="py-1 text-start font-medium">{t('inventory.movementDate')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {productMovements.map((movement) => (
                                <tr key={movement.id} className="border-t border-line/60">
                                  <td className="py-1 pe-2">
                                    {t.has(`inventory.types.${movement.type}`)
                                      ? t(`inventory.types.${movement.type}`)
                                      : movement.type}
                                  </td>
                                  <td className="py-1 pe-2 text-end" dir="ltr">
                                    {quantity(Number(movement.quantity))}
                                  </td>
                                  <td className="py-1 pe-2 text-ink-soft">{movement.reason ?? t('common.none')}</td>
                                  <td className="py-1 text-ink-soft" dir="ltr">
                                    {dateFormat.format(new Date(movement.created_at))}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </details>
                      ) : (
                        <p className="mt-1 text-[11px] text-ink-soft/70">{t('inventory.noMovements')}</p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-end text-xs" dir="ltr">
                      {formatPrice(Number(product.price), locale)}
                    </td>
                    <td className="px-3 py-2 text-end" dir="ltr">
                      {quantity(product.on_hand)}
                    </td>
                    <td className="px-3 py-2 text-end" dir="ltr">
                      {quantity(product.reserved)}
                    </td>
                    <td className="px-3 py-2 text-end">
                      <span
                        className={
                          product.available === 0
                            ? 'rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold text-red-600'
                            : isLowStock(product.available, threshold)
                              ? 'rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400'
                              : 'text-ink'
                        }
                        dir="ltr"
                      >
                        {quantity(product.available)}
                      </span>
                      {drift ? (
                        <div className="mt-1 text-[10px] text-amber-700 dark:text-amber-400">
                          {t('inventory.cacheDrift', {
                            cache: quantity(product.stock),
                            available: quantity(product.available),
                          })}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <ActionForm action={updateStockAction} submitLabel={t('common.save')} compact>
                        <input type="hidden" name="productId" value={product.id} />
                        <input type="hidden" name="locale" value={locale} />
                        <div className="flex flex-wrap items-end justify-end gap-2">
                          {ledger ? (
                            <>
                              <label className="flex flex-col gap-0.5 text-[10px] font-medium text-ink-soft">
                                {t('inventory.delta')}
                                <input
                                  name="delta"
                                  type="number"
                                  step="1"
                                  defaultValue={0}
                                  className={`${input} w-20 text-end`}
                                  dir="ltr"
                                  title={t('inventory.deltaHint')}
                                />
                              </label>
                              <label className="flex flex-col gap-0.5 text-[10px] font-medium text-ink-soft">
                                {t('inventory.reason')}
                                <input
                                  name="reason"
                                  type="text"
                                  required
                                  maxLength={280}
                                  placeholder={t('inventory.reasonPlaceholder')}
                                  className={`${input} w-44`}
                                />
                              </label>
                            </>
                          ) : (
                            <label className="flex flex-col gap-0.5 text-[10px] font-medium text-ink-soft">
                              {t('products.stock')}
                              <input
                                name="stock"
                                type="number"
                                min={0}
                                step="1"
                                required
                                defaultValue={product.stock}
                                className={`${input} w-24 text-end`}
                                dir="ltr"
                              />
                            </label>
                          )}
                        </div>
                      </ActionForm>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
