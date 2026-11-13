import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { LoginForm } from './LoginForm'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth'); return { title: t('loginTitle') }
}

export default async function LoginPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ signedOut?: string }> }) {
  const { locale } = await params
  const sp = await searchParams
  setRequestLocale(locale)
  const t = await getTranslations('auth')
  return (
    <>
      <PageHeader title={t('loginTitle')} description="" />
      <Container className="py-10 sm:py-14"><div className="mx-auto max-w-md"><LoginForm locale={locale} signedOut={sp.signedOut === '1'} /></div></Container>
    </>
  )
}
