import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { Logo } from '@/components/brand/Logo'
import { PageHeader } from '@/components/ui/PageHeader'
import { LoginForm } from './LoginForm'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth'); return { title: t('loginTitle') }
}

export default async function LoginPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ signedOut?: string; next?: string }> }) {
  const { locale } = await params
  const sp = await searchParams
  // Only same-origin absolute paths are accepted, so `next` cannot be used as an
  // open redirect after sign-in.
  const next = sp.next && sp.next.startsWith('/') && !sp.next.startsWith('//') ? sp.next : undefined
  setRequestLocale(locale)
  const t = await getTranslations('auth')
  return (
    <>
      <PageHeader title={t('loginTitle')} description="" />
      <Container className="py-10 sm:py-14"><div className="mx-auto max-w-md"><Logo variant="stacked" fit="width" className="mx-auto mb-8 w-[200px]" /><LoginForm locale={locale} signedOut={sp.signedOut === '1'} next={next} /></div></Container>
    </>
  )
}
