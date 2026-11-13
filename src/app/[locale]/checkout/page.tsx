import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { CheckoutClient } from './CheckoutClient'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('checkout')
  return { title: t('title') }
}

export default async function CheckoutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('checkout')
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <Container className="py-10 sm:py-14">
        <CheckoutClient />
      </Container>
    </>
  )
}
