import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { CartPageClient } from './CartPageClient'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('cart')
  return { title: t('title') }
}

export default async function CartPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('cart')
  return (
    <>
      <PageHeader title={t('title')} description={t('emptyNote')} />
      <Container className="py-10 sm:py-14">
        <CartPageClient />
      </Container>
    </>
  )
}
