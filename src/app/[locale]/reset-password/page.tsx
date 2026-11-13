import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { ResetForm } from './ResetForm'

export async function generateMetadata(): Promise<Metadata> { const t = await getTranslations('auth'); return { title: t('resetTitle') } }

export default async function ResetPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params; setRequestLocale(locale); const t = await getTranslations('auth')
  return <><PageHeader title={t('resetTitle')} description="" /><Container className="py-10 sm:py-14"><div className="mx-auto max-w-md"><ResetForm locale={locale} /></div></Container></>
}
