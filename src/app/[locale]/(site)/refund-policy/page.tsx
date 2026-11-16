import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import { LegalPageView } from '@/components/legal/LegalPageView'
import { legalMetadata } from '@/components/legal/legalMetadata'

type Props = { params: Promise<{ locale: string }> }

export const revalidate = 300

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return legalMetadata('refund-policy', params)
}

export default async function RefundPolicyPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)
  return <LegalPageView route="refund-policy" locale={locale} />
}
