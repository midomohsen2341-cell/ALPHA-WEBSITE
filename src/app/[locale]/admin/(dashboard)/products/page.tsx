import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Download, Plus, Search } from 'lucide-react'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { CsvImportForm } from '@/components/admin/CsvImportForm'
import { Pagination } from '@/components/admin/Pagination'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { Link } from '@/i18n/navigation'
import { can, getAdminAccess } from '@/lib/admin/auth'
import {
  categoryChoices,
  categoryCounts,
  planCategoryFilter,
  type CategoryNode,
} from '@/lib/admin/category-filter'
import { getCatalogueOptions, getCategoryProductRefs, listProducts, PRODUCT_STATUSES } from '@/lib/admin/queries'
import { formatPrice, pick } from '@/lib/catalog'
import { getLowStockThreshold } from '@/lib/commerce/settings'

type Search = { q?: string; status?: string; category?: string; page?: string }

export default async function AdminProductsPage({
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
  if (access.status !== 'ok' || !can.manageCatalogue(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  // Same threshold as the storefront badge, read from settings.commerce.
  const lowStockThreshold = await getLowStockThreshold()
  const page = Number(sp.page ?? '1')

  // The category filter needs the tree before the list query: a main category
  // expands to itself plus its subcategories, a subcategory stays alone.
  const [{ categories }, refs] = await Promise.all([getCatalogueOptions(), getCategoryProductRefs()])
  const categoryNodes = categories as CategoryNode[]
  const categoryPlan = planCategoryFilter(sp.category, categoryNodes)
  const choices = categoryChoices(categoryNodes, categoryCounts(refs, categoryNodes), locale === 'ar' ? 'ar' : 'en')

  const { rows, ...data } = await listProducts({
    q: sp.q,
    status: sp.status,
    categoryIds: categoryPlan.kind === 'main' ? categoryPlan.ids : undefined,
    subcategoryId: categoryPlan.kind === 'sub' ? categoryPlan.id : undefined,
    page: Number.isFinite(page) ? page : 1,
  })

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('products.title')}</h1>
          <p className="mt-1 text-sm text-ink-soft">{t('products.description')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/admin/export/products?${new URLSearchParams(
              Object.entries({ q: sp.q, status: sp.status, category: sp.category }).filter((entry): entry is [string, string] =>
                Boolean(entry[1]),
              ),
            ).toString()}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
          >
            <Download className="size-4" aria-hidden="true" />
            {t('csv.exportProducts')}
          </a>
          <Link
            href="/admin/products/new"
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-fill px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-fill-hover"
          >
            <Plus className="size-4" aria-hidden="true" />
            {t('products.new')}
          </Link>
        </div>
      </header>

      <details className="rounded-card border border-line bg-surface p-4 shadow-card">
        <summary className="cursor-pointer text-sm font-semibold text-ink">{t('csv.importTitle')}</summary>
        <CsvImportForm />
      </details>

      <form method="get" className="flex flex-wrap items-end gap-2 rounded-card border border-line bg-surface p-3 shadow-card">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-medium text-ink-soft">
          {t('common.search')}
          <span className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft/60" aria-hidden="true" />
            <input
              type="search"
              name="q"
              defaultValue={sp.q ?? ''}
              placeholder={t('products.searchPlaceholder')}
              className="w-full rounded-full border border-line bg-surface py-2 pe-3 ps-9 text-sm text-ink outline-none focus:border-brand/40"
            />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
          {t('common.status')}
          <select name="status" defaultValue={sp.status ?? ''} className="rounded-full border border-line bg-surface px-3 py-2 text-sm text-ink">
            <option value="">{t('common.all')}</option>
            {PRODUCT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`products.status_${status}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
          {t('products.category')}
          <select
            name="category"
            defaultValue={sp.category ?? ''}
            className="max-w-[220px] rounded-full border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">{t('common.all')}</option>
            {choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.depth === 1 ? `— ${choice.label}` : choice.label} ({choice.count})
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-full bg-brand-fill px-5 py-2 text-sm font-semibold text-white">
          {t('common.apply')}
        </button>
        <Link href="/admin/products" className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink-soft">
          {t('common.reset')}
        </Link>
      </form>

      <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-soft">{t('products.empty')}</p>
        ) : (
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-line bg-muted/40 text-[11px] uppercase tracking-wide text-ink-soft">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">{t('products.name')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('products.sku')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('products.price')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('products.stock')}</th>
                <th className="px-3 py-2 text-start font-semibold">{t('common.status')}</th>
                <th className="px-3 py-2 text-end font-semibold">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((product) => (
                <tr key={product.id} className="transition hover:bg-muted/40">
                  <td className="px-3 py-2">
                    <div className="font-medium text-ink">{pick(product.name, locale)}</div>
                    <div className="text-[11px] text-ink-soft" dir="ltr">
                      {product.slug}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-[11px] text-ink-soft" dir="ltr">
                    {product.sku ?? t('common.none')}
                  </td>
                  <td className="px-3 py-2 text-end" dir="ltr">
                    {formatPrice(Number(product.price), locale)}
                  </td>
                  <td className="px-3 py-2 text-end">
                    <span
                      className={
                        product.stock === 0
                          ? 'rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold text-red-600'
                          : product.stock <= lowStockThreshold
                            ? 'rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400'
                            : 'text-ink'
                      }
                      dir="ltr"
                    >
                      {product.stock}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge value={product.status} label={t(`products.status_${product.status}`)} />
                  </td>
                  <td className="px-3 py-2 text-end">
                    <Link href={`/admin/products/${product.id}`} className="text-xs font-semibold text-brand">
                      {t('common.edit')}
                    </Link>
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
        basePath="/admin/products"
        query={{ q: sp.q, status: sp.status, category: sp.category }}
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
