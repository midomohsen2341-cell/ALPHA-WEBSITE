import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'
import { AddressesClient } from './AddressesClient'

export async function generateMetadata(): Promise<Metadata> { const t = await getTranslations('account'); return { title: t('addresses') } }

export default async function AddressesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params; setRequestLocale(locale); const t = await getTranslations('account')
  if (!isSupabaseConfigured()) redirect(`/${locale}/login`)
  const supabase = await createClient(); const { data: u } = await supabase.auth.getUser()
  if (!u.user) redirect(`/${locale}/login`)
  const { data } = await supabase.from('addresses').select('*').eq('user_id', u.user.id).order('is_default', { ascending: false }).order('created_at', { ascending: false })
  return <><PageHeader title={t('addresses')} description="" /><Container className="py-10 sm:py-14"><AddressesClient locale={locale} addresses={(data as any[]) || []} /></Container></>
}
