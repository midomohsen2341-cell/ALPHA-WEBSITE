import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { DuplicateProductButton } from '@/components/admin/DuplicateProductButton'
import { ProductForm } from '@/components/admin/ProductForm'
import { Link } from '@/i18n/navigation'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { getCatalogueOptions, getProductForEdit } from '@/lib/admin/queries'

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>
  searchParams: Promise<{ notice?: string }>
}) {
  const { locale, id } = await params
  const { notice } = await searchParams
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.manageCatalogue(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const [product, { categories, brands }] = await Promise.all([getProductForEdit(id), getCatalogueOptions()])
  if (!product) notFound()

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('products.editTitle')}</h1>
        <Link href={`/products/${product.slug}`} className="text-xs font-semibold text-brand">
          {t('storefront')}
        </Link>
        <div className="ms-auto flex flex-col items-end gap-1">
          <DuplicateProductButton id={product.id as string} locale={locale} />
          <p className="max-w-[280px] text-end text-[10px] text-ink-soft/70">{t('products.duplicateHint')}</p>
        </div>
      </div>

      {notice === 'duplicated' ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400"
        >
          {t('products.duplicatedNotice')}
        </p>
      ) : null}

      <ProductForm locale={locale} categories={categories} brands={brands} values={product as never} />
    </div>
  )
}
