import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ShieldAlert } from 'lucide-react'
import { Container } from '@/components/ui/Container'
import { Link } from '@/i18n/navigation'
import { getStaffAccess } from '@/lib/auth/staff-check'
import { adminSurfaceAllowed } from '@/lib/admin/surface'

/**
 * The only `/admin` screens a password-only (aal1) staff session may see.
 *
 * It accepts strictly *less* than the dashboard layout: a customer and an
 * unreadable session get the same denial as everywhere else, an aal2 session is
 * sent into the dashboard, and only `mfa_required` renders the enrollment or
 * challenge form. No navigation, no data, no server action of the dashboard is
 * reachable from here.
 */
export default async function AdminMfaLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const host = (await headers()).get('host')
  if (!adminSurfaceAllowed(host)) notFound()

  const { locale } = await params
  const t = await getTranslations('admin')
  const access = await getStaffAccess()

  if (access.status === 'ok') redirect(`/${locale}/admin`)

  if (access.status === 'anonymous') {
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/admin/mfa/enroll`)}`)
  }

  if (access.status === 'unconfigured') {
    return (
      <Container className="py-20">
        <div className="mx-auto max-w-lg rounded-card border border-line bg-surface p-8 text-center shadow-card">
          <h1 className="text-xl font-bold text-ink">{t('unconfigured.title')}</h1>
          <p className="mt-3 text-sm text-ink-soft">{t('unconfigured.body')}</p>
        </div>
      </Container>
    )
  }

  if (access.status === 'forbidden') {
    return (
      <Container className="py-20">
        <div className="mx-auto max-w-lg rounded-card border border-line bg-surface p-8 text-center shadow-card">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-red-500/10">
            <ShieldAlert className="size-6 text-red-600" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-ink">{t('accessDenied.title')}</h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">
            {t(access.reason === 'mfa' ? 'accessDenied.mfaBody' : 'accessDenied.body')}
          </p>
          {access.email ? (
            <p className="mt-3 text-xs text-ink-soft/70" dir="ltr">
              {access.email}
            </p>
          ) : null}
          <Link
            href="/login"
            className="mt-6 inline-flex rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white"
          >
            {t('accessDenied.signIn')}
          </Link>
        </div>
      </Container>
    )
  }

  return (
    <main className="min-h-screen bg-surface-2">
      <Container className="flex min-h-screen items-center justify-center py-12">
        <div className="w-full max-w-md space-y-5 rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
          <div className="text-center">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-brand">{t('title')}</p>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-ink">{t('mfa.title')}</h1>
          </div>
          {children}
          <div className="border-t border-line pt-4 text-center">
            <p className="text-[11px] leading-relaxed text-ink-soft/70">{t('mfa.supportNote')}</p>
          </div>
        </div>
      </Container>
    </main>
  )
}
