import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { Logo } from '@/components/brand/Logo'
import { PageHeader } from '@/components/ui/PageHeader'
import { ResetForm } from './ResetForm'

export async function generateMetadata(): Promise<Metadata> { const t = await getTranslations('auth'); return { title: t('resetTitle') } }

export default async function ResetPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params; setRequestLocale(locale); const t = await getTranslations('auth')
  return <><PageHeader title={t('resetTitle')} description="" /><Container className="py-10 sm:py-14"><div className="mx-auto max-w-md"><Logo variant="stacked" fit="width" className="mx-auto mb-8 w-[200px]" /><ResetForm locale={locale} /></div></Container></>
}
