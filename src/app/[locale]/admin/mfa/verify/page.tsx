import { redirect } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'
import { MfaVerifyForm } from '@/components/admin/MfaVerifyForm'
import { getStaffAccess } from '@/lib/auth/staff-check'
import { safeAdminNext } from '@/lib/auth/mfa'

/**
 * Challenge screen: staff with a verified factor and an aal1 session.
 *
 * `?next=` is accepted so a deep link into the dashboard can be resumed, but it
 * is validated before it is echoed into the form and validated again in the
 * action — the only values that survive are `/{en|ar}/admin…` paths.
 */
export default async function AdminMfaVerifyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const { locale } = await params
  setRequestLocale(locale)

  const access = await getStaffAccess()
  if (access.status !== 'mfa_required') redirect(`/${locale}/admin`)
  if (access.next === 'enroll') redirect(`/${locale}/admin/mfa/enroll`)

  const query = await searchParams
  const next = safeAdminNext(query?.next, locale)

  return <MfaVerifyForm locale={locale} next={next} />
}
