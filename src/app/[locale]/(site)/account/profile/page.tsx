import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'
import { ProfileForm } from './ProfileForm'

export async function generateMetadata(): Promise<Metadata> { const t = await getTranslations('account'); return { title: t('profile') } }

export default async function ProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params; setRequestLocale(locale); const t = await getTranslations('account')
  if (!isSupabaseConfigured()) redirect(`/${locale}/login`)
  const supabase = await createClient(); const { data } = await supabase.auth.getUser()
  if (!data.user) redirect(`/${locale}/login`)
  const meta = data.user.user_metadata as any
  return <><PageHeader title={t('profile')} description="" /><Container className="py-10 sm:py-14"><div className="mx-auto max-w-md"><ProfileForm locale={locale} defaultFullName={meta?.full_name || ''} defaultPhone={meta?.phone || ''} email={data.user.email || ''} /></div></Container></>
}
