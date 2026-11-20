import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ShieldAlert } from 'lucide-react'
import { AdminShell } from '@/components/admin/AdminShell'
import { Container } from '@/components/ui/Container'
import { Link } from '@/i18n/navigation'
import { can, getAdminAccess } from '@/lib/admin/auth'
import { adminSurfaceAllowed } from '@/lib/admin/surface'

/**
 * Admin chrome and the first authorization gate.
 *
 * The role is read from `profiles` with the user's own session. Anonymous
 * visitors are sent to the storefront login; signed-in customers get an explicit
 * access-denied screen instead of a redirect loop. Each page and every server
 * action re-checks the role, so this layout is convenience, not the boundary.
 */
export const metadata: Metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false, nocache: true },
}

export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  // Defence in depth: `src/proxy.ts` already answers 404 for these paths on the
  // storefront deployment. Re-check here so a missing matcher, a direct RSC
  // request or an edge bypass can never render the dashboard on the public site.
  const host = (await headers()).get('host')
  if (!adminSurfaceAllowed(host)) notFound()

  const { locale } = await params
  const t = await getTranslations('admin')
  const access = await getAdminAccess()

  if (access.status === 'anonymous') {
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/admin`)}`)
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
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">{t('accessDenied.body')}</p>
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

  const { session } = access
  const nav = [
    { href: '/admin', label: t('nav.overview'), show: true },
    { href: '/admin/orders', label: t('nav.orders'), show: can.viewOrders(session.role) },
    { href: '/admin/products', label: t('nav.products'), show: can.manageCatalogue(session.role) },
    { href: '/admin/inventory', label: t('nav.inventory'), show: can.manageCatalogue(session.role) },
    { href: '/admin/coupons', label: t('nav.coupons'), show: can.manageCatalogue(session.role) },
    { href: '/admin/shipping', label: t('nav.shipping'), show: can.manageCatalogue(session.role) },
    { href: '/admin/messages', label: t('nav.messages'), show: can.handleMessages(session.role) },
    { href: '/admin/content', label: t('nav.content'), show: can.manageCatalogue(session.role) },
    { href: '/admin/settings', label: t('nav.settings'), show: can.manageSettings(session.role) },
    { href: '/admin/staff', label: t('nav.staff'), show: can.manageStaff(session.role) },
    { href: '/admin/audit', label: t('nav.audit'), show: can.viewAudit(session.role) },
  ]
    .filter((item) => item.show)
    .map(({ href, label }) => ({ href, label }))

  const ta = await getTranslations('auth')

  return (
    <AdminShell
      locale={locale}
      roleLabel={t(`roles.${session.role}`)}
      email={session.email}
      nav={nav}
      labels={{ storefront: t('storefront'), signOut: ta('signOut'), dashboard: t('title') }}
    >
      {children}
    </AdminShell>
  )
}
