import { getTranslations, setRequestLocale } from 'next-intl/server'
import { AdminDenied } from '@/components/admin/AdminDenied'
import { ProductForm } from '@/components/admin/ProductForm'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { getCatalogueOptions } from '@/lib/admin/queries'

export default async function NewProductPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getAdminAccess()
  if (access.status !== 'ok' || !can.manageCatalogue(access.session.role)) return <AdminDenied />

  const t = await getTranslations('admin')
  const { categories, brands } = await getCatalogueOptions()

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{t('products.createTitle')}</h1>
      <ProductForm locale={locale} categories={categories} brands={brands} />
    </div>
  )
}
