import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { Link } from '@/i18n/navigation'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'
import { SignOutButton } from '@/components/auth/SignOutButton'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('account')
  return { title: t('title') }
}

export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('account')
  const ta = await getTranslations('auth')
  let user: { email?: string; name?: string } | null = null
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createClient()
      const { data } = await supabase.auth.getUser()
      if (data.user) user = { email: data.user.email ?? undefined, name: (data.user.user_metadata as any)?.full_name }
    } catch {}
  }

  return (
    <>
      <PageHeader title={t('title')} description={user ? (user.name || user.email || '') : ta('loginTitle')} />
      <Container className="py-10 sm:py-14">
        {user ? (
          <>
            <div className="mb-6 flex items-center justify-between gap-4 rounded-card border border-line bg-surface p-4 shadow-card">
              <div><p className="text-sm font-semibold text-ink">{user.name || user.email}</p>{user.name && user.email ? <p className="text-xs text-ink-soft" dir="ltr">{user.email}</p> : null}</div>
              <SignOutButton locale={locale} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Link href="/account/profile" className="rounded-card border border-line bg-surface p-5 shadow-card hover:border-brand/25"><h2 className="text-sm font-semibold text-ink">{t('profile')}</h2><p className="mt-1 text-xs text-ink-soft">{locale === 'ar' ? 'تعديل الاسم والهاتف' : 'Edit name and phone'}</p></Link>
              <Link href="/account/addresses" className="rounded-card border border-line bg-surface p-5 shadow-card hover:border-brand/25"><h2 className="text-sm font-semibold text-ink">{t('addresses')}</h2><p className="mt-1 text-xs text-ink-soft">{locale === 'ar' ? 'عناوين الشحن المحفوظة' : 'Saved shipping addresses'}</p></Link>
              <Link href="/account/orders" className="rounded-card border border-line bg-surface p-5 shadow-card hover:border-brand/25"><h2 className="text-sm font-semibold text-ink">{t('orders')}</h2><p className="mt-1 text-xs text-ink-soft">{locale === 'ar' ? 'سجل الطلبات والتتبع' : 'Order history and tracking'}</p></Link>
            </div>
          </>
        ) : (
          <div className="rounded-card border border-brand/15 bg-brand-tint/40 p-6 text-center">
            <p className="text-sm text-ink-soft">{t('comingSoon')}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <Link href="/login" className="rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white">{ta('signIn')}</Link>
              <Link href="/signup" className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-ink">{ta('signUp')}</Link>
            </div>
          </div>
        )}
      </Container>
    </>
  )
}
